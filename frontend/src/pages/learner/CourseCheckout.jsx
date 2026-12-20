// Checkout: pay in full or half now (owner: Member B). Payments are only RECORDED, there is no gateway.
// Enrolment becomes active after the first payment (see createEnrolment in enrollmentService.js).

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchCourse } from '../../services/courseService';
import { fetchMyEnrollment, createEnrolment } from '../../services/enrollmentService';
import { fetchMyProfile } from '../../services/learnerService';
import { fetchLicence } from '../../services/licenceService';
import { isRefresherCourse, checkRefresherEligibility } from '../../lib/licenceHelpers';
import { validateLearnerDob } from '../../lib/authValidation';
import { AGE_RESTRICTION_MESSAGE, REFRESHER_ELIGIBILITY_MESSAGE } from '../../lib/constants';
import { friendlyError } from '../../borm/errors';
import { money } from '../../lib/bFormat';
import { planPayment, splitGst } from '../../lib/paymentHelpers';

export default function CourseCheckout() {
  const { courseId } = useParams();
  // Load course, enrolment, profile, and licence together for eligibility checks
  const { data, loading, error, reload } = useLoad(async () => {
    const [course, enrollment, profile, licence] = await Promise.all([
      fetchCourse(courseId),
      fetchMyEnrollment(),
      fetchMyProfile().catch(() => null),
      fetchLicence().catch(() => null),
    ]);
    return { course, enrollment, profile, licence };
  }, [courseId]);

  return (
    <PageState loading={loading} error={error} onRetry={reload}>
      {data && (
        <CheckoutBody
          course={data.course}
          enrollment={data.enrollment}
          profile={data.profile}
          licence={data.licence}
        />
      )}
    </PageState>
  );
}

