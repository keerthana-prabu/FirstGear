// Course list + preview (owner: Member B). Courses now come from the `courses` collection.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchCourses } from '../../services/courseService';
import { money } from '../../lib/bFormat';

function Price({ course }) {
  return (
    <span>
      {money(course.price)}
      {course.price_type === 'per_lesson' && <span className="text-sm font-normal text-muted"> per lesson</span>}
    </span>
  );
}

export default function Courses() {
  const { data: courses, loading, error, reload } = useLoad(fetchCourses);
  const [selected, setSelected] = useState(null); // the course being previewed

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <h1 className="text-2xl font-bold text-ink">Courses</h1>

      <PageState loading={loading} error={error} onRetry={reload}>
        {courses?.length === 0 && <p className="text-muted">No courses available right now.</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          {courses?.map((c) => (
            <div key={c.id} className="rounded-xl bg-surface p-5 shadow">
              <h2 className="text-lg font-semibold text-ink">{c.name}</h2>
              <p className="mt-1 text-2xl font-bold text-primary">
                <Price course={c} />
              </p>
              <p className="mt-2 text-sm text-muted">{c.description}</p>
              <button
                onClick={() => setSelected(c)}
                className="mt-4 rounded-lg border border-primary px-4 py-2 text-sm font-medium text-primary hover:bg-primary hover:text-white"
              >
                Preview
              </button>
            </div>
          ))}
        </div>
      </PageState>

      {/* Preview popup. Click the dark area or Close to dismiss. */}
      {selected && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-ink/50 p-4 sm:items-center"
          onClick={() => setSelected(null)}
        >
          <div className="w-full max-w-md rounded-xl bg-surface p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-semibold text-ink">{selected.name}</h2>
            <p className="mt-1 text-2xl font-bold text-primary">
              <Price course={selected} />
            </p>
            <p className="mt-2 text-sm text-muted">
              {selected.lessons_count ? `${selected.lessons_count} lessons · ` : ''}
              {selected.lesson_minutes} min each
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink">
              {selected.includes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className="mt-6 flex gap-3">
              <Link
                to={`/learner/checkout/${selected.id}`}
                className="flex-1 rounded-lg bg-primary py-2 text-center font-medium text-white hover:bg-primary-dark"
              >
                {selected.price_type === 'per_lesson' ? 'How it works' : 'Enrol'}
              </Link>
              <button onClick={() => setSelected(null)} className="rounded-lg border border-border px-4 py-2 text-ink">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
