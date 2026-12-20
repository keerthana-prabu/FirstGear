import { useState } from 'react';
import { Link } from 'react-router-dom';
import SlotPicker from '../../components/shared/SlotPicker';
import PageState from '../../components/shared/PageState';
import Field from '../../components/shared/Field';
import useLoad from '../../hooks/useLoad';
import { fetchMyEnrollment } from '../../services/enrollmentService';
import {
  fetchAvailability,
  fetchMyLessonSummary,
  bookLesson,
  fetchMyWaitlist,
  joinWaitlist,
} from '../../services/lessonService';
import { getNextDays, toMinutes } from '../../lib/lessonHelpers';
import { showTime } from '../../lib/timeFormat';
import { inputClass } from '../../lib/bFormat';
import { BormConflictError, friendlyError } from '../../borm/errors';

const GENDER_OPTIONS = [
  { value: 'any', label: 'Any instructor' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
];

const TIME_OPTIONS = [
  { value: 'all', label: 'Any time' },
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
];

function matchesTimeOfDay(slot, timeOfDay) {
  if (timeOfDay === 'all') return true;
  const start = toMinutes(slot.start);
  if (timeOfDay === 'morning') return start < 720; // before 12:00 PM
  if (timeOfDay === 'afternoon') return start >= 720 && start < 1020; // 12:00 PM to 5:00 PM
  return start >= 1020; // 5:00 PM onward
}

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
  const { data, loading, error, reload } = useLoad(async () => {
    const [enrollment, summary] = await Promise.all([fetchMyEnrollment(), fetchMyLessonSummary()]);
    return { enrollment, summary };
  });

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-ink">Book a lesson</h1>
      <p className="mt-1 text-muted">Pick a day and a time that suits you.</p>

      <PageState loading={loading} error={error} onRetry={reload}>
        {data && (
          <BookBody
            enrollment={data.enrollment}
            summary={data.summary}
            onSummaryChanged={reload}
          />
        )}
      </PageState>
    </div>
  );
}

function BookBody({ enrollment, summary, onSummaryChanged }) {
  const days = getNextDays(7);
  const [date, setDate] = useState(days[0].value);
  const [gender, setGender] = useState('any');
  const [timeOfDay, setTimeOfDay] = useState('all');
  const [pickup, setPickup] = useState(false);
  const [pickupAddress, setPickupAddress] = useState('');
  const [chosenSlot, setChosenSlot] = useState(null);
  const [booking, setBooking] = useState(false);
  const [modalError, setModalError] = useState('');
  const [notice, setNotice] = useState(null);

  const isActive = enrollment?.status === 'active';
  const availability = useLoad(
    () => (isActive ? fetchAvailability({ enrollmentId: enrollment.id, date, gender }) : null),
    [enrollment?.id, isActive, date, gender],
  );
  const waitlist = useLoad(() => (isActive ? fetchMyWaitlist() : []), [isActive]);

  if (!enrollment || !isActive) {
    return (
      <div className="mt-6 rounded-xl bg-surface p-6 text-center shadow">
        <p className="text-ink">You need an active course enrolment before booking lessons.</p>
        <Link
          to="/learner/courses"
          className="mt-4 inline-block rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark"
        >
          Browse courses
        </Link>
      </div>
    );
  }

  const isCar = enrollment.course?.vehicle_type === 'car';
  const vehicleType = enrollment.course?.vehicle_type || '';
  const allSlots = availability.data?.slots || [];
  const visibleSlots = allSlots.filter((slot) => matchesTimeOfDay(slot, timeOfDay));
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
        text: `Added to waitlist for ${date}, ${showTime(slot.start)}. We will notify you if it opens.`,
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
      await bookLesson({
        enrollmentId: enrollment.id,
        date,
        startTime: chosenSlot.start,
        instructorId: chosenSlot.instructorId,
        vehicleId: chosenSlot.vehicleId,
        pickup: isCar && pickup,
        pickupAddress,
      });
      setNotice({
        type: 'success',
        text: `Booked: ${date}, ${showTime(chosenSlot.start)} - ${showTime(chosenSlot.end)} with ${chosenSlot.instructorName}.`,
      });
      setChosenSlot(null);
      availability.reload();
      onSummaryChanged();
    } catch (err) {
      if (err instanceof BormConflictError) {
        setNotice({ type: 'error', text: 'That slot was just taken. Please pick another.' });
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
      {/* Course summary */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface p-4 text-sm shadow-sm">
        <div>
          <span className="font-semibold text-ink">{summary?.courseName || enrollment.course?.name}</span>
          {enrollment.course?.lesson_minutes && (
            <span className="ml-2 text-muted">{enrollment.course.lesson_minutes} min per lesson</span>
          )}
        </div>
        <span className="text-muted">
          {summary?.remaining ?? 0} of {summary?.total ?? 0} lessons remaining
        </span>
      </div>

      {/* Notice banner */}
      {notice && (
        <div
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
            <Chip key={option.value} active={gender === option.value} onClick={() => setGender(option.value)}>
              {option.label}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {TIME_OPTIONS.map((option) => (
            <Chip key={option.value} active={timeOfDay === option.value} onClick={() => setTimeOfDay(option.value)}>
              {option.label}
            </Chip>
          ))}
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

      {/* Confirm modal */}
      {chosenSlot && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-xl bg-surface p-6 shadow-lg">
            <h2 className="text-lg font-bold text-ink">Confirm your lesson</h2>
            <div className="mt-3 space-y-1 text-sm text-ink">
              <p>Date: {date}</p>
              <p>
                Time: {showTime(chosenSlot.start)} - {showTime(chosenSlot.end)}
              </p>
              <p>Course: {enrollment.course?.name}</p>
              <p>Instructor: {chosenSlot.instructorName}</p>
              {isCar && pickup && <p>Home pick-up: {pickupAddress.trim() || 'Address required'}</p>}
            </div>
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
