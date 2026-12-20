
import React, { useState } from "react";
import {
  Search,
  UserRound,
  GraduationCap,
  BookOpen,
  CheckCircle2,
  Clock,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Star,
  CarFront,
  CalendarDays,
  X,
} from "lucide-react";

// Temporary learner records.
// Later, these will be fetched from PocketBase.
const sampleLearners = [
  {
    id: 1,
    name: "Arun Kumar",
    phone: "9876543210",
    course: "Car Learner",
    vehicle: "Car",
    lessonsCompleted: 8,
    totalLessons: 20,
    readyForTest: false,
    lastLesson: "18 Dec 2026",
    skills: {
      "Clutch Control": 2,
      Steering: 4,
      "Gear Changing": 3,
      Braking: 4,
      "Reverse Parking": 3,
      "Hill Start": 2,
      "Lane Discipline": 4,
      "Junctions & Roundabouts": 3,
      "Road Signs": 5,
    },
    history: [
      {
        id: 101,
        lessonNo: 8,
        date: "18 Dec 2026",
        rating: 3.3,
        remark:
          "Good steering control. Needs more practice with clutch control.",
        instructor: "You",
      },
      {
        id: 102,
        lessonNo: 7,
        date: "16 Dec 2026",
        rating: 3.0,
        remark:
          "Improving gear transitions. Braking needs more consistency.",
        instructor: "You",
      },
      {
        id: 103,
        lessonNo: 6,
        date: "14 Dec 2026",
        rating: 2.8,
        remark:
          "Practised reverse parking and basic road positioning.",
        instructor: "Instructor Rahul",
      },
    ],
  },
  {
    id: 2,
    name: "Priya Sharma",
    phone: "9876501234",
    course: "Car + Licence",
    vehicle: "Car",
    lessonsCompleted: 16,
    totalLessons: 20,
    readyForTest: true,
    lastLesson: "17 Dec 2026",
    skills: {
      "Clutch Control": 5,
      Steering: 5,
      "Gear Changing": 4,
      Braking: 5,
      "Reverse Parking": 4,
      "Hill Start": 4,
      "Lane Discipline": 5,
      "Junctions & Roundabouts": 4,
      "Road Signs": 5,
    },
    history: [
      {
        id: 201,
        lessonNo: 16,
        date: "17 Dec 2026",
        rating: 4.6,
        remark:
          "Excellent control and awareness. Ready for test preparation.",
        instructor: "You",
      },
      {
        id: 202,
        lessonNo: 15,
        date: "15 Dec 2026",
        rating: 4.3,
        remark:
          "Very good lane discipline and junction handling.",
        instructor: "You",
      },
    ],
  },
  {
    id: 3,
    name: "Rahul Verma",
    phone: "9876512345",
    course: "Two-Wheeler",
    vehicle: "Scooter",
    lessonsCompleted: 4,
    totalLessons: 10,
    readyForTest: false,
    lastLesson: "16 Dec 2026",
    skills: {
      "Clutch Control": 0,
      Steering: 3,
      "Gear Changing": 0,
      Braking: 3,
      "Reverse Parking": 0,
      "Hill Start": 0,
      "Lane Discipline": 3,
      "Junctions & Roundabouts": 2,
      "Road Signs": 4,
    },
    history: [
      {
        id: 301,
        lessonNo: 4,
        date: "16 Dec 2026",
        rating: 3.0,
        remark:
          "Practised turning, braking and maintaining balance.",
        instructor: "You",
      },
      {
        id: 302,
        lessonNo: 3,
        date: "13 Dec 2026",
        rating: 2.7,
        remark:
          "Needs more confidence while making turns.",
        instructor: "You",
      },
    ],
  },
  {
    id: 4,
    name: "Sneha Patel",
    phone: "9876598765",
    course: "Car Learner",
    vehicle: "Car",
    lessonsCompleted: 11,
    totalLessons: 20,
    readyForTest: false,
    lastLesson: "15 Dec 2026",
    skills: {
      "Clutch Control": 4,
      Steering: 4,
      "Gear Changing": 3,
      Braking: 3,
      "Reverse Parking": 2,
      "Hill Start": 3,
      "Lane Discipline": 4,
      "Junctions & Roundabouts": 3,
      "Road Signs": 4,
    },
    history: [
      {
        id: 401,
        lessonNo: 11,
        date: "15 Dec 2026",
        rating: 3.3,
        remark:
          "Good progress. Needs additional reverse parking practice.",
        instructor: "You",
      },
    ],
  },
];

