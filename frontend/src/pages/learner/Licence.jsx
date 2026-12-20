// Licence page (owner: Member B): stepper, countdown, review after a pass, extra lessons after a fail.
// To preview the pass or fail screens, set DEMO_RESULT to 'pass' or 'fail'. Set it back to null before the demo.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import Countdown from '../../components/shared/Countdown';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchLicence, saveReview, saveTestDate } from '../../services/licenceService';
import { fetchMyEnrollment } from '../../services/enrollmentService';
import { fetchMyProfile } from '../../services/learnerService';
import { fetchCourses } from '../../services/courseService';
import { friendlyError } from '../../borm/errors';
import { dateOnly, money, inputClass } from '../../lib/bFormat';
import { getLicenceStatus } from '../../lib/licenceHelpers';
import { balanceDue } from '../../lib/paymentHelpers';
import { EXTRA_LESSON_PRICE } from '../../lib/constants';
import { nextCourseSuggestion } from '../../lib/courseHelpers';

const DEMO_RESULT = null; // null | 'pass' | 'fail'

const steps = ['Documents', "Learner's licence applied", 'Waiting period', 'Test eligible', 'Test booked', 'Result'];

// Which step is the learner on? Returns 0 to 6 (6 means everything done).
function currentStep(licence, status, verified, result) {
  if (result !== 'pending') return 6;
  if (licence?.test_date) return 4;
  if (status.state === 'eligible' || status.state === 'expiring_soon') return 3;
  if (licence?.ll_applied_date) return 2;
  return verified ? 1 : 0;
}

function Stepper({ current }) {
  return (
    <ol className="space-y-3">
      {steps.map((label, i) => (
        <li key={label} className="flex items-center gap-3">
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${
              i < current ? 'bg-success text-white' : i === current ? 'bg-primary text-white' : 'bg-border text-muted'
            }`}
          >
            {i < current ? '✓' : i + 1}
          </span>
          <span className={i === current ? 'font-semibold text-ink' : 'text-muted'}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

export default function Licence() {
  const { data, loading, error, reload } = useLoad(async () => {
    const [licence, enrollment, profile, allCourses] = await Promise.all([
      fetchLicence(),
      fetchMyEnrollment(),
      fetchMyProfile(),
      fetchCourses(),
    ]);
    return { licence, enrollment, profile, allCourses };
  });

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-2xl font-bold text-ink">My licence journey</h1>
      <PageState loading={loading} error={error} onRetry={reload}>
        {data && <LicenceBody {...data} onChanged={reload} />}
      </PageState>
    </div>
  );
}

function LicenceBody({ licence, enrollment, profile, allCourses, onChanged }) {
  const result = DEMO_RESULT || licence?.test_result || 'pending';
  const status = getLicenceStatus(licence?.ll_issue_date);
  const enrolled = enrollment?.status === 'active';
  const due = enrollment ? balanceDue(enrollment) : 0;
  const step = currentStep(licence, status, profile?.verification_status === 'verified', result);

  // review (after pass)
  const [rating, setRating] = useState(licence?.review_rating || 0);
  const [comment, setComment] = useState(licence?.review_text || '');
  const [reviewDone, setReviewDone] = useState(Boolean(licence?.review_rating));
  const [reviewError, setReviewError] = useState('');
  // new test date (after fail)
  const [newDate, setNewDate] = useState('');
  const [dateMessage, setDateMessage] = useState('');

  const suggestion = nextCourseSuggestion(enrollment?.course, allCourses);

  async function submitReview() {
    if (rating === 0) return setReviewError('Tap a star to rate us');
    setReviewError('');
    try {
      await saveReview(licence, rating, comment);
      setReviewDone(true);
    } catch (err) {
      setReviewError(friendlyError(err));
    }
  }

  async function saveDate() {
    setDateMessage('');
    try {
      await saveTestDate(licence, newDate);
      setDateMessage('Test date saved.');
      onChanged();
    } catch (err) {
      setDateMessage(friendlyError(err));
    }
  }

  return (
    <>
      <div className="rounded-xl bg-surface p-5 shadow">
        <Stepper current={step} />
      </div>

      {/* Countdown tile with the colour rules */}
      {status.state === 'not_issued' ? (
        <p className="rounded-xl bg-surface p-5 text-muted shadow">{status.label}. Your dates will show here once the school records them.</p>
      ) : (
        <div className="space-y-2 rounded-xl bg-surface p-5 shadow">
          <Countdown
            targetDate={status.state === 'waiting' ? status.eligibleDate : status.expiryDate}
            label={status.label}
            tone={status.tone}
          />
          <div className="text-sm text-muted">
            <p>Test eligible from: {dateOnly(status.eligibleDate)}</p>
            <p>Licence expires: {dateOnly(status.expiryDate)}</p>
            {licence?.test_date && <p className="font-medium text-ink">Test booked for {dateOnly(licence.test_date)}</p>}
          </div>
        </div>
      )}

      {due > 0 && (
        <p className="rounded-xl bg-warning/10 p-4 text-sm text-warning">
          Clear your balance of {money(due)} before the RTO test can be booked.{' '}
          <Link to="/learner/payments" className="font-semibold underline">Pay now</Link>
        </p>
      )}

      {/* After a pass */}
      {result === 'pass' && (
        <div className="space-y-3 rounded-xl bg-success/10 p-5">
          <h2 className="text-lg font-bold text-success">Congratulations, you passed!</h2>
          {reviewDone ? (
            <p className="text-ink">Thanks for your review.</p>
          ) : (
            <>
              <p className="text-sm text-ink">How was your experience?</p>
              <div className="flex gap-1 text-3xl">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} onClick={() => setRating(n)} aria-label={`${n} stars`} className={n <= rating ? 'text-accent' : 'text-border'}>
                    ★
                  </button>
                ))}
              </div>
              <textarea className={inputClass} rows={2} placeholder="Comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
              {reviewError && <p className="text-sm text-danger">{reviewError}</p>}
              <button onClick={submitReview} className="rounded-lg bg-primary px-5 py-2 text-white">Submit review</button>
            </>
          )}
          {suggestion && (
            <p className="border-t border-success/30 pt-3 text-sm text-ink">
              Next up: <span className="font-semibold">{suggestion.name}</span> ({money(suggestion.price)}
              {suggestion.price_type === 'per_lesson' ? ' per lesson' : ''}).{' '}
              <Link to="/learner/courses" className="text-primary underline">See courses</Link>
            </p>
          )}
        </div>
      )}

      {/* After a fail (enrolled learners only) */}
      {result === 'fail' && (
        <div className="space-y-3 rounded-xl bg-danger/10 p-5">
          <h2 className="text-lg font-bold text-danger">Test not cleared this time</h2>
          {enrolled ? (
            <>
              <Link to="/learner/book" className="inline-block rounded-lg bg-primary px-5 py-2 text-white">
                Book extra lessons at {money(EXTRA_LESSON_PRICE)}
              </Link>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-ink">New test date</label>
                <input type="date" className={inputClass} value={newDate} onChange={(e) => { setNewDate(e.target.value); setDateMessage(''); }} />
                <button
                  disabled={!newDate}
                  onClick={saveDate}
                  className="rounded-lg border border-primary px-4 py-2 text-sm text-primary disabled:opacity-50"
                >
                  Save test date
                </button>
                {dateMessage && <p className="text-sm text-ink">{dateMessage}</p>}
              </div>
            </>
          ) : (
            <p className="text-sm text-ink">Extra lessons are available to enrolled learners only.</p>
          )}
        </div>
      )}
    </>
  );
}
