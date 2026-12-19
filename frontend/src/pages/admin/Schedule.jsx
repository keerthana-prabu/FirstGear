import { useState } from 'react'
import { getAdminSchedule, getEnquiryForTrial } from '../../lib/mockData'
import TrialLessonModal from '../../components/shared/TrialLessonModal'

// 600 -> "10:00 AM"
function fmt(min) {
  const h24 = Math.floor(min / 60)
  const m = String(min % 60).padStart(2, '0')
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${m} ${h24 >= 12 ? 'PM' : 'AM'}`
}

const STATUS_STYLE = {
  booked: 'bg-primary/10 text-primary',
  completed: 'bg-success/10 text-success',
  needs_reschedule: 'bg-warning/10 text-warning',
}
const STATUS_LABEL = {
  booked: 'Booked',
  completed: 'Completed',
  needs_reschedule: 'Needs reschedule',
}

export default function Schedule() {
  const [instructors, setInstructors] = useState(getAdminSchedule())
  const [confirmId, setConfirmId] = useState(null) // instructor we are about to mark absent
  const [message, setMessage] = useState('')
  const [showTrial, setShowTrial] = useState(false)

  const confirmInstructor = instructors.find((i) => i.id === confirmId)

  // Mark an instructor absent: their booked lessons become needs_reschedule
  function markAbsent(id) {
    setInstructors(
      instructors.map((i) =>
        i.id === id
          ? {
              ...i,
              absent: true,
              lessons: i.lessons.map((l) =>
                l.status === 'booked' ? { ...l, status: 'needs_reschedule' } : l
              ),
            }
          : i
      )
    )
    const count = confirmInstructor.lessons.filter((l) => l.status === 'booked').length
    setMessage(
      `${confirmInstructor.name} marked absent. ${count} lesson(s) need rescheduling. Learners will be notified and none of these lessons are counted.`
    )
    setConfirmId(null)
  }

  // Which instructors are free to take this lesson? (not absent, not the same person, no time overlap)
  function freeInstructorsFor(lesson, fromId) {
    return instructors.filter((i) => {
      if (i.id === fromId || i.absent) return false
      const overlap = i.lessons.some(
        (l) =>
          l.status !== 'completed' &&
          lesson.start < l.end &&
          lesson.end > l.start
      )
      return !overlap
    })
  }

  // Manual override: move a lesson to another instructor
  function moveLesson(lesson, fromId, toId) {
    if (!toId) return
    setInstructors(
      instructors.map((i) => {
        if (i.id === fromId) {
          return { ...i, lessons: i.lessons.filter((l) => l.id !== lesson.id) }
        }
        if (i.id === toId) {
          const moved = { ...lesson, status: 'booked' }
          return {
            ...i,
            lessons: [...i.lessons, moved].sort((a, b) => a.start - b.start),
          }
        }
        return i
      })
    )
    setMessage(`Lesson for ${lesson.learner} moved.`)
  }

  // Admin booked a trial lesson: auto-assign the first free instructor
  function addTrial(trial) {
    if (!trial.isToday) {
      setMessage(`Trial lesson booked for ${trial.learner} on ${trial.dateLabel}.`)
      return
    }
    const free = instructors.find(
      (i) =>
        !i.absent &&
        !i.lessons.some(
          (l) => l.status !== 'completed' && trial.start < l.end && trial.end > l.start
        )
    )
    if (!free) {
      setMessage('No instructor is free at that time. Pick another slot.')
      return
    }
    const newLesson = {
      id: 't' + Date.now(),
      learner: `${trial.learner} (trial)`,
      start: trial.start,
      end: trial.end,
      vehicle: trial.type === 'car' ? 'Swift (MH12 AB 1234)' : 'Activa (MH12 XY 4321)',
      status: 'booked',
      isTrial: true,
    }
    setInstructors(
      instructors.map((i) =>
        i.id === free.id
          ? { ...i, lessons: [...i.lessons, newLesson].sort((a, b) => a.start - b.start) }
          : i
      )
    )
    setMessage(`Trial lesson booked for ${trial.learner} with ${free.name}.`)
  }

  return (
    <div className="max-w-2xl mx-auto p-4 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-ink">Today's schedule</h1>
          <p className="text-sm text-muted">Each instructor with their lessons for the day</p>
        </div>
        <button
          onClick={() => setShowTrial(true)}
          className="px-3 py-2 rounded-lg bg-primary text-white text-sm font-medium whitespace-nowrap"
        >
          Book trial
        </button>
      </div>

      {message && (
        <div className="bg-success/10 text-success text-sm rounded-lg p-3">
          {message}
        </div>
      )}

      {instructors.map((inst) => (
        <div key={inst.id} className="bg-surface border border-border rounded-xl p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold text-ink">{inst.name}</p>
              {inst.absent && (
                <span className="text-xs font-medium px-2 py-1 rounded-lg bg-danger/10 text-danger">
                  Absent today
                </span>
              )}
            </div>
            {!inst.absent && (
              <button
                onClick={() => setConfirmId(inst.id)}
                className="px-3 py-2 rounded-lg text-sm font-medium border border-danger text-danger"
              >
                Mark absent today
              </button>
            )}
          </div>

          <div className="mt-3 space-y-2">
            {inst.lessons.length === 0 && (
              <p className="text-sm text-muted">No lessons today</p>
            )}
            {inst.lessons.map((l) => {
              const options = l.status === 'booked' ? freeInstructorsFor(l, inst.id) : []
              return (
                <div key={l.id} className="border border-border rounded-lg p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-ink">
                        {fmt(l.start)} - {fmt(l.end)} · {l.learner}
                      </p>
                      <p className="text-xs text-muted">{l.vehicle}</p>
                    </div>
                    <span
                      className={`text-xs font-medium px-2 py-1 rounded-lg whitespace-nowrap ${STATUS_STYLE[l.status]}`}
                    >
                      {STATUS_LABEL[l.status]}
                    </span>
                  </div>

                  {l.status === 'booked' && (
                    <div className="mt-2">
                      {options.length > 0 ? (
                        <select
                          defaultValue=""
                          onChange={(e) => moveLesson(l, inst.id, e.target.value)}
                          className="w-full text-sm border border-border rounded-lg p-2 bg-surface"
                        >
                          <option value="">Move to another instructor...</option>
                          {options.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name} (free)
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="text-xs text-muted">No other instructor is free at this time</p>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}

      {/* Confirm popup */}
      {confirmInstructor && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-surface rounded-xl p-5 max-w-sm w-full">
            <h2 className="font-semibold text-ink">
              Mark {confirmInstructor.name} absent today?
            </h2>
            <p className="text-sm text-muted mt-2">
              All their booked lessons today will become "Needs reschedule". These
              lessons will not be counted against the learners.
            </p>
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => setConfirmId(null)}
                className="flex-1 py-2 rounded-lg border border-border text-ink"
              >
                Cancel
              </button>
              <button
                onClick={() => markAbsent(confirmInstructor.id)}
                className="flex-1 py-2 rounded-lg bg-danger text-white font-medium"
              >
                Yes, mark absent
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Trial lesson popup */}
      {showTrial && (
        <TrialLessonModal
          enquiry={getEnquiryForTrial()}
          onClose={() => setShowTrial(false)}
          onBooked={addTrial}
        />
      )}
    </div>
  )
}