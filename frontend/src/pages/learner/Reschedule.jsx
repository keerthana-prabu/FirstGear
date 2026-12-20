import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import SlotPicker from '../../components/shared/SlotPicker';
import useLoad from '../../hooks/useLoad';
import { fetchNeedsReschedule, fetchAvailability, rescheduleLesson } from '../../services/lessonService';
import { getNextDays } from '../../lib/lessonHelpers';
import { showTime } from '../../lib/timeFormat';
import { BormConflictError, friendlyError } from '../../borm/errors';

export default function Reschedule() {
  const [searchParams] = useSearchParams();
  const lessonId = searchParams.get('lesson') || '';
  const { data: lesson, loading, error, reload } = useLoad(() => fetchNeedsReschedule(lessonId), [lessonId]);

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-ink">Reschedule lesson</h1>
      <PageState loading={loading} error={error} onRetry={reload}>
        {lesson ? (
          <RescheduleBody lesson={lesson} onDone={reload} />
        ) : (
          <div className="rounded-xl bg-surface p-6 text-center shadow">
            <p className="text-ink">You have no lessons that need rescheduling right now.</p>
            <Link to="/learner/my-lessons" className="mt-4 inline-block text-primary underline">
              Back to My lessons
            </Link>
          </div>
        )}
      </PageState>
    </div>
  );
}

function RescheduleBody({ lesson }) {
  const days = getNextDays(7);
  const [date, setDate] = useState(days[0].value);
  const [keepInstructor, setKeepInstructor] = useState(lesson.status === 'booked');
  const [shiftFilter, setShiftFilter] = useState('all');
  const [chosenSlot, setChosenSlot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  const availability = useLoad(
    () =>
      fetchAvailability({
        enrollmentId: lesson.enrollmentId || '',
        lessonType: lesson.enrollmentId ? '' : (lesson.lessonType === 'practice' ? 'practice' : 'refresher'),
        vehicleType: lesson.enrollmentId ? '' : (lesson.vehicleType || 'car'),
        shift: shiftFilter,
        date,
        instructorId: keepInstructor ? lesson.instructorId : '',
        excludeLessonId: lesson.id,
      }),
    [lesson.enrollmentId, lesson.lessonType, lesson.vehicleType, lesson.instructorId, lesson.id, shiftFilter, date, keepInstructor],
  );

  async function confirm() {
    if (!chosenSlot) return;
    setBusy(true);
    setError('');
    try {
      await rescheduleLesson({
        lessonId: lesson.id,
        date,
        startTime: chosenSlot.start,
        instructorId: chosenSlot.instructorId,
        vehicleId: chosenSlot.vehicleId,
      });
      setDone({
        date,
        start: showTime(chosenSlot.start),
        end: showTime(chosenSlot.end),
        instructorName: chosenSlot.instructorName,
      });
    } catch (err) {
      if (err instanceof BormConflictError) {
        setError('That slot was just taken. Please pick another.');
        setChosenSlot(null);
        availability.reload();
      } else {
        setError(friendlyError(err));
      }
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-success/30 bg-success/10 p-6 text-center">
        <h2 className="text-lg font-bold text-success">Lesson rescheduled</h2>
        <p className="mt-2 text-ink">
          {done.date} · {done.start} - {done.end} with {done.instructorName}
        </p>
        <p className="mt-2 text-sm text-muted">The cancelled lesson was not counted against your balance.</p>
        <Link to="/learner/my-lessons" className="mt-4 inline-block rounded-lg bg-primary px-5 py-2 text-white">
          View My lessons
        </Link>
      </div>
    );
  }

  const slots = availability.data?.slots || [];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-surface p-4">
        <span className={`inline-block rounded-lg px-2 py-1 text-xs font-medium ${lesson.status === 'booked' ? 'bg-primary/10 text-primary' : 'bg-warning/10 text-warning'}`}>
          {lesson.status === 'booked' ? 'Reschedule booked lesson' : 'Needs reschedule'}
        </span>
        <p className="mt-2 font-semibold text-ink">
          {lesson.lessonNo ? `Lesson ${lesson.lessonNo} · ` : ''}{lesson.date}
        </p>
        <p className="text-sm text-muted">
          {lesson.startTime} - {lesson.endTime} with {lesson.instructorName}
        </p>
        <p className="mt-1 text-xs text-muted">All rescheduled lessons are strictly 1 hour (60 minutes).</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface p-4 text-sm shadow-sm">
        <label className="flex items-center gap-2 text-ink">
          <input
            type="checkbox"
            checked={keepInstructor}
            onChange={(e) => {
              setKeepInstructor(e.target.checked);
              setChosenSlot(null);
            }}
          />
          Keep the same instructor ({lesson.instructorName})
        </label>
        <div className="flex gap-1.5">
          {[
            { value: 'all', label: 'All shifts' },
            { value: 'morning', label: 'Morning' },
            { value: 'evening', label: 'Evening' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setShiftFilter(opt.value);
                setChosenSlot(null);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                shiftFilter === opt.value ? 'border-primary bg-primary text-white' : 'border-border text-ink'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        {days.map((day) => (
          <button
            key={day.value}
            type="button"
            onClick={() => {
              setDate(day.value);
              setChosenSlot(null);
            }}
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

      <PageState loading={availability.loading} error={availability.error} onRetry={availability.reload}>
        <SlotPicker slots={slots} onSelectFree={setChosenSlot} />
      </PageState>

      {error && <p className="text-sm text-danger">{error}</p>}

      {chosenSlot && (
        <div className="rounded-xl border border-primary bg-primary/5 p-4 text-sm">
          <p className="font-semibold text-ink">
            Selected: {date} · {showTime(chosenSlot.start)} - {showTime(chosenSlot.end)} with {chosenSlot.instructorName}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={confirm}
            className="mt-3 w-full rounded-lg bg-primary py-2.5 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
          >
            {busy ? 'Rescheduling...' : 'Confirm new time'}
          </button>
        </div>
      )}
    </div>
  );
}
