// Skill bars, 1 to 5 (owner: Member B, A reviews).
// Props only. `skills` is an object of average ratings, e.g. { Braking: 4, 'Hill start': 2.5 }.
// Skills with no rating yet are shown greyed out as "Not rated".

import { SKILL_LIST } from '../../lib/progressHelpers';

// Colour by rating: low = red, middle = amber, high = green
function barColour(rating) {
  if (rating >= 4) return 'bg-success';
  if (rating >= 3) return 'bg-warning';
  return 'bg-danger';
}

export default function SkillBars({ skills = {} }) {
  return (
    <ul className="space-y-3">
      {SKILL_LIST.map((skill) => {
        const rating = skills[skill];
        const rated = typeof rating === 'number';
        return (
          <li key={skill}>
            <div className="mb-1 flex justify-between text-sm">
              <span className="text-ink">{skill}</span>
              <span className="text-muted">{rated ? `${rating} / 5` : 'Not rated'}</span>
            </div>
            {/* grey track with a coloured fill whose width is rating out of 5 */}
            <div
              className="h-2 w-full rounded-full bg-border"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={5}
              aria-valuenow={rated ? rating : 0}
              aria-label={skill}
            >
              {rated && (
                <div
                  className={`h-2 rounded-full ${barColour(rating)}`}
                  style={{ width: `${(rating / 5) * 100}%` }}
                />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
