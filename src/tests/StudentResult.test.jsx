import React from 'react';
import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../pages/Navbar', () => ({ default: () => null }));

import { StudentExam } from '../pages/StudentExams';

const json = (body) => ({ ok: true, status: 200, json: async () => body });
const exam = { id: 'x', title: 'Giữa kỳ', class_name: 'L1', status: 'closed', has_attempt: true, num_questions: 3, duration_minutes: 30,
  opens_at: '2026-12-01T00:00:00Z', closes_at: '2026-12-02T00:00:00Z', server_now: '2026-12-03T00:00:00Z', single_attempt: true };
const question = (text, answer) => ({ text, choices: ['Một', 'Hai'], correct: 0, answer });

it('phân biệt câu đúng, sai, bỏ trống và lọc theo từng loại', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url) => String(url).includes('/result')
    ? json({ number: 1, attempts: [1], correct: 1, score: 3.33, questions: [question('Câu A', 0), question('Câu B', 1), question('Câu C', null)] })
    : json(exam)));
  render(<MemoryRouter initialEntries={['/exams/x']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Routes><Route path="/exams/:examId" element={<StudentExam />} /></Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Xem kết quả' }));
  expect(await screen.findByText('1/3 câu đúng')).toBeInTheDocument();
  const map = within(screen.getByRole('group', { name: 'Đi đến câu hỏi' }));
  expect(map.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Câu 1: Đúng', 'Câu 2: Sai', 'Câu 3: Bỏ trống']);
  expect(screen.getByText('Bạn chọn · Đúng')).toBeInTheDocument();
  expect(screen.getByText('Bạn chọn · Sai')).toBeInTheDocument();
  expect(screen.getByText('Bạn bỏ trống câu này.')).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('group', { name: 'Lọc câu hỏi' })).getByRole('button', { name: /^Sai/ }));
  expect(screen.getByText('Câu B')).toBeInTheDocument();
  expect(screen.queryByText('Câu A')).not.toBeInTheDocument();
});
