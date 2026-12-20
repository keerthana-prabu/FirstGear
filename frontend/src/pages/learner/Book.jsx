import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import SlotPicker from '../../components/shared/SlotPicker';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import { fetchMyEnrollment } from '../../services/enrollmentService';
import { fetchMyProfile } from '../../services/learnerService';
import { fetchLicence } from '../../services/licenceService';
import { checkRefresherEligibility } from '../../lib/licenceHelpers';
import {
  fetchAvailability,
  fetchBookingInstructors,
  fetchMyLessonSummary,
  bookLesson,
  fetchMyWaitlist,
  joinWaitlist,
} from '../../services/lessonService';
import { getNextDays } from '../../lib/lessonHelpers';
import { ONE_HOUR_MINUTES, REFRESHER_ELIGIBILITY_MESSAGE } from '../../lib/constants';
import { showTime } from '../../lib/timeFormat';
import { inputClass } from '../../lib/bFormat';
import { BormConflictError, friendlyError } from '../../borm/errors';

const GENDER_OPTIONS = [
  { value: 'any', label: 'Any instructor' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
];

const SHIFT_OPTIONS = [
  { value: 'all', label: 'All shifts' },
  { value: 'morning', label: 'Morning (6 AM – 1 PM)' },
  { value: 'evening', label: 'Evening (1 PM – 8 PM)' },
];

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        'rounded-full border px-4 py-1.5 text-sm font-medium transition ' +
        (active
          ? 'border-primary bg-primary text-white'
          : 'border-border bg-surface text-ink hover:bg-background')
      }
    >
      {children}
    </button>
  );
}

export default function Book() {
  const [searchParams] = useSearchParams();
  const initialType = searchParams.get('type') || '';

  const { data, loading, error, reload } = useLoad(async () => {
    const [enrollment, summary, profile, licence] = await Promise.all([
      fetchMyEnrollment(),
      fetchMyLessonSummary(),
      fetchMyProfile(),
      fetchLicence().catch(() => null),
    ]);
    return { enrollment, summary, profile, licence };
  });

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-ink">Book a lesson</h1>
          <p className="mt-1 text-muted">
            Every driving class is 1 hour ({ONE_HOUR_MINUTES} minutes). Pick a day, shift, and slot.
          </p>
        </div>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          60 min / lesson
        </span>
      </div>

      <PageState loading={loading} error={error} onRetry={reload}>
        {data && (
          <BookBody
            enrollment={data.enrollment}
            summary={data.summary}
            profile={data.profile}
            licence={data.licence}
            initialType={initialType}
            onSummaryChanged={reload}
          />
        )}
      </PageState>
    </div>
  );
}

