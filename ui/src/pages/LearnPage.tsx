import { useState } from 'react';
import { QUESTIONS } from '../content/quizzes';
import { Card, EmptyState, PageHeader } from '../components/ui';

/** Multiple-choice check: one correct answer per question, an explanation after each answer. */
export function LearnPage() {
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  if (QUESTIONS.length === 0) return <EmptyState title="No questions yet" />;
  const q = QUESTIONS[index];
  const progress = Math.round((index / QUESTIONS.length) * 100);

  function pick(option: number) {
    if (chosen !== null) return;
    setChosen(option);
    if (option === q.answer) setScore((s) => s + 1);
  }

  function next() {
    if (index + 1 >= QUESTIONS.length) {
      setDone(true);
      return;
    }
    setIndex((i) => i + 1);
    setChosen(null);
  }

  function restart() {
    setIndex(0);
    setChosen(null);
    setScore(0);
    setDone(false);
  }

  return (
    <>
      <PageHeader
        eyebrow="Check My Understanding"
        title="Check My Understanding"
        subtitle={`${QUESTIONS.length} questions about this project's code and README. Each has one correct answer.`}
      />
      <Card>
        <div className="quiz-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={done ? 100 : progress}>
          <div className="quiz-progress-fill" style={{ width: `${done ? 100 : progress}%` }} />
        </div>
        {done ? (
          <div className="stack" style={{ textAlign: 'center' }}>
            <p className="score-ring" data-testid="score">{score} / {QUESTIONS.length}</p>
            <p>{score === QUESTIONS.length ? 'All correct.' : 'Review the code excerpts and try again.'}</p>
            <div><button type="button" className="btn btn-primary" onClick={restart}>Start again</button></div>
          </div>
        ) : (
          <>
            <p className="eyebrow">Question {index + 1} of {QUESTIONS.length}</p>
            <h2 style={{ fontSize: '1.15rem' }}>{q.question}</h2>
            <div role="radiogroup" aria-label={q.question}>
              {q.options.map((opt, i) => {
                const isCorrect = i === q.answer;
                const cls = chosen === null ? '' : isCorrect ? 'option-correct' : i === chosen ? 'option-wrong' : '';
                return (
                  <button
                    key={opt}
                    type="button"
                    role="radio"
                    aria-checked={chosen === i}
                    className={`option ${cls}`}
                    disabled={chosen !== null}
                    onClick={() => pick(i)}
                  >
                    <span className="option-letter">{String.fromCharCode(65 + i)}</span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
            {chosen !== null && (
              <div className="explain" role="status">
                <strong>{chosen === q.answer ? 'Correct.' : 'Not quite.'}</strong> {q.explanation}
                <div style={{ marginTop: 10 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={next}>
                    {index + 1 >= QUESTIONS.length ? 'See score' : 'Next question'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
