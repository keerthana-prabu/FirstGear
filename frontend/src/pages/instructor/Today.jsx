
import React, { useState } from "react";
import {
  CalendarDays,
  Clock,
  MapPin,
  CarFront,
  UserRound,
  CheckCircle2,
  CircleAlert,
  Search,
  ArrowRight,
  GraduationCap,
  ClipboardList,
  Coffee,
} from "lucide-react";

// Temporary lesson data.
// Later, we will fetch this information from PocketBase.
const sampleLessons = [
  {
    id: 1,
    learner: "Arun Kumar",
    time: "06:30 AM",
    endTime: "07:15 AM",
    duration: "45 minutes",
    vehicle: "Hyundai i20",
    registration: "MH12 AB 1234",
    type: "Car",
    pickup: "Kothrud, Pune",
    status: "Upcoming",
    lessonNo: 8,
  },
  {
    id: 2,
    learner: "Priya Sharma",
    time: "07:30 AM",
    endTime: "08:15 AM",
    duration: "45 minutes",
    vehicle: "Maruti Swift",
    registration: "MH12 CD 5678",
    type: "Car",
    pickup: "Karve Nagar, Pune",
    status: "Upcoming",
    lessonNo: 12,
  },
  {
    id: 3,
    learner: "Rahul Verma",
    time: "09:00 AM",
    endTime: "09:30 AM",
    duration: "30 minutes",
    vehicle: "Honda Activa",
    registration: "MH12 EF 9012",
    type: "Scooter",
    pickup: "Baner, Pune",
    status: "Completed",
    lessonNo: 4,
  },
  {
    id: 4,
    learner: "Sneha Patel",
    time: "10:00 AM",
    endTime: "10:45 AM",
    duration: "45 minutes",
    vehicle: "Hyundai i20",
    registration: "MH12 AB 1234",
    type: "Car",
    pickup: "Aundh, Pune",
    status: "Upcoming",
    lessonNo: 6,
  },
];

