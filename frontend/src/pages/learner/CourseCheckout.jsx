// Checkout: pay in full or half now (owner: Member B). Payments are only RECORDED, there is no gateway.
// Enrolment becomes active after the first payment (see createEnrolment in enrollmentService.js).

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchCourse } from '../../services/courseService';
import { fetchMyEnrollment, createEnrolment } from '../../services/enrollmentService';
import { friendlyError } from '../../borm/errors';
import { money } from '../../lib/bFormat';
import { planPayment, splitGst } from '../../lib/paymentHelpers';

export default function CourseCheckout() {
  const { courseId } = useParams();
  // Load the course and the learner's current enrolment together
  const { data, loading, error, reload } = useLoad(async () => {
    const [course, enrollment] = await Promise.all([fetchCourse(courseId), fetchMyEnrollment()]);
    return { course, enrollment };
  }, [courseId]);

  return (
    <PageState loading={loading} error={error} onRetry={reload}>
      {data && <CheckoutBody course={data.course} enrollment={data.enrollment} />}
    </PageState>
  );
}

function CheckoutBody({ course, enrollment }) {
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

  // Refresher is paid lesson by lesson when booking, so there is no enrolment to create
  if (course.price_type === 'per_lesson') {
    return (
      <div className="mx-auto max-w-md space-y-3 p-4">
        <h1 className="text-2xl font-bold text-ink">{course.name}</h1>
        <p className="text-muted">
          Refresher lessons cost {money(course.price)} each and are paid when you book a lesson. There is nothing to
          pay here.
        </p>
        <Link to="/learner/book" className="inline-block rounded-lg bg-primary px-5 py-2 text-white">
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
    return (
      <div className="mx-auto max-w-md space-y-3 p-6 text-center">
        <h1 className="text-2xl font-bold text-success">You are enrolled!</h1>
        <p className="text-ink">
          {money(done.amount)} paid by {done.method.toUpperCase()}. Invoice {done.invoice_no}.
        </p>
        {later > 0 && <p className="text-sm text-muted">Balance of {money(later)} is due before your licence test.</p>}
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
        <p className="text-xs text-muted">Payments are recorded by the app. No real money moves in this demo.</p>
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
        {saving ? 'Recording payment...' : `Pay ${money(now)}`}
      </button>
    </div>
  );
}
