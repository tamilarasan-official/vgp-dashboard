import { requirePerm } from '@/lib/guard';
import { Awaiting } from '@/components/ui';

export default async function Page() {
  await requirePerm('reviews');
  return (
    <main className="space-y-4 p-4 lg:p-0">
      <h1 className="rounded-2xl border border-line bg-card px-5 py-4 text-xl font-semibold">Google Reviews</h1>
      <Awaiting title="What this page will show" source="gbp" reason="Google Business Profile API access was applied for on 5 Dec 2026 (case 5-0830000042591). Google reviews take 7–10 business days. VGP Velocity's profile also needs verification." params={["Average rating, total and new reviews, star split per property", "Review reply rate and unanswered reviews", "Profile views and searches", "Calls, direction requests and website clicks"]} />
    </main>
  );
}
