import { useEffect, useState } from 'react'
import SlotPicker from '../../components/shared/SlotPicker'
import { LESSON_TYPES, getNextDays, getSlots, formatTime } from '../../lib/mockData'

// Options for the filter buttons
const GENDER_OPTIONS = [
  { value: 'any', label: 'Any instructor' },
  { value: 'woman', label: 'Woman' },
  { value: 'man', label: 'Man' },
]
const TIME_OPTIONS = [
  { value: 'all', label: 'Any time' },
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
]

// Checks if a slot falls in the chosen part of the day
function matchesTimeOfDay(slot, timeOfDay) {
  if (timeOfDay === 'all') return true
  if (timeOfDay === 'morning') return slot.start < 720 // before 12:00 PM
  if (timeOfDay === 'afternoon') return slot.start >= 720 && slot.start < 1020 // 12 to 5 PM
  return slot.start >= 1020 // 5 PM onward
}

// A small round filter button. Blue when selected.
function Chip({ active, onClick, children }) {
  return (
    <button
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
  )
}

function Book() {
  const days = getNextDays(7)

  // Everything the learner can choose is kept in "state"
  const [date, setDate] = useState(days[0].value)
  const [lessonType, setLessonType] = useState('car')
  const [gender, setGender] = useState('any')
  const [timeOfDay, setTimeOfDay] = useState('all')
  const [pickup, setPickup] = useState(false)

  const [slots, setSlots] = useState([])
  const [loading, setLoading] = useState(true)
  const [chosenSlot, setChosenSlot] = useState(null) // the slot in the confirm popup
  const [notice, setNotice] = useState(null) // the message banner

  // Every time date, lesson type or gender changes, load the slots again.
  // The short delay pretends we are waiting for the server.
  useEffect(() => {
    setLoading(true)
    const timer = setTimeout(() => {
      setSlots(getSlots(date, lessonType, gender))
      setLoading(false)
    }, 400)
    return () => clearTimeout(timer)
  }, [date, lessonType, gender])

  // The time-of-day filter is cheap, so we apply it directly
  const visibleSlots = slots.filter((slot) => matchesTimeOfDay(slot, timeOfDay))

  function handleConfirm() {
    setNotice({
      type: 'success',
      text: `Booked: ${LESSON_TYPES[lessonType].label} lesson on ${date}, ${chosenSlot.label}.`,
    })
    setChosenSlot(null)
  }

  function handleJoinWaitlist(slot) {
    setNotice({ type: 'info', text: `You are on the waitlist for ${slot.label}.` })
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-ink">Book a lesson</h1>
      <p className="mt-1 text-muted">Pick a day and a time that suits you.</p>

      {/* Message banner */}
      {notice && (
        <div
          className={
            'mt-4 flex items-center justify-between rounded-xl p-3 text-sm font-medium ' +
            (notice.type === 'success' ? 'bg-success/10 text-success' : 'bg-accent/20 text-ink')
          }
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="ml-4 text-lg leading-none">
            ×
          </button>
        </div>
      )}

      {/* Strip of the next 7 days */}
      <div className="mt-6 flex gap-2 overflow-x-auto pb-2">
        {days.map((day) => (
          <button
            key={day.value}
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

      {/* Lesson type */}
      <div className="mt-4 flex flex-wrap gap-2">
        {Object.entries(LESSON_TYPES).map(([key, type]) => (
          <Chip
            key={key}
            active={lessonType === key}
            onClick={() => {
              setLessonType(key)
              if (key !== 'car') setPickup(false) // home pick-up is for car lessons
            }}
          >
            {type.label} ({type.minutes} min)
          </Chip>
        ))}
      </div>

      {/* Filters */}
      <div className="mt-4 rounded-xl bg-surface p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {GENDER_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              active={gender === option.value}
              onClick={() => setGender(option.value)}
            >
              {option.label}
            </Chip>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {TIME_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              active={timeOfDay === option.value}
              onClick={() => setTimeOfDay(option.value)}
            >
              {option.label}
            </Chip>
          ))}
        </div>
        {lessonType === 'car' && (
          <label className="mt-3 flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={pickup}
              onChange={(event) => setPickup(event.target.checked)}
            />
            Home pick-up
          </label>
        )}
      </div>

      {/* The slots */}
      <div className="mt-6">
        {loading ? (
          <div className="rounded-xl bg-surface p-8 text-center text-muted">Loading slots...</div>
        ) : (
          <SlotPicker
            slots={visibleSlots}
            onSelectFree={setChosenSlot}
            onJoinWaitlist={handleJoinWaitlist}
          />
        )}
      </div>

      {/* Confirm popup, only shown when a free slot was tapped */}
      {chosenSlot && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-xl bg-surface p-6 shadow-lg">
            <h2 className="text-lg font-bold text-ink">Confirm your lesson</h2>
            <div className="mt-3 space-y-1 text-sm text-ink">
              <p>Date: {date}</p>
              <p>Time: {chosenSlot.label}</p>
              <p>Lesson: {LESSON_TYPES[lessonType].label}</p>
              <p>Instructor: {chosenSlot.instructorName}</p>
              {pickup && <p>Home pick-up: yes</p>}
            </div>
            <p className="mt-4 rounded-lg bg-warning/10 p-3 text-sm text-warning">
              Cancelling within 3 hours of the lesson still counts it as used.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setChosenSlot(null)}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-background"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirm}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark"
              >
                Confirm booking
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Book