import React from 'react';
import { CheckCircle2, CircleMinus, CircleX } from 'lucide-react';

export const OUTCOMES = {
  right: { label: 'Đúng', icon: CheckCircle2, mark: '✓' },
  wrong: { label: 'Sai', icon: CircleX, mark: '✕' },
  skipped: { label: 'Bỏ trống', icon: CircleMinus, mark: '–' },
};
export const outcomeOf = (question) => question.answer == null ? 'skipped' : question.answer === question.correct ? 'right' : 'wrong';

// Một câu đã chấm: dùng chung cho sinh viên xem kết quả và giảng viên xem bài làm.
export default function GradedQuestion({ id, number, question, who }) {
  const outcome = outcomeOf(question);
  const { label, icon: Icon } = OUTCOMES[outcome];
  return <li id={id} tabIndex={-1} className={`exam-preview-question exam-graded exam-graded-${outcome}`}>
    <div className="exam-preview-question-heading"><span className="exam-preview-number">{number}</span><strong>{question.text}</strong>
      <span className="exam-outcome"><Icon aria-hidden="true" />{label}</span></div>
    {outcome === 'skipped' && <p className="exam-paper-skipped">{who} bỏ trống câu này.</p>}
    <ul className="exam-preview-choices">{question.choices.map((choice, index) => {
      const right = index === question.correct;
      const chosen = index === question.answer;
      return <li key={index} className={right ? 'is-correct' : chosen ? 'is-wrong' : ''}>
        <span className="exam-preview-letter">{String.fromCharCode(65 + index)}</span><span>{choice}</span>
        {(right || chosen) && <span className="exam-preview-answer">{chosen ? right ? `${who} chọn · Đúng` : `${who} chọn · Sai` : 'Đáp án đúng'}</span>}
      </li>;
    })}</ul>
  </li>;
}
