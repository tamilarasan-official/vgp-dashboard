import { Injectable } from '@nestjs/common';

/** Order as returned by Petpooja Get Orders (only the parts we read; Customer is never touched). */
export interface PpApiOrder {
  Restaurant?: { restID?: string; restaurantid?: string; res_name?: string };
  Order: Record<string, any>;
  Tax?: { title: string; rate: string; amount: string }[];
  Discount?: { title?: string; type?: string; rate?: string; amount?: string }[];
  OrderItem?: Record<string, any>[];
}

export interface PpOutletConfig {
  name: string;
  petpoojaId: string;
  restId: string;
}

/**
 * Petpooja F&B "Get Orders" API (read-only).
 * One call = one outlet, one order_date; it returns that date's previous day plus the date itself (so far).
 */
@Injectable()
export class PetpoojaClient {
  private readonly url = process.env.PETPOOJA_FNB_URL ?? 'https://api.petpooja.com/V1/thirdparty/generic_get_orders/';

  isConfigured() {
    return !!(process.env.PETPOOJA_FNB_APP_KEY && process.env.PETPOOJA_FNB_APP_SECRET && process.env.PETPOOJA_FNB_ACCESS_TOKEN);
  }

  /** Outlets from PETPOOJA_FNB_OUTLETS = "Name|petpoojaId|restID;Name|..." */
  outlets(): PpOutletConfig[] {
    return String(process.env.PETPOOJA_FNB_OUTLETS ?? '')
      .split(';')
      .map((s) => s.split('|').map((x) => x.trim()))
      .filter((p) => p.length === 3 && p[2])
      .map(([name, petpoojaId, restId]) => ({ name, petpoojaId, restId }));
  }

  async getOrders(restId: string, orderDate: string): Promise<PpApiOrder[]> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_key: process.env.PETPOOJA_FNB_APP_KEY,
        app_secret: process.env.PETPOOJA_FNB_APP_SECRET,
        access_token: process.env.PETPOOJA_FNB_ACCESS_TOKEN,
        restID: restId,
        order_date: orderDate,
        refId: '',
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Petpooja HTTP ${res.status}`);
    const body = (await res.json()) as { success?: string | number; message?: string; order_json?: PpApiOrder[] };
    if (String(body.success) !== '1') throw new Error(`Petpooja error: ${body.message ?? 'unknown'}`);
    return Array.isArray(body.order_json) ? body.order_json : [];
  }
}
