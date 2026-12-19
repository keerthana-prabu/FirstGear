
function SlotPicker({ slots, onSelectFree, onJoinWaitlist }) {
  // Nothing to show for these filters
  if (slots.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface p-8 text-center text-muted">
        No slots for these filters. Try another day or time.
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {slots.map((slot) => {
        // A free slot is one button the learner can tap
        if (slot.status === 'free') {
          return (
            <button
              key={slot.start}
              onClick={() => onSelectFree(slot)}
              className="rounded-xl border border-success bg-surface p-3 text-left transition hover:bg-success/10"
            >
              <div className="text-sm font-semibold text-ink">{slot.label}</div>
              <div className="mt-1 text-xs text-muted">with {slot.instructorName}</div>
            </button>
          )
        }

        // A taken slot is greyed out, with a waitlist button inside
        return (
          <div
            key={slot.start}
            className="rounded-xl border border-border bg-background p-3 opacity-80"
          >
            <div className="text-sm font-semibold text-muted">{slot.label}</div>
            <button
              onClick={() => onJoinWaitlist(slot)}
              className="mt-2 w-full rounded-lg bg-accent px-2 py-1 text-xs font-semibold text-ink hover:opacity-90"
            >
              Join waitlist
            </button>
          </div>
        )
      })}
    </div>
  )
}

export default SlotPicker