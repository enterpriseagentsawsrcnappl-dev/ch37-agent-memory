import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../content/quizzes';
import { renderAt } from '../test/render';
import { LearnPage } from './LearnPage';

describe('Check My Understanding', () => {
  it('marks a right answer and explains it', () => {
    renderAt(<LearnPage />, '/learn');
    const q = QUESTIONS[0];
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(q.options[q.answer].slice(0, 25)) }));
    expect(screen.getByText('Correct.')).toBeInTheDocument();
    expect(screen.getByText(q.explanation)).toBeInTheDocument();
  });

  it('marks a wrong answer and still shows the correct option', () => {
    renderAt(<LearnPage />, '/learn');
    const q = QUESTIONS[0];
    const wrong = (q.answer + 1) % 4;
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(q.options[wrong].slice(0, 25)) }));
    expect(screen.getByText('Not quite.')).toBeInTheDocument();
    expect(document.querySelector('.option-correct')).not.toBeNull();
    expect(document.querySelector('.option-wrong')).not.toBeNull();
  });

  it('goes through every question and scores all correct answers', () => {
    renderAt(<LearnPage />, '/learn');
    for (const q of QUESTIONS) {
      fireEvent.click(screen.getByRole('radio', { name: new RegExp(q.options[q.answer].slice(0, 25)) }));
      fireEvent.click(screen.getByRole('button', { name: /Next question|See score/ }));
    }
    expect(screen.getByTestId('score')).toHaveTextContent(`${QUESTIONS.length} / ${QUESTIONS.length}`);
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }));
    expect(screen.getByText(`Question 1 of ${QUESTIONS.length}`)).toBeInTheDocument();
  });

  it('reports a partial score', () => {
    renderAt(<LearnPage />, '/learn');
    for (const q of QUESTIONS) {
      const pick = q === QUESTIONS[0] ? (q.answer + 1) % 4 : q.answer;
      fireEvent.click(screen.getByRole('radio', { name: new RegExp(q.options[pick].slice(0, 25)) }));
      fireEvent.click(screen.getByRole('button', { name: /Next question|See score/ }));
    }
    expect(screen.getByTestId('score')).toHaveTextContent(`${QUESTIONS.length - 1} / ${QUESTIONS.length}`);
    expect(screen.getByText('Review the code excerpts and try again.')).toBeInTheDocument();
  });
});
