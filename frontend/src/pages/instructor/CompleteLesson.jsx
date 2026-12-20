
import React, { useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  MessageSquareText,
  Save,
  Star,
  UserRound,
  CarFront,
  Clock,
  AlertCircle,
} from "lucide-react";

// Temporary lesson information.
// Later, this will come from the PocketBase lessons collection.
const sampleLesson = {
  id: "LESSON-008",
  learner: "Arun Kumar",
  course: "Car Learner",
  lessonNumber: 8,
  totalLessons: 20,
  vehicle: "Hyundai i20",
  registration: "MH12 AB 1234",
  date: "19 December 2026",
  time: "06:30 AM - 07:15 AM",
};

// The nine driving skills defined in the project blueprint.
const drivingSkills = [
  {
    name: "Clutch Control",
    description: "Smooth clutch engagement and control.",
  },
  {
    name: "Steering",
    description: "Proper steering control and turning.",
  },
  {
    name: "Gear Changing",
    description: "Smooth and correct gear transitions.",
  },
  {
    name: "Braking",
    description: "Controlled and safe braking.",
  },
  {
    name: "Reverse Parking",
    description: "Ability to reverse and park safely.",
  },
  {
    name: "Hill Start",
    description: "Starting smoothly on an inclined road.",
  },
  {
    name: "Lane Discipline",
    description: "Maintaining correct lane positioning.",
  },
  {
    name: "Junctions & Roundabouts",
    description: "Safe navigation at junctions and roundabouts.",
  },
  {
    name: "Road Signs",
    description: "Understanding and following road signs.",
  },
];

// Reusable rating selector.
function SkillRating({ skill, rating, onChange }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-semibold text-slate-800">
            {skill.name}
          </h3>

          <p className="mt-1 text-xs text-slate-500">
            {skill.description}
          </p>
        </div>

        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onChange(value)}
              aria-label={`Rate ${skill.name} ${value} out of 5`}
              aria-pressed={rating === value}
              className={`rounded-lg p-2 transition ${
                rating >= value
                  ? "bg-amber-100 text-amber-500"
                  : "bg-slate-100 text-slate-300 hover:bg-amber-50"
              }`}
            >
              <Star
                size={19}
                fill={rating >= value ? "currentColor" : "none"}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2 flex justify-between text-xs text-slate-400">
        <span>Needs improvement</span>
        <span>
          {rating > 0 ? `${rating}/5` : "Not rated"}
        </span>
        <span>Excellent</span>
      </div>
    </div>
  );
}

