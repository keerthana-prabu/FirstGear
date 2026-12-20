// Learner home screen (owner: Member B).
// Cards: verification banner, next lesson, course progress ring, skills, licence countdown, balance due.

import { Link } from 'react-router-dom';
import { CalendarClock, Wallet, Info } from 'lucide-react';
import Countdown from '../../components/shared/Countdown';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { currentUserName } from '../../services/authService';
import { fetchMyProfile } from '../../services/learnerService';
import { fetchMyEnrollment } from '../../services/enrollmentService';
import { fetchNextLesson, fetchNeedsReschedule, fetchMyPendingReassignments } from '../../services/lessonService';
import { fetchNotes, fetchAttempts } from '../../services/progressService';
import { fetchLicence } from '../../services/licenceService';
import { money, dateOnly, badgeClass } from '../../lib/bFormat';
import { getLicenceStatus } from '../../lib/licenceHelpers';
import { balanceDue } from '../../lib/paymentHelpers';
import { summariseSkills, isReadyForTest } from '../../lib/progressHelpers';

// Circular progress made with two SVG circles. The second one is drawn only part of the way round.
function ProgressRing({ value, max }) {
  const r = 36;
  const circumference = 2 * Math.PI * r;
  const fraction = max ? value / max : 0;
  return (
    <div className="relative h-24 w-24">
      <svg viewBox="0 0 96 96" className="h-24 w-24 -rotate-90">
        <circle cx="48" cy="48" r={r} fill="none" strokeWidth="10" className="stroke-border" />
        <circle
          cx="48" cy="48" r={r} fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-primary"
          strokeDasharray={circumference} strokeDashoffset={circumference * (1 - fraction)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-lg font-bold text-ink">{value}/{max}</span>
        <span className="text-xs text-muted">lessons</span>
      </div>
    </div>
  );
}

const Card = ({ title, children }) => (
  <div className="rounded-xl bg-surface p-5 shadow">
    <h2 className="mb-3 font-semibold text-ink">{title}</h2>
    {children}
  </div>
);

export default function Dashboard() {
  // Fetch everything the dashboard needs in parallel
  const { data, loading, error, reload } = useLoad(async () => {
    const [profile, enrollment, nextLesson, notes, licence, attempts, needsReschedule, pendingReassignments] = await Promise.all([
      fetchMyProfile(),
      fetchMyEnrollment(),
      fetchNextLesson(),
      fetchNotes(),
      fetchLicence(),
      fetchAttempts(),
      fetchNeedsReschedule(),
      fetchMyPendingReassignments().catch(() => []),
    ]);
    return { profile, enrollment, nextLesson, notes, licence, attempts, needsReschedule, pendingReassignments };
  });

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <h1 className="text-2xl font-bold text-ink">Hi{currentUserName() ? `, ${currentUserName().split(' ')[0]}` : ''}</h1>
      <PageState loading={loading} error={error} onRetry={reload}>
        {data && <DashboardBody {...data} />}
      </PageState>
    </div>
  );
}

