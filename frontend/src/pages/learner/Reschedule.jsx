import { useState } from 'react'
import { getNeedsRescheduleLesson } from '../../lib/mockData'

export default function Reschedule() {
  const lesson = getNeedsRescheduleLesson()

  const [mode, setMode] = useState('same')      // 'same' or 'other'
  const [selectedId, setSelectedId] = useState(null)
  const [done, setDone] = useState(false)

  function switchMode(newMode) {
    setMode(newMode)
    setSelectedId(null)
  }

  // Find the option the learner picked, to show it in the success message
  const options =
    mode === 'same' ? lesson.sameInstructorOptions : lesson.otherInstructorOptions
  const chosen = options.find((o) => o.id === selectedId)

  if (done) {
    return (
      <div className="max-w-md mx-auto p-4">
        <div className="bg-surface border border-border rounded-xl p-5 text-center">
          <div className="text-4xl mb-2">✅</div>
          <h2 className="text-lg font-semibold text-success">Lesson rescheduled</h2>
          <p className="text-sm text-muted mt-2">
            {mode === 'same'
              ? `${lesson.instructor} on ${chosen.dateLabel}, ${chosen.timeLabel}`
              : `${chosen.instructor} on ${lesson.dateLabel}, ${lesson.timeLabel}`}
          </p>
          <p className="text-sm text-muted mt-3">
            The cancelled lesson was not counted. You have not lost any lessons.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-md mx-auto p-4 space-y-4">
      <h1 className="text-xl font-semibold text-ink">Reschedule lesson</h1>

      {/* Warning card: what happened */}
      <div className="bg-surface border border-border rounded-xl p-4">
        <span className="inline-block text-xs font-medium px-2 py-1 rounded-lg bg-warning/10 text-warning">
          Cancelled by school
        </span>
        <p className="text-ink font-medium mt-2">
          Lesson {lesson.lessonNo} · {lesson.dateLabel}
        </p>
        <p className="text-sm text-muted">
          {lesson.timeLabel} with {lesson.instructor}
        </p>
        <p className="text-sm text-warning mt-2">{lesson.reason}</p>
        <p className="text-xs text-muted mt-1">
          This lesson will not be counted. Please pick a new time below.
        </p>
      </div>

      {/* Two choice buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => switchMode('same')}
          className={`px-3 py-2 rounded-lg text-sm font-medium border ${
            mode === 'same'
              ? 'bg-primary text-white border-primary'
              : 'bg-surface text-ink border-border'
          }`}
        >
          Same instructor, another day
        </button>
        <button
          onClick={() => switchMode('other')}
          className={`px-3 py-2 rounded-lg text-sm font-medium border ${
            mode === 'other'
              ? 'bg-primary text-white border-primary'
              : 'bg-surface text-ink border-border'
          }`}
        >
          Another instructor, same time
        </button>
      </div>

      {/* Option list */}
      <div className="space-y-2">
        {mode === 'same' &&
          lesson.sameInstructorOptions.map((o) => (
            <button
              key={o.id}
              onClick={() => setSelectedId(o.id)}
              className={`w-full text-left p-3 rounded-xl border ${
                selectedId === o.id
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-surface'
              }`}
            >
              <p className="font-medium text-ink">{o.dateLabel}</p>
              <p className="text-sm text-muted">{o.timeLabel}</p>
            </button>
          ))}

        {mode === 'other' &&
          lesson.otherInstructorOptions.map((o) => (
            <button
              key={o.id}
              onClick={() => setSelectedId(o.id)}
              className={`w-full text-left p-3 rounded-xl border ${
                selectedId === o.id
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-surface'
              }`}
            >
              <p className="font-medium text-ink">{o.instructor}</p>
              <p className="text-sm text-muted">{o.vehicle}</p>
            </button>
          ))}
      </div>

      <button
        disabled={!selectedId}
        onClick={() => setDone(true)}
        className="w-full py-3 rounded-lg bg-primary text-white font-medium disabled:opacity-40"
      >
        Confirm new time
      </button>
    </div>
  )
}