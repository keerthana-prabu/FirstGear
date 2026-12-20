// Course list + preview. Enforces Refresher Course valid licence eligibility.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchCourses } from '../../services/courseService';
import { fetchMyProfile } from '../../services/learnerService';
import { fetchLicence } from '../../services/licenceService';
import { isRefresherCourse, checkRefresherEligibility } from '../../lib/licenceHelpers';
import { REFRESHER_ELIGIBILITY_MESSAGE } from '../../lib/constants';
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
  const { data, loading, error, reload } = useLoad(async () => {
    const [courses, profile, licence] = await Promise.all([
      fetchCourses(),
      fetchMyProfile().catch(() => null),
      fetchLicence().catch(() => null),
    ]);
    return { courses, profile, licence };
  });
  const [selected, setSelected] = useState(null);

  const courses = data?.courses || [];
  const eligibility = checkRefresherEligibility({
    profile: data?.profile || null,
    licenceRecord: data?.licence || null,
  });

  const selectedBlocked = selected && isRefresherCourse(selected) && !eligibility.ok;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <h1 className="text-2xl font-bold text-ink">Courses</h1>

      <PageState loading={loading} error={error} onRetry={reload}>
        {courses.length === 0 && <p className="text-muted">No courses available right now.</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          {courses.map((c) => {
            const refresher = isRefresherCourse(c);
            return (
              <div key={c.id} className="rounded-xl bg-surface p-5 shadow">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-lg font-semibold text-ink">{c.name}</h2>
                  {refresher && (
                    <span className="rounded-full bg-warning/10 px-2.5 py-0.5 text-[11px] font-medium text-warning">
                      Licence holders only
                    </span>
                  )}
                </div>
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
            );
          })}
        </div>
      </PageState>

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
              60 min each
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink">
              {selected.includes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>

            {selectedBlocked && (
              <div className="mt-4 rounded-lg border border-warning bg-warning/10 p-3 text-sm text-warning">
                <p>{REFRESHER_ELIGIBILITY_MESSAGE}</p>
                {eligibility.reason === 'expired_licence' && (
                  <p className="mt-1 text-xs font-medium">Your saved driving licence expiry date has passed.</p>
                )}
              </div>
            )}

            <div className="mt-6 flex gap-3">
              {selectedBlocked ? (
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="flex-1 rounded-lg bg-primary py-2 text-center font-medium text-white hover:bg-primary-dark"
                >
                  View regular courses
                </button>
              ) : (
                <Link
                  to={`/learner/checkout/${selected.id}`}
                  className="flex-1 rounded-lg bg-primary py-2 text-center font-medium text-white hover:bg-primary-dark"
                >
                  {selected.price_type === 'per_lesson' ? 'Book refresher lesson' : 'Enrol'}
                </Link>
              )}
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
