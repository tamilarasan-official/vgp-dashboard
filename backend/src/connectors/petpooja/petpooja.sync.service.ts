import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncRunService } from '../../sync/sync-run.service';
import { addDays, istToday, parseIstDateTime, toDbDate } from '../../common/ist-date';
import { PetpoojaClient, PpApiOrder } from './petpooja.client';

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown) => {
  const s = v == null ? '' : String(v).trim();
  return s ? s : null;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** "Other" + "Gpay" -> "Gpay"; otherwise the payment type. */
const payMode = (type: unknown, custom: unknown) => (String(type) === 'Other' && str(custom) ? String(custom) : str(type) ?? 'Unknown');

@Injectable()
export class PetpoojaSyncService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Petpooja');
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: PetpoojaClient,
    private readonly runs: SyncRunService,
  ) {}

  private enabled() {
    return process.env.SYNC_ENABLED === 'true' && this.client.isConfigured();
  }

  /** Make sure every configured outlet exists (property mapping is kept). */
  async ensureOutlets() {
    for (const o of this.client.outlets()) {
      await this.prisma.ppOutlet.upsert({
        where: { restId: o.restId },
        create: { restId: o.restId, petpoojaId: o.petpoojaId, name: o.name },
        update: { petpoojaId: o.petpoojaId, name: o.name, active: true },
      });
    }
  }

  onApplicationBootstrap() {
    if (!this.client.isConfigured()) return;
    this.ensureOutlets().catch((e) => this.logger.error(`Outlet setup failed: ${e.message}`));
    if (!this.enabled()) return;
    // Catch up after a restart: from the last stored date (or 62 days back) to today.
    setTimeout(async () => {
      try {
        const last = await this.prisma.ppOrder.aggregate({ _max: { orderDate: true } });
        const today = istToday();
        const lastDate = last._max.orderDate?.toISOString().slice(0, 10);
        const from = lastDate && lastDate > addDays(today, -62) ? addDays(lastDate, -1) : addDays(today, -62);
        await this.syncRange(from, today, 'catch-up');
      } catch (e) {
        this.logger.error(`Catch-up failed: ${(e as Error).message}`);
      }
    }, 20_000);
  }

  /** Every 30 minutes: yesterday + today so far. */
  @Cron('5,35 * * * *', { name: 'petpooja-intraday', timeZone: 'Asia/Kolkata' })
  async intraday() {
    if (!this.enabled()) return;
    await this.syncRange(istToday(), istToday(), 'intraday').catch((e) => this.logger.error(`Intraday failed: ${e.message}`));
  }

  /** Nightly: re-read the last 3 days to pick up late edits and cancellations. */
  @Cron('45 4 * * *', { name: 'petpooja-nightly', timeZone: 'Asia/Kolkata' })
  async nightly() {
    if (!this.enabled()) return;
    const t = istToday();
    await this.syncRange(addDays(t, -3), t, 'nightly').catch((e) => this.logger.error(`Nightly failed: ${e.message}`));
  }

  isRunning() {
    return this.running;
  }

  /**
   * Load every business date from `from` to `to`. Each call for date D returns D-1 and D,
   * so we call D = from+1, from+3, ... and always `to` itself.
   */
  async syncRange(from: string, to: string, jobType: string) {
    if (this.running) {
      this.logger.warn(`Skipped ${jobType}: a sync is already running`);
      return { read: 0, written: 0, skipped: true };
    }
    this.running = true;
    try {
      await this.ensureOutlets();
      const outlets = await this.prisma.ppOutlet.findMany({ where: { active: true } });
      const callDates: string[] = [];
      for (let d = addDays(from, 1); d < to; d = addDays(d, 2)) callDates.push(d);
      callDates.push(to);
      const pause = callDates.length > 3 ? 1500 : 300;

      return await this.runs.run(
        { sourceCode: 'petpooja', jobType, rangeFrom: toDbDate(from), rangeTo: toDbDate(to) },
        async () => {
          let read = 0;
          let written = 0;
          const failures: string[] = [];
          for (const date of callDates) {
            for (const o of outlets) {
              try {
                const orders = await this.client.getOrders(o.restId, date);
                read += orders.length;
                written += await this.save(o.restId, orders);
              } catch (e) {
                failures.push(`${o.name} ${date}: ${(e as Error).message}`);
              }
              await sleep(pause);
            }
          }
          if (failures.length) this.logger.warn(`${failures.length} call(s) failed, e.g. ${failures[0]}`);
          if (failures.length && read === 0) throw new Error(failures[0]);
          this.logger.log(`${jobType} ${from}..${to}: ${read} orders read, ${written} saved`);
          return { read, written };
        },
      );
    } finally {
      this.running = false;
    }
  }

  /**
   * Replace the returned orders (with items and payments) in one transaction.
   * Batch writes keep the history load fast. Customer details are never read.
   */
  private async save(restId: string, orders: PpApiOrder[]): Promise<number> {
    const rows: { order: Prisma.PpOrderCreateManyInput; items: Omit<Prisma.PpOrderItemCreateManyInput, 'orderPk'>[]; payments: { mode: string; amount: number }[] }[] = [];
    const seen = new Set<string>();
    for (const o of orders) {
      const ord = o.Order ?? {};
      const orderId = str(ord.orderID);
      if (!orderId || seen.has(orderId)) continue;
      seen.add(orderId);
      const createdOn = str(ord.created_on) ? parseIstDateTime(String(ord.created_on)) : new Date();
      const orderDate = /^\d{4}-\d{2}-\d{2}$/.test(String(ord.order_date)) ? String(ord.order_date) : new Date(createdOn.getTime() + 330 * 60_000).toISOString().slice(0, 10);
      const total = num(ord.total);
      const parts = Array.isArray(ord.part_payment) ? ord.part_payment : [];
      rows.push({
        order: {
          restId,
          orderId,
          refId: str(ord.refId),
          orderDate: toDbDate(orderDate),
          createdOn,
          orderType: str(ord.order_type),
          subOrderType: str(ord.sub_order_type),
          orderFrom: str(ord.order_from),
          paymentType: str(ord.payment_type),
          customPaymentType: str(ord.custom_payment_type),
          status: str(ord.status) ?? 'Unknown',
          tableNo: str(ord.table_no),
          persons: Math.trunc(num(ord.no_of_persons)),
          coreTotal: num(ord.core_total),
          discountTotal: num(ord.discount_total),
          taxTotal: num(ord.tax_total),
          serviceCharge: num(ord.service_charge),
          deliveryCharges: num(ord.delivery_charges),
          containerCharges: num(ord.container_charges),
          roundOff: num(ord.round_off),
          tip: num(ord.tip),
          waivedOff: num(ord.waivedOff),
          total,
          billerName: str(ord.biller_name),
          onlineOrderId: str(ord.online_order_id),
          cancelReason: str(ord.cancel_order_description),
          compReason: str(ord.comp_reason),
          taxes: (o.Tax ?? []).map((t) => ({ title: t.title, rate: num(t.rate), amount: num(t.amount) })),
          discounts: (o.Discount ?? []).map((d) => ({ title: d.title ?? null, type: d.type ?? null, rate: num(d.rate), amount: num(d.amount) })),
        },
        items: (o.OrderItem ?? []).map((i) => ({
          itemId: str(i.itemid),
          itemCode: str(i.itemcode),
          name: str(i.name) ?? 'Item',
          categoryId: str(i.categoryid),
          categoryName: str(i.categoryname),
          price: num(i.price),
          quantity: num(i.quantity),
          total: num(i.total),
          discount: num(i.total_discount),
          tax: num(i.total_tax),
          addons: Array.isArray(i.addon) && i.addon.length
            ? (i.addon.map((a: any) => ({ name: str(a.name), price: num(a.price), quantity: num(a.quantity) })) as Prisma.InputJsonValue)
            : undefined,
        })),
        payments: parts.length
          ? parts.filter((p: any) => num(p.amount) !== 0).map((p: any) => ({ mode: payMode(p.payment_type, p.custom_payment_type), amount: num(p.amount) }))
          : [{ mode: payMode(ord.payment_type, ord.custom_payment_type), amount: total }],
      });
    }
    if (!rows.length) return 0;

    const ids = rows.map((r) => r.order.orderId);
    await this.prisma.$transaction(
      async (tx) => {
        await tx.ppOrder.deleteMany({ where: { restId, orderId: { in: ids } } }); // items/payments cascade
        await tx.ppOrder.createMany({ data: rows.map((r) => r.order) });
        const saved = await tx.ppOrder.findMany({ where: { restId, orderId: { in: ids } }, select: { id: true, orderId: true } });
        const pk = new Map(saved.map((s) => [s.orderId, s.id]));
        const items = rows.flatMap((r) => r.items.map((i) => ({ ...i, orderPk: pk.get(r.order.orderId)! })));
        const payments = rows.flatMap((r) => r.payments.map((p) => ({ ...p, orderPk: pk.get(r.order.orderId)! })));
        if (items.length) await tx.ppOrderItem.createMany({ data: items });
        if (payments.length) await tx.ppOrderPayment.createMany({ data: payments });
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    return rows.length;
  }
}
