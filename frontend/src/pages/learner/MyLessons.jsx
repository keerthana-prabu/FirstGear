import { useState } from 'react'
import { COURSE, LATE_CANCEL_HOURS, getMyLessons } from '../../lib/mockData'

// Turns a Date into text like "Mon, 21 Dec, 7:00 AM".
function formatWhen(date) {
  return date.toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

// How many hours from now until the lesson starts.
function hoursUntil(date) {
  return (date.getTime() - Date.now()) / (60 * 60 * 1000)
}

// The small coloured label on each lesson card.
const STATUS_STYLES = {
  booked: { label: 'Booked', classes: 'bg-primary/10 text-primary' },
  completed: { label: 'Completed', classes: 'bg-success/10 text-success' },
  cancelled_free: { label: 'Cancelled (free)', classes: 'bg-background text-muted' },
  cancelled_late: { label: 'Cancelled (late)', classes: 'bg-danger/10 text-danger' },
}

const TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
]

function MyLessons() {
  const [lessons, setLessons] = useState(getMyLessons())
  const [usedCount, setUsedCount] = useState(COURSE.used) // lessons counted as used
  const [tab, setTab] = useState('upcoming')
  const [lessonToCancel, setLessonToCancel] = useState(null) // lesson shown in the popup
  const [notice, setNotice] = useState(null)

  // Pick which lessons belong in the current tab
  const visibleLessons = lessons
    .filter((lesson) => {
      if (tab === 'upcoming') return lesson.status === 'booked'
      if (tab === 'completed') return lesson.status === 'completed'
      return lesson.status === 'cancelled_free' || lesson.status === 'cancelled_late'
    })
    .sort((a, b) => a.startsAt - b.startsAt)

  // The learner pressed "Confirm" in the cancel popup
  function confirmCancel() {
    const isLate = hoursUntil(lessonToCancel.startsAt) < LATE_CANCEL_HOURS

    setLessons(
      lessons.map((lesson) =>
        lesson.id === lessonToCancel.id
          ? { ...lesson, status: isLate ? 'cancelled_late' : 'cancelled_free' }
          : lesson
      )
    )

    if (isLate) {
      setUsedCount(usedCount + 1) // a late cancellation still counts
      setNotice({ type: 'warn', text: 'Lesson cancelled late. It still counts as used.' })
    } else {
      setNotice({ type: 'ok', text: 'Lesson cancelled. It is back in your course balance.' })
    }
    setLessonToCancel(null)
  }

  function handleReschedule() {
    setNotice({ type: 'ok', text: 'Reschedule will open the booking page. We connect that later.' })
  }

  const lessonsLeft = COURSE.total - usedCount
  const cancelIsLate = lessonToCancel ? hoursUntil(lessonToCancel.startsAt) < LATE_CANCEL_HOURS : false

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-ink">My lessons</h1>

      {/* Course balance with a progress bar */}
      <div className="mt-4 rounded-xl bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-ink">{COURSE.name} course</span>
          <span className="text-muted">
            {lessonsLeft} of {COURSE.total} lessons left
          </span>
        </div>
        <div className="mt-2 h-2 rounded-full bg-background">
          <div
            className="h-2 rounded-full bg-primary"
            style={{ width: `${(usedCount / COURSE.total) * 100}%` }}
          />
        </div>
      </div>

      {/* Message banner */}
      {notice && (
        <div
          className={
            'mt-4 flex items-center justify-between rounded-xl p-3 text-sm font-medium ' +
            (notice.type === 'ok' ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning')
          }
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="ml-4 text-lg leading-none">
            ×
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="mt-6 flex gap-2">
        {TABS.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={
              'rounded-full border px-4 py-1.5 text-sm font-medium transition ' +
              (tab === item.key
                ? 'border-primary bg-primary text-white'
                : 'border-border bg-surface text-ink hover:bg-background')
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* The lesson cards */}
      <div className="mt-4 space-y-3">
        {visibleLessons.length === 0 && (
          <div className="rounded-xl bg-surface p-8 text-center text-muted">
            No lessons here yet.
          </div>
        )}

        {visibleLessons.map((lesson) => {
          const status = STATUS_STYLES[lesson.status]
          return (
            <div key={lesson.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-ink">{formatWhen(lesson.startsAt)}</div>
                  <div className="mt-1 text-sm text-muted">
                    {lesson.type} lesson, {lesson.minutes} min, with {lesson.instructorName}
                  </div>
                </div>
                <span className={'rounded-full px-3 py-1 text-xs font-semibold ' + status.classes}>
                  {status.label}
                </span>
              </div>

              {lesson.status === 'booked' && (
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={handleReschedule}
                    className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-ink hover:bg-background"
                  >
                    Reschedule
                  </button>
                  <button
                    onClick={() => setLessonToCancel(lesson)}
                    className="rounded-lg border border-danger px-3 py-1.5 text-sm font-medium text-danger hover:bg-danger/10"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Cancel popup: says clearly whether it is free or late */}
      {lessonToCancel && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-xl bg-surface p-6 shadow-lg">
            <h2 className="text-lg font-bold text-ink">Cancel this lesson?</h2>
            <p className="mt-2 text-sm text-muted">{formatWhen(lessonToCancel.startsAt)}</p>
            <p
              className={
                'mt-4 rounded-lg p-3 text-sm ' +
                (cancelIsLate ? 'bg-danger/10 text-danger' : 'bg-success/10 text-success')
              }
            >
              {cancelIsLate
                ? `This is within ${LATE_CANCEL_HOURS} hours of the lesson, so it will still count as used.`
                : 'This is more than 3 hours ahead, so it is free and goes back into your course.'}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setLessonToCancel(null)}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-background"
              >
                Keep lesson
              </button>
              <button
                onClick={confirmCancel}
                className="rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                Cancel lesson
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default MyLessons