// Placeholder landing screen for roles whose dashboards are not built yet.

export default function RoleHome({ role }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <div className="rounded-xl bg-surface p-6 text-center shadow">
        <h1 className="text-2xl font-bold capitalize text-ink">{role} portal</h1>
        <p className="mt-2 text-muted">Your {role} area is being built.</p>
      </div>
    </div>
  );
}
