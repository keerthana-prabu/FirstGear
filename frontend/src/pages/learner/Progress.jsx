// Progress page (owner: Member B). Skill bars + instructor notes timeline + "ready for test" tag.
// Progress belongs to the learner, so a new instructor sees every earlier note.
// The same page can be reused for the parent view (read-only).

import SkillBars from '../../components/shared/SkillBars';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { fetchNotes, fetchAttempts } from '../../lib/memberBApi';
import { dateOnly, badgeClass } from '../../lib/bFormat';
import { summariseSkills, isReadyForTest } from '../../lib/progressHelpers';

export default function Progress() {
  const { data, loading, error, reload } = useLoad(async () => {
    const [notes, attempts] = await Promise.all([fetchNotes(), fetchAttempts()]);
    return { notes, attempts };
  });

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <PageState loading={loading} error={error} onRetry={reload}>
        {data && <ProgressBody notes={data.notes} attempts={data.attempts} />}
      </PageState>
    </div>
  );
}

function ProgressBody({ notes, attempts }) {
  // notes come back newest first from the API
  const summary = summariseSkills(notes);
  const ready = isReadyForTest(notes[0]?.ready_for_test, attempts);

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-ink">My progress</h1>
        {ready && <span className={`rounded-full px-3 py-1 text-sm font-medium ${badgeClass.success}`}>Ready for test</span>}
      </div>

      <div className="rounded-xl bg-surface p-5 shadow">
        <h2 className="mb-3 font-semibold text-ink">Skills (average rating)</h2>
        <SkillBars skills={summary.averages} />
      </div>

      <div className="rounded-xl bg-surface p-5 shadow">
        <h2 className="mb-3 font-semibold text-ink">Instructor notes</h2>
        {notes.length === 0 ? (
          <p className="text-sm text-muted">No notes yet. They appear after your first lesson.</p>
        ) : (
          <ol className="space-y-4 border-l-2 border-border pl-4">
            {notes.map((n) => (
              <li key={n.id}>
                <p className="text-sm font-medium text-ink">
                  {dateOnly(n.created)} · {n.expand?.instructor?.expand?.user?.name || 'Your instructor'}
                </p>
                <p className="mt-1 text-sm text-ink">{n.remark}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {Object.entries(n.skills || {}).map(([skill, rating]) => (
                    <span key={skill} className={`rounded-full px-2 py-0.5 text-xs ${badgeClass.neutral}`}>
                      {skill}: {rating}/5
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}
