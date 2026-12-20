import { Link } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchLinkedLearners } from '../../services/parentService';
import { badgeClass, money } from '../../lib/bFormat';

export default function ParentDashboard() {
  const { data: learners, loading, error, reload } = useLoad(fetchLinkedLearners);

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-bold text-ink">Parent portal</h1>
        <p className="text-sm text-muted">Read-only progress, lessons, licence status, and fee summary for linked learners.</p>
      </div>

      <PageState loading={loading} error={error} onRetry={reload}>
        {learners?.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted">
            No learners are linked to your account yet. Please contact the driving school admin.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {learners?.map((learner) => (
              <div key={learner.id} className="space-y-3 rounded-xl border border-border bg-surface p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-ink">{learner.name}</h2>
                    <p className="text-xs text-muted capitalize">
                      Stage: {(learner.stage || 'pending').replaceAll('_', ' ')}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${badgeClass.info}`}>
                    {learner.verificationStatus}
                  </span>
                </div>

                {learner.enrollment ? (
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted">Course</dt>
                      <dd className="text-ink">{learner.enrollment.courseName}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Lessons used</dt>
                      <dd className="text-ink">
                        {learner.enrollment.lessonsUsed} / {learner.enrollment.lessonsTotal + learner.enrollment.extraLessons}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Paid</dt>
                      <dd className="text-success">{money(learner.enrollment.amountPaid)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Balance due</dt>
                      <dd className={learner.enrollment.balanceDue > 0 ? 'font-medium text-warning' : 'text-ink'}>
                        {money(learner.enrollment.balanceDue)}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-sm text-muted">No active course enrollment yet.</p>
                )}

                <Link
                  to={`/parent/learner/${learner.id}`}
                  className="inline-block rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark"
                >
                  View details
                </Link>
              </div>
            ))}
          </div>
        )}
      </PageState>
    </div>
  );
}
