export default function NoAccess() {
  return (
    <main className="p-4 lg:p-0">
      <div className="surface rounded-[26px] border border-line p-10 text-center">
        <h1 className="text-lg font-semibold">No access</h1>
        <p className="mt-2 text-sm text-muted">Your role does not include this page. Ask the owner to give your role access.</p>
      </div>
    </main>
  );
}
