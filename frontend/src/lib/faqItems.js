// FAQ for the chatbot (owner: Member B).
// Later, A can move this into lib/constants.js (blueprint says the FAQ lives there).
// Each item is a fixed question with a fixed answer. No AI involved.

export const faqItems = [
  {
    id: 'fees',
    question: 'What are the course fees?',
    answer:
      'Two-Wheeler: ₹3,500 (10 lessons). Car Learner: ₹7,500 (20 lessons). Car + Licence: ₹10,500 (20 lessons). Refresher for licence holders: ₹700 per lesson. Extra lessons after a course cost ₹450 each.',
  },
  {
    id: 'included',
    question: 'What is included in each course?',
    answer:
      'Two-Wheeler: 10 × 30 min scooter lessons and a road signs class. Car Learner: 20 × 45 min dual-control car lessons, home pick-up, theory classes and 4 simulator sessions. Car + Licence: everything in Car Learner plus help with licence forms, RTO test booking and the school car on test day.',
  },
  {
    id: 'documents',
    question: 'Which documents do I need?',
    answer:
      'Upload an ID proof, an address proof and a photo once in your profile. We verify them before you can book lessons.',
  },
  {
    id: 'cancellation',
    question: 'How does cancellation work?',
    answer:
      'Cancel more than 3 hours before the lesson and it is free: the lesson goes back to your balance. Within 3 hours it is a late cancellation and the lesson still counts as used. If the school cancels (instructor leave or vehicle breakdown), it is never counted.',
  },
  {
    id: 'reschedule',
    question: 'How do I reschedule a lesson?',
    answer:
      'Open My Lessons, pick the upcoming lesson and tap Reschedule. The same 3-hour rule applies.',
  },
  {
    id: 'll-wait',
    question: "What is the learner's licence waiting period?",
    answer:
      "You can take the licence test 30 days after your learner's licence is issued. The learner's licence is valid for 6 months, so book the test before it expires.",
  },
  {
    id: 'payment',
    question: 'How can I pay?',
    answer:
      'Pay the full fee up front, or half when you join and the balance before your test. Methods: UPI, card or cash. You get an invoice for every payment.',
  },
  {
    id: 'instructor-away',
    question: 'What if my instructor is unavailable?',
    answer:
      'You will be notified and can either keep the same instructor on another day or take another instructor in the same slot. These lessons are never counted. Your progress notes stay with you, so a new instructor sees your full history.',
  },
];
