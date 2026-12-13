import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Practice from '../pages/Practice';

vi.mock('../pages/Navbar', () => ({ default: () => null }));
vi.mock('../pages/Footer', () => ({ default: () => null }));
vi.mock('../components/QuizPopup', () => ({ default: ({ apiUrl, practiceContext }) => <div data-testid="quiz-url">{apiUrl} {practiceContext.topic} {practiceContext.chapter}</div> }));

const response = (body) => ({ ok: true, json: async () => body });
const attempts = [
  { topic: 'b', chapter: 'c1', timestamp: '2026-01-02', total_questions: 2, correct_answers: 1, questions: [{ question: 'Câu cần ôn', is_correct: false, user_answer: 'A', correct_answer: 'B' }, { question: 'Đã làm đúng', is_correct: true }] },
  { topic: 'a', chapter: 'c1', timestamp: '2026-01-01', questions: [{ question: 'Câu môn khác', is_correct: false }] },
  { topic: null, timestamp: '2026-01-01', questions: [{ question: 'Câu bài cũ', is_correct: false }] },
];
function mockApi() {
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => 'token'), clear: vi.fn() });
  window.scrollTo = vi.fn();
  global.fetch = vi.fn(async (url) => String(url).includes('quiz_history') ? response(attempts)
    : String(url).includes('quiz-chapters') ? response({ chapters: [{ value: 'c1', label: 'Chương 1', count: 2 }], total_questions: 20 })
    : response({ chatbots: [{ id: 1, name: 'Môn A', source: 'a', quizTopic: 'a' }, { id: 2, name: 'Môn B', source: 'b', quizTopic: 'b' }] }));
}

describe('Trang luyện tập', () => {
  it('chọn môn từ danh sách, mặc định 10 câu và bắt đầu đúng bài tập', async () => {
    mockApi(); render(<Practice />);
    expect(await screen.findByRole('heading', { name: 'Chọn môn để luyện tập' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /b Môn B/ }));
    expect(screen.queryByLabelText('Môn học')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '10' })).toHaveAttribute('aria-pressed', 'true');
    await screen.findByRole('option', { name: 'Chương 1 · 2 câu' });
    fireEvent.change(screen.getByLabelText('Chương'), { target: { value: 'c1' } });
    expect(screen.getByRole('button', { name: '10' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Chương này có 2 câu/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chọn bài luyện tập' }));
    expect(screen.getByTestId('quiz-url').textContent).toContain('topic=b');
    expect(screen.getByTestId('quiz-url').textContent).toContain('chapters=c1');
    expect(screen.getByTestId('quiz-url').textContent).toContain('count=10');
  });
  it('gợi ý câu sai của đúng môn và hiển thị lịch sử', async () => {
    mockApi(); render(<Practice />);
    fireEvent.click(await screen.findByRole('button', { name: /b Môn B/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem gợi ý' }));
    expect(await screen.findByText('Câu cần ôn')).toBeInTheDocument();
    expect(screen.queryByText('Câu môn khác')).not.toBeInTheDocument();
    expect(screen.queryByText('Câu bài cũ')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Lịch sử làm bài' })).toBeInTheDocument();
  });
});
