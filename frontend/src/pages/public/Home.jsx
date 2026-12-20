// Landing page (owner: Member B). Hero, the 4 courses, and an Enquire button.
// A's PublicLayout supplies the navbar and the chatbot button.

import { Link } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchCourses } from '../../services/courseService';
import { money } from '../../lib/bFormat';
import useAuth from '../../hooks/useAuth';
import { getRoleHome } from '../../routes/navConfig';

const points = [
  { title: 'Calm, patient instructors', text: 'Nervous beginner? Ask for a trial lesson first.' },
  { title: 'Home pick-up', text: 'We can pick you up from your doorstep in the car courses.' },
  { title: 'Track everything online', text: 'Book lessons, see progress and your licence countdown on your phone.' },
];

export default function Home() {
  const { user } = useAuth();
  const { data: courses, loading, error, reload } = useLoad(fetchCourses);
  return (
    <div>
      {/* Hero */}
      <section className="bg-surface px-4 py-16 text-center">
        <h1 className="mx-auto max-w-2xl text-4xl font-bold text-ink">
          Learn to drive with <span className="text-primary">FirstGear</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-muted">
          Friendly driving school in Pune. From your first lesson to the day you pass your licence test.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link to="/enquiry" className="rounded-lg bg-primary px-6 py-3 font-medium text-white hover:bg-primary-dark">
            Enquire now
          </Link>
          <Link
            to={user ? getRoleHome(user.role) : '/login'}
            className="rounded-lg border border-border px-6 py-3 font-medium text-ink hover:border-primary"
          >
            {user ? 'Dashboard' : 'Log in'}
          </Link>
        </div>
      </section>

      {/* Courses */}
      <section className="mx-auto max-w-5xl px-4 py-12">
        <h2 className="mb-6 text-2xl font-semibold text-ink">Our courses</h2>
        <PageState loading={loading} error={error} onRetry={reload}>
          {courses?.length === 0 ? (
            <p className="rounded-xl bg-surface p-6 text-center text-muted shadow">No courses available yet.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {courses?.map((c) => (
                <div key={c.id} className="flex flex-col rounded-xl bg-surface p-5 shadow">
                  <h3 className="text-lg font-semibold text-ink">{c.name}</h3>
                  <p className="mt-1 text-2xl font-bold text-primary">
                    {money(c.price)}
                    {c.price_type === 'per_lesson' && <span className="text-sm font-normal text-muted"> per lesson</span>}
                  </p>
                  <p className="mt-2 text-sm text-muted">{c.description}</p>
                  <ul className="mt-3 flex-1 list-disc space-y-1 pl-5 text-sm text-ink">
                    {c.includes.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <Link
                    to="/enquiry"
                    className="mt-4 rounded-lg border border-primary py-2 text-center text-sm font-medium text-primary hover:bg-primary hover:text-white"
                  >
                    Enquire
                  </Link>
                </div>
              ))}
            </div>
          )}
        </PageState>
      </section>

      {/* Why us */}
      <section className="mx-auto grid max-w-5xl gap-4 px-4 pb-16 sm:grid-cols-3">
        {points.map((p) => (
          <div key={p.title} className="rounded-xl border border-border bg-surface p-5">
            <h3 className="font-semibold text-ink">{p.title}</h3>
            <p className="mt-1 text-sm text-muted">{p.text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