// Reusable status badge.
function StatusBadge({ status }) {
  const styles = {
    Upcoming: "bg-blue-50 text-blue-700",
    Completed: "bg-green-50 text-green-700",
    "In Progress": "bg-amber-50 text-amber-700",
  };

  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-semibold ${
        styles[status] || "bg-gray-100 text-gray-600"
      }`}
    >
      {status}
    </span>
  );
}

// Reusable lesson card.
function LessonCard({ lesson, onSelect }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">
            Lesson {lesson.lessonNo}
          </p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            {lesson.learner}
          </h3>
        </div>

        <StatusBadge status={lesson.status} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex items-center gap-3">
          <Clock className="h-5 w-5 text-blue-600" />
          <div>
            <p className="text-xs text-slate-500">Lesson time</p>
            <p className="text-sm font-medium text-slate-800">
              {lesson.time} - {lesson.endTime}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <CarFront className="h-5 w-5 text-blue-600" />
          <div>
            <p className="text-xs text-slate-500">Assigned vehicle</p>
            <p className="text-sm font-medium text-slate-800">
              {lesson.vehicle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <MapPin className="h-5 w-5 text-blue-600" />
          <div>
            <p className="text-xs text-slate-500">Pickup location</p>
            <p className="text-sm font-medium text-slate-800">
              {lesson.pickup}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <GraduationCap className="h-5 w-5 text-blue-600" />
          <div>
            <p className="text-xs text-slate-500">Lesson duration</p>
            <p className="text-sm font-medium text-slate-800">
              {lesson.duration}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p className="text-xs text-slate-500">
          Vehicle type: {lesson.type}
        </p>

        <button
          onClick={() => onSelect(lesson)}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
        >
          View details
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}

// Main instructor dashboard.
export default function Today() {
  const [lessons, setLessons] = useState(sampleLessons);
  const [search, setSearch] = useState("");
  const [selectedLesson, setSelectedLesson] = useState(null);

  // Calculate dashboard statistics.
  const totalLessons = lessons.length;

  const completedLessons = lessons.filter(
    (lesson) => lesson.status === "Completed"
  ).length;

  const upcomingLessons = lessons.filter(
    (lesson) => lesson.status === "Upcoming"
  ).length;

  // Search lessons by learner name.
  const filteredLessons = lessons.filter((lesson) =>
    lesson.learner.toLowerCase().includes(search.toLowerCase())
  );

  // Demo action: mark an upcoming lesson as completed.
  // The actual application will use a separate completion form.
  const markCompleted = (lessonId) => {
    setLessons((previousLessons) =>
      previousLessons.map((lesson) =>
        lesson.id === lessonId
          ? { ...lesson, status: "Completed" }
          : lesson
      )
    );

    setSelectedLesson(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl">

        {/* Page heading */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-blue-600">
              Instructor Portal
            </p>

            <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
              Good morning, Instructor!
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Here's your daily teaching schedule.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <CalendarDays className="h-5 w-5 text-blue-600" />
            <span className="text-sm font-medium text-slate-700">
              Today's Schedule
            </span>
          </div>
        </div>

        {/* Statistics */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">Total Lessons</p>
              <ClipboardList className="h-5 w-5 text-blue-600" />
            </div>

            <p className="mt-3 text-3xl font-bold text-slate-900">
              {totalLessons}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Assigned for today
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">Upcoming Lessons</p>
              <Clock className="h-5 w-5 text-blue-600" />
            </div>

            <p className="mt-3 text-3xl font-bold text-blue-600">
              {upcomingLessons}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Waiting to be conducted
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">Completed Lessons</p>
              <CheckCircle2 className="h-5 w-5 text-green-600" />
            </div>

            <p className="mt-3 text-3xl font-bold text-green-600">
              {completedLessons}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Successfully completed
            </p>
          </div>

        </div>

        {/* Lesson schedule heading and search */}
        <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              My Lessons
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Your assigned learners and lesson details.
            </p>
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />

            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search learner..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>

        {/* Lesson cards */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredLessons.length > 0 ? (
            filteredLessons.map((lesson) => (
              <LessonCard
                key={lesson.id}
                lesson={lesson}
                onSelect={setSelectedLesson}
              />
            ))
          ) : (
            <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <CircleAlert className="mx-auto h-8 w-8 text-slate-400" />

              <h3 className="mt-3 font-semibold text-slate-800">
                No lessons found
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                Try searching with another learner name.
              </p>
            </div>
          )}
        </div>

        {/* Selected lesson details */}
        {selectedLesson && (
          <div className="mt-8 rounded-xl border border-blue-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-blue-600">
                  Selected Lesson
                </p>

                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  {selectedLesson.learner}
                </h2>
              </div>

              <button
                onClick={() => setSelectedLesson(null)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-2 text-sm text-slate-600">
              <p>Time: {selectedLesson.time} - {selectedLesson.endTime}</p>
              <p>Vehicle: {selectedLesson.vehicle}</p>
              <p>Registration: {selectedLesson.registration}</p>
              <p>Pickup: {selectedLesson.pickup}</p>
            </div>

            {selectedLesson.status !== "Completed" && (
              <button
                onClick={() => markCompleted(selectedLesson.id)}
                className="mt-5 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700"
              >
                Mark as completed (demo)
              </button>
            )}
          </div>
        )}

        {/* Footer information */}
        <div className="mt-8 rounded-xl border border-blue-100 bg-blue-50 p-4">
          <div className="flex items-start gap-3">
            <Coffee className="mt-0.5 h-5 w-5 text-blue-600" />

            <div>
              <p className="text-sm font-semibold text-blue-900">
                Stay on track!
              </p>

              <p className="mt-1 text-sm text-blue-700">
                Check your lesson timings and pickup locations before
                starting each session.
              </p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
