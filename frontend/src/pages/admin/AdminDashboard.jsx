import { Link } from 'react-router-dom';
import {
  Calendar,
  MessageSquare,
  Users,
  BookOpen,
  UserCheck,
  Clock,
  Car,
  Award,
  Wallet,
} from 'lucide-react';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchAdminDashboard } from '../../services/adminService';
import { money } from '../../lib/bFormat';

const QUICK_LINKS = [
  { label: 'Schedule', to: '/admin/schedule', desc: 'Daily timetable, trials & reassignment', icon: Calendar },
  { label: 'Enquiries', to: '/admin/enquiries', desc: 'Follow up leads and book trials', icon: MessageSquare },
  { label: 'Learners', to: '/admin/learners', desc: 'KYC review & parent linking', icon: Users },
  { label: 'Courses', to: '/admin/courses', desc: 'Manage packages and pricing', icon: BookOpen },
  { label: 'Instructors', to: '/admin/instructors', desc: 'Add, edit, or toggle staff', icon: UserCheck },
  { label: 'Leave requests', to: '/admin/leave-requests', desc: 'Approve or reject staff leave', icon: Clock },
  { label: 'Vehicles', to: '/admin/vehicles', desc: 'Fleet status, expiry & logs', icon: Car },
  { label: 'Payments', to: '/admin/payments', desc: 'Record & confirm cash payments', icon: Wallet },
  { label: 'Licence', to: '/admin/licence', desc: 'LL dates & test results', icon: Award },
];

function StatCard({ label, value, hint, tone = 'default' }) {
  const valueClass =
    tone === 'warning'
      ? 'text-warning'
      : tone === 'success'
        ? 'text-success'
        : 'text-ink';
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${valueClass}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export default function AdminDashboard() {
  const { data: stats, loading, error, reload } = useLoad(fetchAdminDashboard);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4">
      <div>
        <h1 className="text-2xl font-bold text-ink">Admin dashboard</h1>
        <p className="text-sm text-muted">Live driving school overview powered by PocketBase records</p>
      </div>

      <PageState loading={loading} error={error} onRetry={reload}>
        {stats && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total learners" value={stats.totalLearners} />
            <StatCard
              label="Pending KYC"
              value={stats.pendingKyc}
              tone={stats.pendingKyc > 0 ? 'warning' : 'default'}
              hint="Awaiting review"
            />
            <StatCard
              label="Instructors"
              value={stats.totalInstructors}
              hint={`${stats.activeInstructors} active`}
            />
            <StatCard
              label="Upcoming lessons"
              value={stats.upcomingLessons}
              hint="Booked from today (IST)"
            />
            <StatCard label="Lessons completed" value={stats.completedLessons} tone="success" />
            <StatCard
              label="Pending enquiries"
              value={stats.pendingEnquiries}
              tone={stats.pendingEnquiries > 0 ? 'warning' : 'default'}
              hint="New or contacted"
            />
            <StatCard
              label="Pending leave"
              value={stats.pendingLeaveRequests}
              tone={stats.pendingLeaveRequests > 0 ? 'warning' : 'default'}
            />
            <StatCard
              label="Revenue recorded"
              value={money(stats.totalRevenue)}
              tone="success"
              hint={`${stats.totalPayments} paid · ${stats.pendingCashPayments || 0} cash pending · ${money(stats.outstandingBalance)} due`}
            />
          </div>
        )}
      </PageState>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Manage school</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4 transition hover:border-primary"
              >
                <span className="rounded-lg bg-primary/10 p-2 text-primary">
                  <Icon size={18} />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{item.label}</p>
                  <p className="text-xs text-muted">{item.desc}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
