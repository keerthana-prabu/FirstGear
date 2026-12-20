// The 4 courses at their real prices (owner: Member B). Used by Home, Courses and CourseCheckout.
// The `id` here is a slug for the demo. Once PocketBase is connected, use the record id instead
// and load the courses from the `courses` collection.

export const EXTRA_LESSON_PRICE = 450; // A may move this to constants.js

export const courses = [
  {
    id: 'two-wheeler',
    name: 'Two-Wheeler',
    vehicle_type: 'scooter',
    price: 3500,
    price_type: 'fixed',
    lessons_count: 10,
    lesson_minutes: 30,
    description: 'Learn to ride a scooter with confidence.',
    includes: ['10 lessons of 30 min on a scooter', 'Road signs class'],
  },
  {
    id: 'car-learner',
    name: 'Car Learner',
    vehicle_type: 'car',
    price: 7500,
    price_type: 'fixed',
    lessons_count: 20,
    lesson_minutes: 45,
    description: 'Learn to drive a car in a dual-control vehicle.',
    includes: ['20 lessons of 45 min in a dual-control car', 'Home pick-up', 'Theory classes', '4 simulator sessions'],
  },
  {
    id: 'car-licence',
    name: 'Car + Licence',
    vehicle_type: 'car',
    price: 10500,
    price_type: 'fixed',
    lessons_count: 20,
    lesson_minutes: 45,
    description: 'Everything you need to learn and get your licence.',
    includes: [
      'Everything in Car Learner',
      'Help with licence forms',
      'RTO test booking',
      'School car on test day',
    ],
  },
  {
    id: 'refresher',
    name: 'Refresher',
    vehicle_type: 'car',
    price: 700,
    price_type: 'per_lesson',
    lessons_count: null,
    lesson_minutes: 60,
    description: 'Brush up your skills. For licence holders only.',
    includes: ['Pay per lesson', '1 hour each', 'For licence holders only'],
  },
];

export const getCourse = (id) => courses.find((c) => c.id === id);

// After a pass: what to suggest next
export function nextCourseSuggestion(courseId) {
  if (courseId === 'two-wheeler') return getCourse('car-learner');
  return getCourse('refresher');
}
