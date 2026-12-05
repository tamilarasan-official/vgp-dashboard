import { requirePerm } from '@/lib/guard';
import { Awaiting } from '@/components/ui';

export default async function Page() {
  await requirePerm('retail');
  return (
    <main className="space-y-4 p-4 lg:p-0">
      <h1 className="rounded-2xl border border-line bg-card px-5 py-4 text-xl font-semibold">Retail</h1>
      <Awaiting title="What this page will show" source="retail" reason="Waiting for Petpooja to share the Retail (Pathfinder) API access and the retail outlet list." params={["Bills, net sales, tax and discount by outlet", "Items, categories and brands sold", "Returns / credit notes", "Stock on hand, low-stock items and slow movers"]} />
    </main>
  );
}