function CheckoutBody({ course, enrollment, profile, licence }) {
  const [plan, setPlan] = useState('full'); // full | half
  const [method, setMethod] = useState('upi'); // upi | card | cash
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  if (!course) {
    return (
      <p className="p-4 text-muted">
        Course not found. <Link className="text-primary" to="/learner/courses">Back to courses</Link>
      </p>
    );
  }

  // Refresher course eligibility: valid unexpired driving licence required.
  if (isRefresherCourse(course)) {
    const eligibility = checkRefresherEligibility({ profile, licenceRecord: licence });
    if (!eligibility.ok) {
      return (
        <div className="mx-auto max-w-md space-y-4 p-4">
          <h1 className="text-2xl font-bold text-ink">{course.name}</h1>
          <div className="rounded-xl border border-warning bg-warning/10 p-4 text-sm text-warning">
            <p>{REFRESHER_ELIGIBILITY_MESSAGE}</p>
            {eligibility.reason === 'expired_licence' && (
              <p className="mt-2 text-xs font-medium">Your saved driving licence expiry date has passed.</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/learner/courses" className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white">
              Explore regular courses
            </Link>
            <Link to="/learner/profile" className="rounded-lg border border-border px-5 py-2 text-sm font-medium text-ink">
              Update licence details
            </Link>
          </div>
        </div>
      );
    }
  }

  // Enforce 18+ minimum age rule before enrolment.
  if (profile?.dob) {
    const ageCheck = validateLearnerDob(profile.dob, new Date(), { required: false });
    if (!ageCheck.ok) {
      return (
        <div className="mx-auto max-w-md space-y-4 p-4">
          <h1 className="text-2xl font-bold text-ink">Enrolment restricted</h1>
          <p className="rounded-xl border border-danger bg-danger/10 p-4 text-sm text-danger">
            {ageCheck.message || AGE_RESTRICTION_MESSAGE}
          </p>
          <Link to="/learner/profile" className="inline-block rounded-lg border border-border px-5 py-2 text-sm font-medium text-ink">
            Review profile
          </Link>
        </div>
      );
    }
  }

  // Refresher is paid lesson by lesson when booking, so there is no enrolment to create
  if (course.price_type === 'per_lesson') {
    return (
      <div className="mx-auto max-w-md space-y-3 p-4">
        <h1 className="text-2xl font-bold text-ink">{course.name}</h1>
        <p className="text-muted">
          Refresher lessons cost {money(course.price)} each and are paid when you book a lesson. There is nothing to
          pay here.
        </p>
        <Link to="/learner/book?type=refresher" className="inline-block rounded-lg bg-primary px-5 py-2 text-white">
          Book a refresher lesson
        </Link>
      </div>
    );
  }

  // Already enrolled: stop here so nobody pays twice by accident
  if (enrollment && ['active', 'pending_payment'].includes(enrollment.status)) {
    return (
      <div className="mx-auto max-w-md space-y-3 p-4">
        <h1 className="text-2xl font-bold text-ink">You are already enrolled</h1>
        <p className="text-muted">
          Your current course is {enrollment.course?.name || 'active'}. To pay a remaining balance, go to Payments.
        </p>
        <Link to="/learner/payments" className="inline-block rounded-lg bg-primary px-5 py-2 text-white">
          Open payments
        </Link>
      </div>
    );
  }

  const { now, later } = planPayment(course.price, plan);

  async function pay() {
    setSaving(true);
    setError('');
    try {
      const result = await createEnrolment({ course, method, now });
      setDone(result.payment);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    const isPendingCash = done.status === 'pending' && done.method === 'cash';
    return (
      <div className="mx-auto max-w-md space-y-3 p-6 text-center">
        <h1 className={`text-2xl font-bold ${isPendingCash ? 'text-warning' : 'text-success'}`}>
          {isPendingCash ? 'Cash payment submitted' : 'You are enrolled!'}
        </h1>
        <p className="text-ink">
          {isPendingCash
            ? `${money(done.amount)} via CASH is pending confirmation by an administrator. Reference Invoice: ${done.invoice_no}.`
            : `${money(done.amount)} paid by ${done.method.toUpperCase()}. Invoice ${done.invoice_no}.`}
        </p>
        {isPendingCash && (
          <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">
            Your enrolment will become active once the school confirms receipt of your cash payment.
          </p>
        )}
        {!isPendingCash && later > 0 && (
          <p className="text-sm text-muted">Balance of {money(later)} is due before your licence test.</p>
        )}
        <div className="flex justify-center gap-3 pt-2">
          <Link to={`/learner/invoice/${done.id}`} className="rounded-lg bg-primary px-5 py-2 text-white">
            View invoice
          </Link>
          <Link to="/learner/dashboard" className="rounded-lg border border-border px-5 py-2 text-ink">
            Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const choice = (active) =>
    `w-full rounded-lg border p-4 text-left ${active ? 'border-primary bg-primary/10' : 'border-border bg-surface'}`;

  return (
    <div className="mx-auto max-w-md space-y-5 p-4">
      <h1 className="text-2xl font-bold text-ink">Enrol in {course.name}</h1>

      <div className="space-y-3">
        <p className="text-sm font-medium text-ink">How would you like to pay?</p>
        <button className={choice(plan === 'full')} onClick={() => setPlan('full')}>
          <span className="font-semibold text-ink">Pay in full</span>
          <span className="block text-sm text-muted">{money(course.price)} now</span>
        </button>
        <button className={choice(plan === 'half')} onClick={() => setPlan('half')}>
          <span className="font-semibold text-ink">Pay half now</span>
          <span className="block text-sm text-muted">
            {money(planPayment(course.price, 'half').now)} now, rest before your test
          </span>
        </button>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-ink">Payment method</p>
        <div className="flex gap-2">
          {['upi', 'card', 'cash'].map((m) => (
            <button
              key={m}
              onClick={() => setMethod(m)}
              className={`flex-1 rounded-lg border py-2 text-sm font-medium uppercase ${
                method === m ? 'border-primary bg-primary text-white' : 'border-border bg-surface text-ink'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">
          {method === 'cash'
            ? 'Cash payments remain Pending until confirmed as received by an administrator.'
            : 'Payments are recorded by the app. No real money moves in this demo.'}
        </p>
      </div>

      <div className="rounded-xl bg-surface p-4 text-sm shadow">
        <div className="flex justify-between"><span className="text-muted">Pay now</span><span className="font-semibold text-ink">{money(now)}</span></div>
        <div className="flex justify-between"><span className="text-muted">Includes GST (18%)</span><span className="text-ink">{money(splitGst(now).gst)}</span></div>
        <div className="flex justify-between"><span className="text-muted">Balance later</span><span className="text-ink">{money(later)}</span></div>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      <button
        onClick={pay}
        disabled={saving}
        className="w-full rounded-lg bg-primary py-3 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
      >
        {saving
          ? 'Submitting...'
          : method === 'cash'
            ? `Submit cash payment (${money(now)})`
            : `Pay ${money(now)}`}
      </button>
    </div>
  );
}
