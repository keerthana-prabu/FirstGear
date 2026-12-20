// Progress and "ready for test" rules (owner: Member B). Pure functions.

// The fixed skill list from the blueprint. A can move this into constants.js later.
export const SKILL_LIST = [
  'Clutch control',
  'Steering',
  'Gear changing',
  'Braking',
  'Reverse parking',
  'Hill start',
  'Lane discipline',
  'Junctions and roundabouts',
  'Road signs',
];

export const READY_SCORE_PERCENT = 70;

// Score as a whole-number percent. 7 out of 10 -> 70
export function scorePercent(attempt) {
  if (!attempt || !attempt.total) return 0;
  return Math.round((attempt.score / attempt.total) * 100);
}

// Ready for test = instructor ticked ready_for_test AND the LATEST mock score is >= 70%.
// `attempts` is the list of practice_attempts rows (any order).
export function isReadyForTest(instructorTick, attempts) {
  if (!instructorTick || !attempts || attempts.length === 0) return false;
  const latest = [...attempts].sort((a, b) => new Date(b.taken_at) - new Date(a.taken_at))[0];
  return scorePercent(latest) >= READY_SCORE_PERCENT;
}

// Takes all progress_notes rows (each has a `skills` object like { Braking: 4 })
// and returns the average rating per skill, plus strengths and weak spots.
//   strength  = average 4 or more
//   weak spot = average under 3
export function summariseSkills(notes) {
  const totals = {}; // { skill: { sum, count } }

  for (const note of notes || []) {
    for (const [skill, rating] of Object.entries(note.skills || {})) {
      if (!totals[skill]) totals[skill] = { sum: 0, count: 0 };
      totals[skill].sum += rating;
      totals[skill].count += 1;
    }
  }

  const averages = {};
  for (const [skill, { sum, count }] of Object.entries(totals)) {
    averages[skill] = Math.round((sum / count) * 10) / 10; // one decimal
  }

  const entries = Object.entries(averages);
  const strengths = entries.filter(([, v]) => v >= 4).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const weakSpots = entries.filter(([, v]) => v < 3).sort((a, b) => a[1] - b[1]).map(([k]) => k);

  return { averages, strengths, weakSpots };
}
