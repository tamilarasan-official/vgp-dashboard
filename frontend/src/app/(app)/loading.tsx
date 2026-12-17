/** Shown at once while a page's data loads, so clicks feel instant. */
export default function Loading() {
  const box = 'animate-pulse rounded-[26px] border border-line bg-card';
  return (
    <main className="space-y-4 p-4 pt-0 lg:p-0" aria-busy="true" aria-label="Loading">
      <div className="grid gap-4 xl:grid-cols-[1fr_350px]">
        <div className={`${box} h-[430px]`} />
        <div className={`${box} hidden h-[430px] xl:block`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className={`${box} h-64`} />
        <div className={`${box} h-64`} />
        <div className={`${box} h-64`} />
      </div>
    </main>
  );
}
