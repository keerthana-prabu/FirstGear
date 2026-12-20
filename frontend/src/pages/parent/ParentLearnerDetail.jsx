import { Link, useParams } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import SkillBars from '../../components/shared/SkillBars';
import useLoad from '../../hooks/useLoad';
import { fetchParentLearnerDetail } from '../../services/parentService';
import { badgeClass, dateOnly, dateTime, money } from '../../lib/bFormat';
import { showTime } from '../../lib/timeFormat';
import { summariseSkills, scorePercent } from '../../lib/progressHelpers';

export default function ParentLearnerDetail() {
  const { learnerId } = useParams();
  const { data, loading, error, reload } = useLoad(
    () => fetchParentLearnerDetail(learnerId),
    [learnerId],
  );

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-ink">{data?.learner?.name || 'Learner details'}</h1>
        <Link to="/parent" className="rounded-lg border border-border px-3 py-1.5 text-sm text-ink hover:border-primary">
          Back
        </Link>
      </div>

      <PageState loading={loading} error={error} onRetry={reload}>
        {data && <DetailBody data={data} />}
      </PageState>
    </div>
  );
}

function DetailBody({ data }) {
  const { learner, lessons = [], notes = [], attempts = [], licence, payments = [] } = data;
  const upcoming = lessons.filter((l) => l.status === 'booked' || l.status === 'needs_reschedule');
  const completed = lessons.filter((l) => l.status === 'completed' || l.status === 'no_show');
  const summary = summariseSkills(notes);

  return (
    <div className="space-y-5">
      {/* Course & payment summary */}
      <section className="rounded-xl border border-border bg-surface p-4 space-y-2">
        <h2 className="font-semibold text-ink">Enrollment &amp; fees</h2>
        {learner.enrollment ? (
          <div className="grid gap-3 sm:grid-cols-4 text-sm">
            <div>
              <p className="text-xs text-muted">Course</p>
              <p className="font-medium text-ink">{learner.enrollment.courseName}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Total fee</p>
              <p className="text-ink">{money(learner.enrollment.amountTotal)}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Paid</p>
              <p className="text-success">{money(learner.enrollment.amountPaid)}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Balance due</p>
              <p className={learner.enrollment.balanceDue > 0 ? 'font-semibold text-warning' : 'text-ink'}>
                {money(learner.enrollment.balanceDue)}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">Not enrolled in an active course.</p>
        )}
      </section>

      {/* Lessons */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4 space-y-2">
          <h2 className="font-semibold text-ink">Upcoming lessons ({upcoming.length})</h2>
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted">No upcoming lessons scheduled.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {upcoming.map((l) => (
                <li key={l.id} className="rounded-lg border border-border p-3">
                  <p className="font-medium text-ink">
                    {l.date} · {showTime(l.start_time)} - {showTime(l.end_time)}
                  </p>
                  <p className="text-xs text-muted">
                    {l.instructorName}{l.vehicle ? ` · ${l.vehicle}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-border bg-surface p-4 space-y-2">
          <h2 className="font-semibold text-ink">Completed lessons ({completed.length})</h2>
          {completed.length === 0 ? (
            <p className="text-sm text-muted">No completed lessons yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {completed.map((l) => (
                <li key={l.id} className="flex items-start justify-between gap-2 rounded-lg border border-border p-3">
                  <div>
                    <p className="font-medium text-ink">
                      {l.date} · {showTime(l.start_time)}
                    </p>
                    <p className="text-xs text-muted">{l.instructorName}</p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${badgeClass[l.status === 'completed' ? 'success' : 'danger']}`}>
                    {l.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Driving progress */}
      <section className="rounded-xl border border-border bg-surface p-4 space-y-3">
        <h2 className="font-semibold text-ink">Driving progress</h2>
        <SkillBars skills={summary.averages} />
        {notes.length > 0 && (
          <div className="space-y-2 pt-2">
            {notes.slice(0, 5).map((n) => (
              <div key={n.id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium text-ink">
                  {dateOnly(n.created)} · {n.instructorName}
                </p>
                {n.remark && <p className="text-muted">{n.remark}</p>}
              </div>
            ))}
          </div>
        )}
        {attempts.length > 0 && (
          <div className="pt-2">
            <h3 className="text-xs font-semibold uppercase text-muted">Recent mock tests</h3>
            <p className="text-sm text-ink">
              {attempts.slice(0, 3).map((a) => `${a.score}/${a.total} (${scorePercent(a)}%)`).join(' · ')}
            </p>
          </div>
        )}
      </section>

      {/* Licence status */}
      <section className="rounded-xl border border-border bg-surface p-4 space-y-1 text-sm">
        <h2 className="font-semibold text-ink">Licence status</h2>
        {licence ? (
          <p className="text-muted">
            LL applied: {licence.ll_applied_date ? licence.ll_applied_date.slice(0, 10) : '-'} · LL issued:{' '}
            {licence.ll_issue_date ? licence.ll_issue_date.slice(0, 10) : '-'} · Test date:{' '}
            {licence.test_date ? licence.test_date.slice(0, 10) : '-'} · Result:{' '}
            <span className="font-medium capitalize text-ink">{licence.test_result}</span>
          </p>
        ) : (
          <p className="text-muted">No licence record yet.</p>
        )}
      </section>

      {/* Payment history */}
      <section className="rounded-xl border border-border bg-surface p-4 space-y-2">
        <h2 className="font-semibold text-ink">Payments</h2>
        {payments.length === 0 ? (
          <p className="text-sm text-muted">No payments recorded yet.</p>
        ) : (
          <div className="space-y-2 text-sm">
            {payments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
                <div>
                  <p className="font-medium text-ink">{p.invoice_no}</p>
                  <p className="text-xs text-muted">
                    {p.paid_at ? dateTime(p.paid_at) : '-'} · <span className="uppercase">{p.method}</span>
                  </p>
                </div>
                <span className="font-semibold text-ink">{money(p.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