// Main lesson completion page.
export default function CompleteLesson() {
  // Store the rating for each driving skill.
  const [ratings, setRatings] = useState({});

  // Store instructor observations.
  const [remark, setRemark] = useState("");

  // Store whether the learner is ready for the driving test.
  const [readyForTest, setReadyForTest] = useState(false);

  // Store validation and save feedback.
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  // Update the rating for an individual skill.
  const handleRatingChange = (skillName, value) => {
    setRatings((previousRatings) => ({
      ...previousRatings,
      [skillName]: value,
    }));

    setError("");
    setSuccess(false);
  };

  // Check whether every skill has been rated.
  const allSkillsRated = drivingSkills.every(
    (skill) => ratings[skill.name] >= 1
  );

  // Calculate the average skill rating.
  const ratedCount = Object.keys(ratings).length;

  const totalRating = Object.values(ratings).reduce(
    (sum, rating) => sum + rating,
    0
  );

  const averageRating =
    ratedCount > 0
      ? (totalRating / ratedCount).toFixed(1)
      : "0.0";

  // Save the lesson completion.
  const handleSubmit = (event) => {
    event.preventDefault();

    // All nine skills must have ratings.
    if (!allSkillsRated) {
      setError("Please rate all nine driving skills.");
      setSuccess(false);
      return;
    }

    // A remark is compulsory.
    if (!remark.trim()) {
      setError("Please enter an instructor remark.");
      setSuccess(false);
      return;
    }

    // Prepare the progress record.
    // Later, this object will be saved in PocketBase.
    const progressRecord = {
      lesson: sampleLesson.id,
      learner: sampleLesson.learner,
      skills: ratings,
      remark: remark.trim(),
      ready_for_test: readyForTest,
      completed_at: new Date().toISOString(),
    };

    // Temporary save for demonstration.
    console.log("Lesson progress record:", progressRecord);

    setError("");
    setSuccess(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl">

        {/* Back button and page heading */}
        <div className="mb-6">
          <button
            type="button"
            onClick={() => window.history.back()}
            className="mb-5 flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-600"
          >
            <ArrowLeft size={17} />
            Back
          </button>

          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-blue-100 p-3">
              <ClipboardCheck className="h-7 w-7 text-blue-600" />
            </div>

            <div>
              <p className="text-sm font-medium text-blue-600">
                Instructor Portal
              </p>

              <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                Complete Lesson
              </h1>

              <p className="mt-1 text-sm text-slate-500">
                Evaluate the learner's driving performance.
              </p>
            </div>
          </div>
        </div>

        {/* Learner and lesson information */}
        <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">
              Lesson Information
            </h2>

            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              {sampleLesson.id}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="flex items-center gap-3">
              <UserRound className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-xs text-slate-500">Learner</p>
                <p className="font-medium text-slate-800">
                  {sampleLesson.learner}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <GraduationCap className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-xs text-slate-500">Course</p>
                <p className="font-medium text-slate-800">
                  {sampleLesson.course}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <CarFront className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-xs text-slate-500">Vehicle</p>
                <p className="font-medium text-slate-800">
                  {sampleLesson.vehicle}
                </p>
                <p className="text-xs text-slate-400">
                  {sampleLesson.registration}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-xs text-slate-500">Date and time</p>
                <p className="font-medium text-slate-800">
                  {sampleLesson.date}
                </p>
                <p className="text-xs text-slate-400">
                  {sampleLesson.time}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">
                Course progress
              </span>

              <span className="font-semibold text-slate-800">
                Lesson {sampleLesson.lessonNumber} of{" "}
                {sampleLesson.totalLessons}
              </span>
            </div>

            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-blue-600"
                style={{
                  width: `${
                    (sampleLesson.lessonNumber /
                      sampleLesson.totalLessons) *
                    100
                  }%`,
                }}
              />
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit}>

          {/* Driving skill evaluation */}
          <div className="mb-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Driving Skill Evaluation
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Rate the learner's performance in each skill.
                </p>
              </div>

              <span className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700">
                {ratedCount}/9 Rated
              </span>
            </div>

            <div className="space-y-3">
              {drivingSkills.map((skill) => (
                <SkillRating
                  key={skill.name}
                  skill={skill}
                  rating={ratings[skill.name] || 0}
                  onChange={(value) =>
                    handleRatingChange(skill.name, value)
                  }
                />
              ))}
            </div>
          </div>

          {/* Average rating */}
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-amber-800">
                  Average Skill Rating
                </p>

                <p className="mt-1 text-xs text-amber-700">
                  Based on the skills rated so far.
                </p>
              </div>

              <div className="text-right">
                <p className="text-3xl font-bold text-amber-700">
                  {averageRating}
                  <span className="text-base">/5</span>
                </p>
              </div>
            </div>
          </div>

          {/* Instructor remarks */}
          <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <MessageSquareText className="h-5 w-5 text-blue-600" />

              <h2 className="font-semibold text-slate-900">
                Instructor Remarks
              </h2>
            </div>

            <textarea
              value={remark}
              onChange={(event) => {
                setRemark(event.target.value);
                setError("");
                setSuccess(false);
              }}
              rows={4}
              placeholder="Describe the learner's performance, strengths and areas that need improvement..."
              className="w-full rounded-lg border border-slate-200 p-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />

            <p className="mt-2 text-xs text-slate-400">
              Add specific observations to help the next instructor
              understand the learner's progress.
            </p>
          </div>

          {/* Test readiness */}
          <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <GraduationCap className="h-5 w-5 text-blue-600" />

                  <h2 className="font-semibold text-slate-900">
                    Driving Test Readiness
                  </h2>
                </div>

                <p className="mt-2 text-sm text-slate-500">
                  Do you consider this learner ready for the
                  driving test?
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={readyForTest}
                onClick={() => {
                  setReadyForTest(!readyForTest);
                  setSuccess(false);
                }}
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                  readyForTest ? "bg-green-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${
                    readyForTest ? "left-6" : "left-1"
                  }`}
                />
              </button>
            </div>

            <div className="mt-4">
              {readyForTest ? (
                <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700">
                  <CheckCircle2 size={18} />
                  Learner marked as ready for the driving test.
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                  <AlertCircle size={18} />
                  Learner needs further practice.
                </div>
              )}
            </div>
          </div>

          {/* Validation and success messages */}
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle size={18} />
              {error}
            </div>
          )}

          {success && (
            <div className="mb-4 flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700">
              <CheckCircle2 size={18} />
              Lesson evaluation saved successfully in demo mode.
            </div>
          )}

          {/* Submit button */}
          <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                setRatings({});
                setRemark("");
                setReadyForTest(false);
                setError("");
                setSuccess(false);
              }}
              className="rounded-lg border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Reset Form
            </button>

            <button
              type="submit"
              className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
            >
              <Save size={18} />
              Save Lesson Evaluation
            </button>
          </div>

        </form>

      </div>
    </div>
  );
}
