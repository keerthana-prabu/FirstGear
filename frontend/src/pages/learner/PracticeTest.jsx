// Practice test page (owner: Member B). 10 questions, one per screen, score saved at the end.
// Scores are saved to `practice_attempts` and the history is loaded from there.

import { useState } from 'react';
import { format } from 'date-fns';
import useLoad from '../../hooks/useLoad';
import { getRandomQuestions } from '../../lib/questionBank';
import { scorePercent, READY_SCORE_PERCENT } from '../../lib/progressHelpers';
import { fetchAttempts, saveAttempt } from '../../services/progressService';
import { friendlyError } from '../../borm/errors';
import { toDate } from '../../lib/licenceHelpers';

export default function PracticeTest() {
  const [questions, setQuestions] = useState(() => getRandomQuestions(10));
  const [index, setIndex] = useState(0); // which question we are on
  const [answers, setAnswers] = useState([]); // answers[i] = option number chosen for question i
  const [finished, setFinished] = useState(false);
  const [score, setScore] = useState(0);
  const [saveError, setSaveError] = useState('');
  // Past scores come from the database. The test itself works even if this fails to load.
  const history = useLoad(fetchAttempts);

  const q = questions[index];
  const isLast = index === questions.length - 1;

  // Remember which option was tapped for the current question
  function choose(optionIndex) {
    setAnswers((prev) => {
      const copy = [...prev];
      copy[index] = optionIndex;
      return copy;
    });
  }

  // Next question, or finish on the last one
  async function next() {
    if (!isLast) {
      setIndex(index + 1);
      return;
    }
    // Count the correct answers
    const total = questions.reduce((sum, item, i) => sum + (answers[i] === item.answerIndex ? 1 : 0), 0);
    setScore(total);
    setFinished(true);
    try {
      await saveAttempt(total, questions.length);
      history.reload(); // refresh the list of past scores
    } catch (err) {
      // Inline message instead of a browser alert (UX rule 5)
      setSaveError(`Your score could not be saved. ${friendlyError(err)}`);
    }
  }

  // Start again with a fresh random set
  function retry() {
    setQuestions(getRandomQuestions(10));
    setIndex(0);
    setAnswers([]);
    setScore(0);
    setSaveError('');
    setFinished(false);
  }

  // ---------- Result screen ----------
  if (finished) {
    const percent = Math.round((score / questions.length) * 100);
    const good = percent >= READY_SCORE_PERCENT;
    return (
      <div className="mx-auto max-w-xl space-y-6 p-4">
        <div className="rounded-xl bg-surface p-6 text-center shadow">
          <p className="text-muted">Your score</p>
          <p className={`text-5xl font-bold ${good ? 'text-success' : 'text-warning'}`}>
            {score} / {questions.length}
          </p>
          <p className="mt-2 text-ink">
            {good
              ? `${percent}%. Good enough for the test. Your instructor still has to mark you ready.`
              : `${percent}%. You need ${READY_SCORE_PERCENT}% or more. Review the answers below and try again.`}
          </p>
          {saveError && <p className="mt-2 text-sm text-danger">{saveError}</p>}
          <button onClick={retry} className="mt-4 rounded-lg bg-primary px-6 py-2 text-white hover:bg-primary-dark">
            Try again
          </button>
        </div>

        {/* Review of wrong answers */}
        <div className="space-y-3">
          {questions.map((item, i) =>
            answers[i] === item.answerIndex ? null : (
              <div key={item.id} className="rounded-xl border border-border bg-surface p-4">
                <p className="font-medium text-ink">{item.question}</p>
                <p className="mt-1 text-sm text-danger">
                  Your answer: {answers[i] !== undefined ? item.options[answers[i]] : 'Not answered'}
                </p>
                <p className="text-sm text-success">Correct: {item.options[item.answerIndex]}</p>
                <p className="mt-1 text-sm text-muted">{item.explanation}</p>
              </div>
            ),
          )}
        </div>

        <History {...history} />
      </div>
    );
  }

  // ---------- Question screen ----------
  return (
    <div className="mx-auto max-w-xl space-y-6 p-4">
      <div className="rounded-xl bg-surface p-6 shadow">
        <div className="mb-4">
          <p className="text-sm text-muted">
            Question {index + 1} of {questions.length}
          </p>
          <div className="mt-1 h-2 w-full rounded-full bg-border">
            <div
              className="h-2 rounded-full bg-primary"
              style={{ width: `${((index + 1) / questions.length) * 100}%` }}
            />
          </div>
        </div>

        <h2 className="text-lg font-semibold text-ink">{q.question}</h2>

        <div className="mt-4 space-y-3">
          {q.options.map((option, i) => (
            <button
              key={i}
              onClick={() => choose(i)}
              className={`w-full rounded-lg border px-4 py-3 text-left ${
                answers[index] === i
                  ? 'border-primary bg-primary/10 text-ink'
                  : 'border-border bg-surface text-ink hover:border-primary'
              }`}
            >
              {option}
            </button>
          ))}
        </div>

        <button
          onClick={next}
          disabled={answers[index] === undefined}
          className="mt-6 w-full rounded-lg bg-primary py-3 text-white hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLast ? 'Finish' : 'Next'}
        </button>
      </div>

      <History {...history} />
    </div>
  );
}

// Past scores list with loading, error and empty states (UX rule 1)
function History({ data, loading, error, reload }) {
  return (
    <div className="rounded-xl bg-surface p-4 shadow">
      <h3 className="mb-2 font-semibold text-ink">Past scores</h3>
      {loading && <p className="text-sm text-muted">Loading...</p>}
      {error && (
        <p className="text-sm text-danger">
          {error}{' '}
          <button onClick={reload} className="underline">Try again</button>
        </p>
      )}
      {!loading && !error && (data?.length ? (
        <ul className="divide-y divide-border">
          {data.map((a) => (
            <li key={a.id} className="flex justify-between py-2 text-sm">
              <span className="text-muted">{format(toDate(a.taken_at), 'EEE, d MMM, h:mm a')}</span>
              <span className="font-medium text-ink">
                {a.score} / {a.total} ({scorePercent(a)}%)
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No attempts yet. Take your first test above.</p>
      ))}
    </div>
  );
}