// All skills that can be displayed in progress summaries.
const skillNames = [
  "Clutch Control",
  "Steering",
  "Gear Changing",
  "Braking",
  "Reverse Parking",
  "Hill Start",
  "Lane Discipline",
  "Junctions & Roundabouts",
  "Road Signs",
];

// Reusable progress bar for a driving skill.
function SkillProgress({ name, rating }) {
  const percentage = (rating / 5) * 100;

  return (
    <div className="mb-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-700">
          {name}
        </span>

        <span className="text-sm font-semibold text-slate-600">
          {rating > 0 ? `${rating}/5` : "Not assessed"}
        </span>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${
            rating >= 4
              ? "bg-green-500"
              : rating >= 3
              ? "bg-blue-500"
              : rating > 0
              ? "bg-amber-500"
              : "bg-slate-200"
          }`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

// Reusable learner status badge.
function LearnerStatus({ readyForTest }) {
  return readyForTest ? (
    <span className="flex w-fit items-center gap-1 rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
      <CheckCircle2 size={14} />
      Ready for test
    </span>
  ) : (
    <span className="flex w-fit items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
      <Clock size={14} />
      Training in progress
    </span>
  );
}

// Learner card.
function LearnerCard({ learner, onView }) {
  const progress =
    (learner.lessonsCompleted / learner.totalLessons) * 100;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-700">
            <UserRound size={23} />
          </div>

          <div>
            <h3 className="font-semibold text-slate-900">
              {learner.name}
            </h3>

            <p className="text-xs text-slate-500">
              {learner.course}
            </p>
          </div>
        </div>

        <LearnerStatus readyForTest={learner.readyForTest} />
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="text-slate-500">Course progress</span>

          <span className="font-semibold text-slate-800">
            {learner.lessonsCompleted}/{learner.totalLessons}
          </span>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-blue-600"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Vehicle</p>

          <p className="mt-1 text-sm font-semibold text-slate-800">
            {learner.vehicle}
          </p>
        </div>

        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Last lesson</p>

          <p className="mt-1 text-sm font-semibold text-slate-800">
            {learner.lastLesson}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onView(learner)}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
      >
        View Progress
        <ArrowRight size={17} />
      </button>
    </div>
  );
}

// Detailed learner progress view.
function LearnerDetails({ learner, onClose }) {
  const ratings = Object.values(learner.skills).filter(
    (rating) => rating > 0
  );

  const average =
    ratings.length > 0
      ? (
          ratings.reduce((sum, rating) => sum + rating, 0) /
          ratings.length
        ).toFixed(1)
      : "0.0";

  return (
    <div className="mt-6 rounded-xl border border-blue-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-blue-600">
            Learner Progress Profile
          </p>

          <h2 className="mt-1 text-xl font-bold text-slate-900">
            {learner.name}
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            {learner.phone} · {learner.course}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close learner details"
          className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"
        >
          <X size={18} />
        </button>
      </div>

      {/* Course summary */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-blue-50 p-4">
          <p className="text-xs text-blue-700">Lessons completed</p>

          <p className="mt-2 text-2xl font-bold text-blue-800">
            {learner.lessonsCompleted}/{learner.totalLessons}
          </p>
        </div>

        <div className="rounded-lg bg-amber-50 p-4">
          <p className="text-xs text-amber-700">
            Average skill rating
          </p>

          <p className="mt-2 text-2xl font-bold text-amber-800">
            {average}/5
          </p>
        </div>

        <div className="rounded-lg bg-green-50 p-4">
          <p className="text-xs text-green-700">Test readiness</p>

          <p className="mt-2 text-lg font-bold text-green-800">
            {learner.readyForTest ? "Ready" : "Not ready"}
          </p>
        </div>
      </div>

      {/* Skill performance */}
      <div className="mt-7">
        <div className="mb-4 flex items-center gap-2">
          <Star className="h-5 w-5 text-amber-500" />

          <h3 className="font-semibold text-slate-900">
            Driving Skill Performance
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
          {skillNames.map((skill) => (
            <SkillProgress
              key={skill}
              name={skill}
              rating={learner.skills[skill] || 0}
            />
          ))}
        </div>
      </div>

      {/* Lesson history */}
      <div className="mt-8">
        <div className="mb-4 flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-blue-600" />

          <h3 className="font-semibold text-slate-900">
            Previous Lesson History
          </h3>
        </div>

        <div className="space-y-4">
          {learner.history.length > 0 ? (
            learner.history.map((lesson) => (
              <div
                key={lesson.id}
                className="rounded-lg border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-800">
                      Lesson {lesson.lessonNo}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      {lesson.date} · Instructor: {lesson.instructor}
                    </p>
                  </div>

                  <span className="rounded-lg bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-700">
                    {lesson.rating}/5
                  </span>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  {lesson.remark}
                </p>
              </div>
            ))
          ) : (
            <p className="text-sm text-slate-500">
              No previous lesson records available.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// Main My Learners page.
export default function MyLearners() {
  const [learners] = useState(sampleLearners);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [selectedLearner, setSelectedLearner] = useState(null);

  // Calculate learner statistics.
  const totalLearners = learners.length;

  const readyLearners = learners.filter(
    (learner) => learner.readyForTest
  ).length;

  const trainingLearners = learners.filter(
    (learner) => !learner.readyForTest
  ).length;

  // Apply search and status filters.
  const filteredLearners = learners.filter((learner) => {
    const matchesSearch =
      learner.name.toLowerCase().includes(search.toLowerCase()) ||
      learner.phone.includes(search);

    const matchesFilter =
      filter === "All" ||
      (filter === "Ready" && learner.readyForTest) ||
      (filter === "Training" && !learner.readyForTest);

    return matchesSearch && matchesFilter;
  });

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl">

        {/* Page heading */}
        <div className="mb-8">
          <p className="text-sm font-medium text-blue-600">
            Instructor Portal
          </p>

          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
            My Learners
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Monitor your learners and their driving progress.
          </p>
        </div>

        {/* Statistics */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">
                Total Learners
              </p>

              <UserRound className="h-5 w-5 text-blue-600" />
            </div>

            <p className="mt-3 text-3xl font-bold text-slate-900">
              {totalLearners}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Assigned to you
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">
                Training in Progress
              </p>

              <Clock className="h-5 w-5 text-amber-600" />
            </div>

            <p className="mt-3 text-3xl font-bold text-amber-600">
              {trainingLearners}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Learners still practising
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">
                Ready for Test
              </p>

              <CheckCircle2 className="h-5 w-5 text-green-600" />
            </div>

            <p className="mt-3 text-3xl font-bold text-green-600">
              {readyLearners}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Instructor-approved learners
            </p>
          </div>
        </div>

        {/* Search and filters */}
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Learner Directory
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Select a learner to view their complete progress.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />

              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name or phone..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-blue-500 sm:w-64"
              />
            </div>

            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-blue-500"
            >
              <option value="All">All Learners</option>
              <option value="Ready">Ready for Test</option>
              <option value="Training">Training in Progress</option>
            </select>
          </div>
        </div>

        {/* Learner cards */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {filteredLearners.length > 0 ? (
            filteredLearners.map((learner) => (
              <LearnerCard
                key={learner.id}
                learner={learner}
                onView={setSelectedLearner}
              />
            ))
          ) : (
            <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <AlertCircle className="mx-auto h-8 w-8 text-slate-400" />

              <h3 className="mt-3 font-semibold text-slate-800">
                No learners found
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                Try changing your search or filter.
              </p>
            </div>
          )}
        </div>

        {/* Selected learner's full progress */}
        {selectedLearner && (
          <LearnerDetails
            learner={selectedLearner}
            onClose={() => setSelectedLearner(null)}
          />
        )}

      </div>
    </div>
  );
}
