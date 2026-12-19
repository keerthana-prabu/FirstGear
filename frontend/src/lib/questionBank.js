// Practice test question bank (owner: Member B).
// Each question: id, question text, 4 options, answerIndex (0-3), explanation.
// answerIndex is the position of the correct option inside `options`.

export const questionBank = [
  {
    id: 1,
    question: 'A red octagonal (8-sided) sign means:',
    options: ['Give way', 'Stop completely', 'No entry', 'Slow down'],
    answerIndex: 1,
    explanation: 'The octagon is only used for STOP. You must come to a full halt.',
  },
  {
    id: 2,
    question: 'A triangular sign with a red border is a:',
    options: ['Mandatory sign', 'Information sign', 'Warning sign', 'Parking sign'],
    answerIndex: 2,
    explanation: 'Triangles with a red border warn you of a hazard ahead.',
  },
  {
    id: 3,
    question: 'Circular blue signs usually tell you:',
    options: ['What you must do', 'What is forbidden', 'Where food is available', 'Danger ahead'],
    answerIndex: 0,
    explanation: 'Blue circles are mandatory signs, for example "turn left" or "keep left".',
  },
  {
    id: 4,
    question: 'At a red traffic light you should:',
    options: [
      'Slow down and cross if the road is clear',
      'Stop behind the stop line',
      'Stop on the zebra crossing',
      'Honk and move ahead',
    ],
    answerIndex: 1,
    explanation: 'Stop behind the stop line and keep the zebra crossing free for pedestrians.',
  },
  {
    id: 5,
    question: 'A flashing amber (yellow) light means:',
    options: ['Stop for one minute', 'Speed up', 'Proceed with caution', 'The road is closed'],
    answerIndex: 2,
    explanation: 'Flashing amber means slow down and go carefully, giving way where needed.',
  },
  {
    id: 6,
    question: 'In India, vehicles drive on the:',
    options: ['Right side of the road', 'Left side of the road', 'Middle of the road', 'Any side'],
    answerIndex: 1,
    explanation: 'India follows left-hand traffic. Keep to the left.',
  },
  {
    id: 7,
    question: 'Normally you should overtake another vehicle from its:',
    options: ['Right side', 'Left side', 'Either side', 'Back'],
    answerIndex: 0,
    explanation: 'Overtake on the right, and only when the road ahead is clear.',
  },
  {
    id: 8,
    question: 'A pedestrian is waiting at a zebra crossing. You should:',
    options: ['Honk to make them hurry', 'Drive faster', 'Slow down and let them cross', 'Overtake'],
    answerIndex: 2,
    explanation: 'Pedestrians have the right of way on a zebra crossing.',
  },
  {
    id: 9,
    question: 'A circular sign with a red border and the number 40 means:',
    options: [
      'Minimum speed 40 km/h',
      'Maximum speed 40 km/h',
      'Distance 40 metres',
      'Parking for 40 minutes',
    ],
    answerIndex: 1,
    explanation: 'Red-bordered circles are prohibitory. With a number, it is the speed limit in km/h.',
  },
  {
    id: 10,
    question: 'An ambulance with its siren on comes up behind you. You should:',
    options: [
      'Speed up to stay ahead',
      'Ignore it',
      'Move to the left and give way',
      'Stop in the middle of the road',
    ],
    answerIndex: 2,
    explanation: 'Emergency vehicles must be given a clear path. Pull to the left safely and let them pass.',
  },
];

// Returns `count` random questions (shuffled copy, original is untouched).
export function getRandomQuestions(count = 10) {
  const copy = [...questionBank];
  // Fisher-Yates shuffle: walk backwards, swap each item with a random earlier one
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}
