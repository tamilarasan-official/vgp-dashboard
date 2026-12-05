import { requirePerm } from '@/lib/guard';
import { Awaiting } from '@/components/ui';

export default async function Page() {
  await requirePerm('tickets');
  return (
    <main className="space-y-4 p-4 lg:p-0">
      <h1 className="rounded-2xl border border-line bg-card px-5 py-4 text-xl font-semibold">Tickets & Rides</h1>
      <Awaiting title="What this page will show" source="semnox" reason="Connects when the Semnox payment is completed and API access is given." params={["Tickets sold by product (entry / combo / group)", "Footfall / gate entries by hour", "Rides played by ride", "Card issues and recharges", "Revenue by POS counter and payment mode", "Refunds and voids"]} />
    </main>
  );
}
