import { useState } from 'react'

const TYPES = [
  { id: 'car', label: 'Car (45 min)', mins: 45 },
  { id: 'scooter', label: 'Scooter (30 min)', mins: 30 },
]

// Possible start times in minutes from midnight (360 = 6:00 AM)
const START_TIMES = [360, 480, 540, 600, 660, 840, 900, 1080, 1140, 1170]

const DAY_END = 20 * 60 // 8 PM = 1200

function fmt(min) {
  const h24 = Math.floor(min / 60)
  const m = String(min % 60).padStart(2, '0')
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${m} ${h24 >= 12 ? 'PM' : 'AM'}`
}

function nextDays(count) {
  const days = []
  for (let i = 0; i < count; i++) {
    const d = new Date()
    d.setDate(d.getDate() + i)
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    days.push({
      iso,
      isToday: i === 0,
      label: d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
    })
  }
  return days
}

export default function TrialLessonModal({ enquiry, onClose, onBooked }) {
  const days = nextDays(5)
  const [typeId, setTypeId] = useState('car')
  const [dateIso, setDateIso] = useState(days[0].iso)
  const [start, setStart] = useState(null)

  const type = TYPES.find((t) => t.id === typeId)
  const day = days.find((d) => d.iso === dateIso)

  // Rule: lesson must END by 8 PM, so late starts disappear for longer lessons
  const slots = START_TIMES.filter((s) => s + type.mins <= DAY_END)

  function changeType(id) {
    setTypeId(id)
    setStart(null)
  }

  function confirm() {
    onBooked({
      isTrial: true,
      enquiryId: enquiry.id,
      learner: enquiry.name,
      type: typeId,
      date: dateIso,
      dateLabel: day.label,
      isToday: day.isToday,
      start,
      end: start + type.mins,
    })
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface rounded-xl p-5 max-w-md w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-semibold text-ink">Book trial lesson</h2>
            <p className="text-sm text-muted">
              {enquiry.name} · {enquiry.phone}
            </p>
            <p className="text-xs text-muted">Interested in: {enquiry.interest}</p>
          </div>
          <button onClick={onClose} className="text-muted text-xl leading-none">
            ×
          </button>
        </div>

        <p className="text-xs bg-accent/10 text-warning rounded-lg p-2 mt-3">
          Trial lesson: no enrolment or verified profile needed. It is marked as a trial.
        </p>

        {/* Lesson type */}
        <p className="text-sm font-medium text-ink mt-4 mb-2">Lesson type</p>
        <div className="grid grid-cols-2 gap-2">
          {TYPES.map((t) => (
            <button
              key={t.id}
              onClick={() => changeType(t.id)}
              className={`px-3 py-2 rounded-lg text-sm font-medium border ${
                typeId === t.id
                  ? 'bg-primary text-white border-primary'
                  : 'bg-surface text-ink border-border'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Date */}
        <p className="text-sm font-medium text-ink mt-4 mb-2">Date</p>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {days.map((d) => (
            <button
              key={d.iso}
              onClick={() => {
                setDateIso(d.iso)
                setStart(null)
              }}
              className={`px-3 py-2 rounded-lg text-sm whitespace-nowrap border ${
                dateIso === d.iso
                  ? 'bg-primary text-white border-primary'
                  : 'bg-surface text-ink border-border'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        {/* Time */}
        <p className="text-sm font-medium text-ink mt-4 mb-2">Time</p>
        <div className="grid grid-cols-3 gap-2">
          {slots.map((s) => (
            <button
              key={s}
              onClick={() => setStart(s)}
              className={`py-2 rounded-lg text-sm border ${
                start === s
                  ? 'bg-primary text-white border-primary'
                  : 'bg-surface text-ink border-border'
              }`}
            >
              {fmt(s)}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted mt-2">
          Lessons must finish by 8:00 PM, so late times are hidden when they would run over.
        </p>

        <div className="flex gap-2 mt-5">
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-lg border border-border text-ink"
          >
            Cancel
          </button>
          <button
            disabled={start === null}
            onClick={confirm}
            className="flex-1 py-2 rounded-lg bg-primary text-white font-medium disabled:opacity-40"
          >
            Book trial
          </button>
        </div>
      </div>
    </div>
  )
}