function BookBody({ enrollment, summary, profile, licence, initialType, onSummaryChanged }) {
  const days = getNextDays(7);
  const profileHasLicence = Boolean(profile?.has_licence);
  const hasActiveEnrollment = enrollment?.status === 'active';

  const defaultHasLicence =
    profileHasLicence || initialType === 'refresher' || initialType === 'practice';

  const [hasLicence, setHasLicence] = useState(defaultHasLicence);
  const [licenceNumber, setLicenceNumber] = useState(profile?.licence_number || '');
  const [licenceType, setLicenceType] = useState(profile?.licence_type || 'LMV');
  const [licenceExpiry, setLicenceExpiry] = useState(
    profile?.licence_expiry ? profile.licence_expiry.slice(0, 10) : '',
  );

  const [bookingMode, setBookingMode] = useState(
    hasActiveEnrollment && !['refresher', 'practice'].includes(initialType) ? 'course' : 'refresher',
  );
  const [practiceKind, setPracticeKind] = useState(
    initialType === 'practice' ? 'practice' : 'refresher',
  );
  const [vehicleChoice, setVehicleChoice] = useState('car');
  const [paymentMethod, setPaymentMethod] = useState('upi');

  const [date, setDate] = useState(days[0].value);
  const [gender, setGender] = useState('any');
  const [shiftFilter, setShiftFilter] = useState('all');
  const [instructorId, setInstructorId] = useState('');
  const [pickup, setPickup] = useState(false);
  const [pickupAddress, setPickupAddress] = useState('');
  const [chosenSlot, setChosenSlot] = useState(null);
  const [booking, setBooking] = useState(false);
  const [modalError, setModalError] = useState('');
  const [notice, setNotice] = useState(null);

  const isStandalone = hasLicence && (!hasActiveEnrollment || bookingMode === 'refresher');
  const refresherEligibility = checkRefresherEligibility({
    profile,
    licenceRecord: licence,
    candidateLicence: hasLicence
      ? {
          has_licence: true,
          licence_number: licenceNumber,
          licence_expiry: licenceExpiry,
        }
      : null,
  });
  const canFetchSlots = (isStandalone && refresherEligibility.ok) || (!isStandalone && hasActiveEnrollment);

  const vehicleType = isStandalone ? vehicleChoice : (enrollment?.course?.vehicle_type || 'car');
  const isCar = vehicleType === 'car';

  const instructorsList = useLoad(
    () => (canFetchSlots ? fetchBookingInstructors({ vehicleType, gender }) : []),
    [canFetchSlots, vehicleType, gender],
  );

  const availability = useLoad(
    () =>
      canFetchSlots
        ? fetchAvailability({
            enrollmentId: isStandalone ? '' : enrollment.id,
            lessonType: isStandalone ? practiceKind : 'regular',
            vehicleType: isStandalone ? vehicleChoice : '',
            shift: shiftFilter,
            instructorId,
            date,
            gender,
          })
        : null,
    [isStandalone, enrollment?.id, canFetchSlots, practiceKind, vehicleChoice, shiftFilter, instructorId, date, gender],
  );
  const waitlist = useLoad(() => (canFetchSlots ? fetchMyWaitlist() : []), [canFetchSlots]);

  const visibleSlots = availability.data?.slots || [];
  const waitlistedStarts = new Set(
    (waitlist.data || [])
      .filter((w) => w.date === date && w.vehicle_type === vehicleType)
      .map((w) => w.start_time),
  );

  async function handleJoinWaitlist(slot) {
    try {
      await joinWaitlist({ date, startTime: slot.start, vehicleType });
      setNotice({
        type: 'success',
        text: `Added to waitlist for ${date}, ${showTime(slot.start)} - ${showTime(slot.end)}. We will notify you if it opens.`,
      });
      waitlist.reload();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  }

  async function handleConfirm() {
    if (isCar && pickup && !pickupAddress.trim()) {
      setModalError('Please enter a pick-up address.');
      return;
    }

    setBooking(true);
    setModalError('');
    try {
      const res = await bookLesson({
        enrollmentId: isStandalone ? '' : enrollment.id,
        lessonType: isStandalone ? practiceKind : 'regular',
        vehicleType: isStandalone ? vehicleChoice : '',
        hasLicence,
        licenceNumber,
        licenceType,
        licenceExpiry,
        paymentMethod: isStandalone ? paymentMethod : '',
        date,
        startTime: chosenSlot.start,
        instructorId: chosenSlot.instructorId,
        vehicleId: chosenSlot.vehicleId,
        pickup: isCar && pickup,
        pickupAddress,
      });
      const payText = res?.payment
        ? res.payment.status === 'pending'
          ? ` Cash payment (${res.payment.invoice_no}) is pending admin confirmation.`
          : ` Payment recorded (${res.payment.invoice_no}).`
        : '';
      setNotice({
        type: 'success',
        text: `Booked 1-hour lesson: ${date}, ${showTime(chosenSlot.start)} - ${showTime(chosenSlot.end)} with ${chosenSlot.instructorName}.${payText}`,
      });
      setChosenSlot(null);
      availability.reload();
      onSummaryChanged();
    } catch (err) {
      if (err instanceof BormConflictError) {
        setNotice({ type: 'error', text: err.message || 'That slot was just taken. Please pick another.' });
        setChosenSlot(null);
        availability.reload();
      } else {
        setModalError(friendlyError(err));
      }
    } finally {
      setBooking(false);
    }
  }

  return (
    <>
      {/* Licence status selector */}
      <div className="mt-4 space-y-3 rounded-xl border border-border bg-surface p-4 shadow-sm">
        <p className="text-sm font-semibold text-ink">Driving licence status</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setHasLicence(false);
              setBookingMode('course');
              setChosenSlot(null);
            }}
            className={`rounded-lg border p-3 text-left text-sm transition ${
              !hasLicence ? 'border-primary bg-primary/10 text-ink' : 'border-border bg-surface text-ink hover:bg-background'
            }`}
          >
            <p className="font-semibold">I do not have a driving licence</p>
            <p className="mt-0.5 text-xs text-muted">Standard learner course booking</p>
          </button>
          <button
            type="button"
            onClick={() => {
              setHasLicence(true);
              if (!hasActiveEnrollment) setBookingMode('refresher');
              setChosenSlot(null);
            }}
            className={`rounded-lg border p-3 text-left text-sm transition ${
              hasLicence ? 'border-primary bg-primary/10 text-ink' : 'border-border bg-surface text-ink hover:bg-background'
            }`}
          >
            <p className="font-semibold">I already have a driving licence</p>
            <p className="mt-0.5 text-xs text-muted">Book refresher or practice lessons directly</p>
          </button>
        </div>

        {hasLicence && (
          <div className="space-y-3 border-t border-border pt-3">
            {hasActiveEnrollment && (
              <div className="flex flex-wrap gap-2">
                <Chip active={bookingMode === 'refresher'} onClick={() => setBookingMode('refresher')}>
                  Refresher / practice lesson
                </Chip>
                <Chip active={bookingMode === 'course'} onClick={() => setBookingMode('course')}>
                  Use enrolled course lessons
                </Chip>
              </div>
            )}

            {isStandalone && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Chip active={practiceKind === 'refresher'} onClick={() => setPracticeKind('refresher')}>
                    Refresher lesson
                  </Chip>
                  <Chip active={practiceKind === 'practice'} onClick={() => setPracticeKind('practice')}>
                    Practice lesson
                  </Chip>
                  <span className="mx-1 self-center text-muted">|</span>
                  <Chip active={vehicleChoice === 'car'} onClick={() => setVehicleChoice('car')}>
                    Car (dual-control)
                  </Chip>
                  <Chip active={vehicleChoice === 'scooter'} onClick={() => setVehicleChoice('scooter')}>
                    Scooter
                  </Chip>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Licence number">
                    <input
                      className={inputClass}
                      required
                      placeholder="MH12 2020..."
                      value={licenceNumber}
                      onChange={(e) => setLicenceNumber(e.target.value)}
                    />
                  </Field>
                  <Field label="Licence class">
                    <select className={inputClass} value={licenceType} onChange={(e) => setLicenceType(e.target.value)}>
                      <option value="LMV">LMV (Car)</option>
                      <option value="MCWG">MCWG (Two-wheeler)</option>
                      <option value="LMV + MCWG">Car &amp; Two-wheeler</option>
                    </select>
                  </Field>
                  <Field label="Expiry date">
                    <input
                      type="date"
                      required
                      className={inputClass}
                      value={licenceExpiry}
                      onChange={(e) => setLicenceExpiry(e.target.value)}
                    />
                  </Field>
                </div>
                {!refresherEligibility.ok && (
                  <div className="rounded-lg border border-warning bg-warning/10 p-3 text-sm text-warning">
                    <p>{REFRESHER_ELIGIBILITY_MESSAGE}</p>
                    {refresherEligibility.reason === 'expired_licence' && (
                      <p className="mt-1 text-xs font-medium">Your driving licence expiry date has passed.</p>
                    )}
                    <Link
                      to="/learner/courses"
                      className="mt-2 inline-block font-semibold underline"
                    >
                      Explore regular driving courses
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {!canFetchSlots ? (
        <div className="mt-6 rounded-xl bg-surface p-6 text-center shadow">
          <p className="text-ink">
            {isStandalone && !refresherEligibility.ok
              ? REFRESHER_ELIGIBILITY_MESSAGE
              : enrollment?.status === 'pending_payment'
                ? 'Your enrolment payment is pending admin confirmation. Once confirmed, you can book lessons here.'
                : 'You need an active course enrolment before booking new-learner lessons.'}
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <Link
              to="/learner/courses"
              className="inline-block rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark"
            >
              Browse regular courses
            </Link>
            {enrollment?.status === 'pending_payment' && (
              <Link
                to="/learner/payments"
                className="inline-block rounded-lg border border-border px-5 py-2 font-medium text-ink"
              >
                View payment status
              </Link>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface p-4 text-sm shadow-sm">
            <div>
              <span className="font-semibold text-ink">
                {isStandalone
                  ? `${practiceKind === 'practice' ? 'Practice' : 'Refresher'} lesson (${vehicleChoice})`
                  : (summary?.courseName || enrollment.course?.name)}
              </span>
              <span className="ml-2 text-muted">60 min (1 hour) per lesson</span>
            </div>
            <span className="text-muted">
              {isStandalone
                ? 'Existing licence holder — no LL stage required'
                : `${summary?.remaining ?? 0} of ${summary?.total ?? 0} lessons remaining`}
            </span>
          </div>

          {notice && (
            <div
              role="status"
              className={
                'mt-4 flex items-center justify-between rounded-xl p-3 text-sm font-medium ' +
                (notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger')
              }
            >
              <span>{notice.text}</span>
              <button type="button" onClick={() => setNotice(null)} className="ml-4 text-lg leading-none">
                ×
              </button>
            </div>
          )}

          {/* Next 7 days */}
          <div className="mt-6 flex gap-2 overflow-x-auto pb-2">
            {days.map((day) => (
              <button
                key={day.value}
                type="button"
                onClick={() => setDate(day.value)}
                className={
                  'min-w-16 rounded-xl border px-3 py-2 text-center transition ' +
                  (date === day.value
                    ? 'border-primary bg-primary text-white'
                    : 'border-border bg-surface text-ink hover:bg-background')
                }
              >
                <div className="text-xs">{day.weekday}</div>
                <div className="text-lg font-bold">{day.dayNumber}</div>
                <div className="text-xs">{day.monthName}</div>
              </button>
            ))}
          </div>

          {/* Filters */}
          <div className="mt-4 space-y-3 rounded-xl bg-surface p-4 shadow-sm">
            <div className="flex flex-wrap gap-2">
              {GENDER_OPTIONS.map((option) => (
                <Chip
                  key={option.value}
                  active={gender === option.value}
                  onClick={() => {
                    setGender(option.value);
                    setInstructorId('');
                    setChosenSlot(null);
                  }}
                >
                  {option.label}
                </Chip>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {SHIFT_OPTIONS.map((option) => (
                <Chip
                  key={option.value}
                  active={shiftFilter === option.value}
                  onClick={() => {
                    setShiftFilter(option.value);
                    setChosenSlot(null);
                  }}
                >
                  {option.label}
                </Chip>
              ))}
            </div>
            <div className="max-w-xs">
              <Field label="Instructor (optional)">
                <select
                  aria-label="Filter by instructor"
                  className={inputClass}
                  value={instructorId}
                  onChange={(e) => {
                    setInstructorId(e.target.value);
                    setChosenSlot(null);
                  }}
                >
                  <option value="">Any available instructor</option>
                  {(instructorsList.data || []).map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.fullName} ({inst.shift === 'both' ? 'Morning & Evening' : inst.shift})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {isCar && (
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={pickup}
                    onChange={(event) => setPickup(event.target.checked)}
                  />
                  Home pick-up
                </label>
                {pickup && (
                  <Field label="Pick-up address">
                    <input
                      className={inputClass}
                      placeholder="Enter your pick-up address"
                      value={pickupAddress}
                      onChange={(e) => setPickupAddress(e.target.value)}
                    />
                  </Field>
                )}
              </div>
            )}
          </div>

          {/* Slots */}
          <div className="mt-6">
            <PageState loading={availability.loading} error={availability.error} onRetry={availability.reload}>
              <SlotPicker
                slots={visibleSlots}
                onSelectFree={(slot) => {
                  setModalError('');
                  setChosenSlot(slot);
                }}
                onJoinWaitlist={handleJoinWaitlist}
                waitlistedStarts={waitlistedStarts}
              />
            </PageState>
          </div>
        </>
      )}

      {/* Confirm modal */}
      {chosenSlot && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div role="dialog" aria-modal="true" aria-label="Confirm lesson booking" className="w-full max-w-md rounded-xl bg-surface p-6 shadow-lg">
            <h2 className="text-lg font-bold text-ink">Confirm your 1-hour lesson</h2>
            <div className="mt-3 space-y-1 text-sm text-ink">
              <p>Date: {date}</p>
              <p>
                Time: {showTime(chosenSlot.start)} - {showTime(chosenSlot.end)} (60 minutes)
              </p>
              <p>
                Type: {isStandalone ? `${practiceKind === 'practice' ? 'Practice' : 'Refresher'} (${vehicleChoice})` : enrollment?.course?.name}
              </p>
              <p>Instructor: {chosenSlot.instructorName}</p>
              <p>Shift: {chosenSlot.shift === 'evening' ? 'Evening shift' : 'Morning shift'}</p>
              {isCar && pickup && <p>Home pick-up: {pickupAddress.trim() || 'Address required'}</p>}
            </div>

            {isStandalone && (
              <div className="mt-4 space-y-2 border-t border-border pt-3">
                <p className="text-sm font-medium text-ink">Payment method (pay per lesson)</p>
                <div className="flex gap-2">
                  {['upi', 'card', 'cash'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold uppercase ${
                        paymentMethod === m ? 'border-primary bg-primary text-white' : 'border-border bg-surface text-ink'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {paymentMethod === 'cash' && (
                  <p className="text-xs text-warning">
                    Cash payment stays Pending until confirmed as received by an admin.
                  </p>
                )}
              </div>
            )}

            <p className="mt-4 rounded-lg bg-warning/10 p-3 text-sm text-warning">
              Cancelling within 3 hours of the lesson still counts it as used.
            </p>
            {modalError && <p className="mt-3 text-sm text-danger">{modalError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={booking}
                onClick={() => setChosenSlot(null)}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-background disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={booking}
                onClick={handleConfirm}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-50"
              >
                {booking ? 'Booking...' : 'Confirm booking'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