function DashboardBody({ profile, enrollment, nextLesson, notes, licence, attempts, needsReschedule, pendingReassignments = [] }) {
  const due = enrollment ? balanceDue(enrollment) : 0;
  const skills = summariseSkills(notes);
  const status = getLicenceStatus(licence?.ll_issue_date);
  const ready = isReadyForTest(notes[0]?.ready_for_test, attempts); // notes are newest first

  return (
    <>
      {/* Pending instructor reassignment consent banner */}
      {pendingReassignments.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-warning bg-warning/10 p-4 text-sm text-warning">
          <Info size={20} className="shrink-0" />
          <p>
            Your driving lesson instructor has been proposed for reassignment ({pendingReassignments.length} pending).{' '}
            <Link to="/learner/my-lessons" className="font-semibold underline">Review and respond</Link>
          </p>
        </div>
      )}

      {/* Reschedule banner */}
      {needsReschedule && (
        <div className="flex items-start gap-2 rounded-xl bg-warning/10 p-4 text-sm text-warning">
          <Info size={20} />
          <p>
            Your lesson on {needsReschedule.date} at {needsReschedule.startTime} needs to be rescheduled.{' '}
            <Link to="/learner/reschedule" className="font-semibold underline">Reschedule now</Link>
          </p>
        </div>
      )}

      {/* Verification banner (only for non-licence holders) */}
      {!profile?.has_licence && profile?.verification_status !== 'verified' && (
        <div className="flex items-start gap-2 rounded-xl bg-warning/10 p-4 text-sm text-warning">
          <Info size={20} />
          <p>
            {profile
              ? 'Your documents are not verified yet.'
              : 'Complete your profile and upload your documents, or mark that you already have a driving licence.'}{' '}
            <Link to="/learner/profile" className="font-semibold underline">Open profile</Link>
          </p>
        </div>
      )}

      {profile?.has_licence && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-success/10 p-3 text-sm text-success">
          <span>
            Existing licence holder{profile.licence_number ? ` · ${profile.licence_number}` : ''} — ready to book 1-hour refresher or practice lessons.
          </span>
          <Link to="/learner/book?type=refresher" className="font-semibold underline">
            Book practice lesson
          </Link>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Next lesson">
          {nextLesson ? (
            <div className="flex gap-3">
              <CalendarClock className="text-primary" size={20} />
              <div className="text-sm text-ink">
                <p className="font-semibold">
                  {dateOnly(nextLesson.date)}, {nextLesson.startTime}
                  {nextLesson.endTime ? ` - ${nextLesson.endTime}` : ''}
                </p>
                <p>Instructor: {nextLesson.instructor}</p>
                {nextLesson.vehicle && <p>Vehicle: {nextLesson.vehicle}</p>}
                {nextLesson.pickup && <p className="text-muted">Pick-up: {nextLesson.pickup}</p>}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">No lesson booked. <Link to="/learner/book" className="text-primary">Book one</Link></p>
          )}
        </Card>

        <Card title="Course progress">
          {enrollment ? (
            <div className="flex items-center gap-4">
              <ProgressRing value={enrollment.lessons_used} max={enrollment.lessons_total} />
              <div className="text-sm">
                <p className="font-medium text-ink">{enrollment.course?.name}</p>
                <p className="text-muted">{Math.max(0, enrollment.lessons_total - enrollment.lessons_used)} lessons left</p>
                {ready && <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs ${badgeClass.success}`}>Ready for test</span>}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">Not enrolled yet. <Link to="/learner/courses" className="text-primary">See courses</Link></p>
          )}
        </Card>

        <Card title="Skills">
          <div className="space-y-2 text-sm">
            <div>
              <p className="text-muted">Strengths</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {skills.strengths.length === 0 && <span className="text-muted">Nothing yet</span>}
                {skills.strengths.map((s) => <span key={s} className={`rounded-full px-2 py-0.5 ${badgeClass.success}`}>{s}</span>)}
              </div>
            </div>
            <div>
              <p className="text-muted">Needs practice</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {skills.weakSpots.length === 0 && <span className="text-muted">Nothing yet</span>}
                {skills.weakSpots.map((s) => <span key={s} className={`rounded-full px-2 py-0.5 ${badgeClass.warning}`}>{s}</span>)}
              </div>
            </div>
            <Link to="/learner/progress" className="inline-block pt-1 text-primary">See full progress</Link>
          </div>
        </Card>

        <Card title="Learner's licence">
          {status.state === 'not_issued' ? (
            <p className="text-sm text-muted">{status.label}. Dates appear here once the school records them.</p>
          ) : (
            <div className="space-y-2">
              <Countdown
                targetDate={status.state === 'waiting' ? status.eligibleDate : status.expiryDate}
                label={status.label}
                tone={status.tone}
              />
              <Link to="/learner/licence" className="text-sm text-primary">Open licence page</Link>
            </div>
          )}
        </Card>

        {due > 0 && (
          <Card title="Balance due">
            <div className="flex items-center gap-3">
              <Wallet className="text-warning" size={20} />
              <div className="text-sm">
                <p className="text-xl font-bold text-warning">{money(due)}</p>
                <p className="text-muted">Needed before your test is booked.</p>
                <Link to="/learner/payments" className="text-primary">Pay now</Link>
              </div>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
