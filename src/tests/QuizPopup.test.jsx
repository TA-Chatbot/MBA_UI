import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import QuizPopup from '../components/QuizPopup';

vi.mock('../pages/Navbar', () => ({ default: () => null }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('Màn hình làm bài', () => {
  it('hiện đáp án ngay và tự chuyển sau thời gian đã chọn', async () => {
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => 'token'), clear: vi.fn() });
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ questions: [
      { question: 'Câu đầu?', choices: ['Đúng', 'Sai'], correct_answer: 'Đúng' },
      { question: 'Câu kế tiếp?', choices: ['Một', 'Hai'], correct_answer: 'Hai' },
    ] }) }));
    render(<QuizPopup isOpen onClose={vi.fn()} apiUrl="/questions" answerMode="immediate" advanceDelay={10} />);
    await screen.findByText('Câu đầu?');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('radio', { name: 'B Sai' }));
    expect(screen.getByText('Đáp án đúng: A. Đúng')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'A Đúng' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('10 giây');
    act(() => vi.advanceTimersByTime(9999));
    expect(screen.getByText('Câu đầu?')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText('Câu kế tiếp?')).toBeInTheDocument();
    vi.useRealTimers();
  });
  it('hủy đếm ngược khi tự chuyển câu', async () => {
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => 'token'), clear: vi.fn() });
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ questions: [
      { question: 'Câu đầu?', choices: ['A1', 'A2'], correct_answer: 'A1' },
      { question: 'Câu sau?', choices: ['B1', 'B2'], correct_answer: 'B1' },
      { question: 'Câu cuối?', choices: ['C1', 'C2'], correct_answer: 'C1' },
    ] }) }));
    render(<QuizPopup isOpen onClose={vi.fn()} apiUrl="/questions" advanceDelay={20} />);
    await screen.findByText('Câu đầu?');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('radio', { name: 'A A1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Câu tiếp' }));
    act(() => vi.advanceTimersByTime(21000));
    expect(screen.getByText('Câu sau?')).toBeInTheDocument();
    vi.useRealTimers();
  });
  it('ở chế độ sau khi nộp không hiện đáp án và không tự chuyển mặc định', async () => {
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => 'token'), clear: vi.fn() });
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ questions: [
      { question: 'Câu một?', choices: ['Đúng', 'Sai'], correct_answer: 'Đúng' },
      { question: 'Câu hai?', choices: ['Một', 'Hai'], correct_answer: 'Hai' },
    ] }) }));
    render(<QuizPopup isOpen onClose={vi.fn()} apiUrl="/questions" />);
    await screen.findByText('Câu một?');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('radio', { name: 'B Sai' }));
    expect(screen.queryByText('Đáp án đúng: A. Đúng')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'A Đúng' })).not.toBeDisabled();
    act(() => vi.advanceTimersByTime(31000));
    expect(screen.getByText('Câu một?')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('chọn đáp án, chuyển câu và lưu kết quả cùng môn học', async () => {
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => 'token'), clear: vi.fn() });
    const onSaved = vi.fn();
    global.fetch = vi.fn(async (url, options) => ({ ok: true, json: async () => options?.method === 'POST' ? { msg: 'ok' } : { questions: [
      { question: 'Câu hỏi thứ nhất?', choices: ['Một', 'Hai'], correct_answer: 'Một' },
      { question: 'Câu hỏi thứ hai?', choices: ['Ba', 'Bốn'], correct_answer: 'Bốn' },
    ] } }));
    render(<QuizPopup isOpen onClose={vi.fn()} apiUrl="/questions" practiceContext={{ topic: 'FIA1402', chapter: '1' }} onSaved={onSaved} />);
    await screen.findByText('Câu hỏi thứ nhất?');
    fireEvent.click(screen.getByRole('radio', { name: 'A Một' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu' }));
    expect(screen.getByRole('button', { name: /Câu 1, đã đánh dấu/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Câu tiếp' }));
    fireEvent.click(screen.getByRole('radio', { name: 'A Ba' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nộp bài' }));
    await screen.findByText('Kết quả: 1 / 2 câu đúng');
    expect(screen.getByText(/Đáp án đúng: B. Bốn/)).toBeInTheDocument();
    const submission = JSON.parse(global.fetch.mock.calls.find(([, options]) => options?.method === 'POST')[1].body);
    expect(submission).toMatchObject({ topic: 'FIA1402', chapter: '1', correct_answers: 1, questions: [{ is_correct: true }, { is_correct: false }] });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('ôn lại câu sai và không lưu lượt ôn', async () => {
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => 'token'), clear: vi.fn() });
    global.fetch = vi.fn(async (url, options) => ({ ok: true, json: async () => options?.method === 'POST' ? { msg: 'ok' } : { questions: [
      { question: 'Câu sai?', choices: ['Một', 'Hai'], correct_answer: 'Một', explanation: 'Vì là Một.' },
    ] } }));
    render(<QuizPopup isOpen onClose={vi.fn()} apiUrl="/questions" />);
    await screen.findByText('Câu sai?');
    fireEvent.click(screen.getByRole('radio', { name: 'B Hai' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nộp bài' }));
    await screen.findByText('Kết quả: 0 / 1 câu đúng');
    expect(screen.getByText('Vì là Một.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ôn lại 1 câu sai' }));
    fireEvent.click(screen.getByRole('radio', { name: 'A Một' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nộp bài' }));
    expect(screen.getByText('Ôn tập: 1 / 1 câu đúng')).toBeInTheDocument();
    expect(global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
  });
});
