import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AdminPracticeReport from '../pages/AdminPracticeReport';

vi.mock('../pages/Navbar', () => ({ default: () => null }));

const base = '/admin/student-analytics';
const mockReport = {
  updated_at: '2026-12-12T08:00:00Z',
  summary: { attempts: 1, students: 1, assigned_students: 2, average_score: 6, completion: 100 },
  topics: [{ id: 'BSA1309', name: 'Kinh tế lượng' }], classes: [],
  rows: [{
    username: 'SV001', name: 'Sinh viên A', class_name: '', topic: 'BSA1309', course_name: 'Kinh tế lượng',
    attempts: 1, average_score: 6, accuracy: 60, weak_chapters: ['2'], last_at: '2026-12-12T08:00:00Z',
  }],
  score_bands: [], weeks: [], completion_groups: [], weak_chapters: [], group_by: 'subject',
  months: [
    { month: '2026-12', attempts: 5, students: 2 },
    { month: '2026-11', attempts: 1, students: 1 },
  ],
  course_stats: [
    { topic: 'MAR', name: 'Marketing', attempts: 2, students: 2 },
    { topic: 'BSA1309', name: 'Kinh tế lượng', attempts: 4, students: 1 },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe('Báo cáo luyện tập của admin', () => {
  it('lọc lịch sử theo môn, mở bài làm và chuyển sang trang thống kê', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'token', clear: () => {} });
    vi.stubGlobal('fetch', vi.fn(async (url) => ({
      ok: true,
      json: async () => String(url).includes('/attempts') ? {
        attempts: [{ id: '1', timestamp: '2026-12-12T08:00:00Z', correct_answers: 1, total_questions: 2,
          questions: [{ question: 'Câu kiểm tra', user_answer: 'A', correct_answer: 'B', is_correct: false }] }],
        has_more: false,
      } : mockReport,
    })));
    const originalShowModal = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    try {
      render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={[`${base}/history`]}>
        <Routes>
          <Route path={`${base}/history`} element={<AdminPracticeReport />} />
          <Route path={`${base}/statistics`} element={<AdminPracticeReport statistics />} />
        </Routes>
      </MemoryRouter>);
      const topic = await screen.findByRole('option', { name: 'BSA1309 · Kinh tế lượng' });
      fireEvent.change(topic.parentElement, { target: { value: 'BSA1309' } });
      fireEvent.click(await screen.findByRole('button', { name: /Xem chi tiết Sinh viên A/ }));
      const dialog = screen.getByRole('dialog');
      expect(await within(dialog).findByText('Đáp án đúng: B')).toBeInTheDocument();
      expect(fetch.mock.calls.some(([url]) => String(url).includes('/report?topic=BSA1309'))).toBe(true);
      expect(fetch.mock.calls.some(([url]) => String(url).includes('/attempts?username=SV001&topic=BSA1309'))).toBe(true);
      fireEvent(dialog, new Event('close'));
      fireEvent.click(screen.getByRole('link', { name: 'Phân tích thống kê' }));
      expect(await screen.findByRole('heading', { name: 'Phân tích thống kê luyện tập' })).toBeInTheDocument();
      expect(await screen.findByRole('heading', { name: 'Tỷ lệ hoàn thành theo môn' })).toBeInTheDocument();
      const monthly = within(screen.getByRole('region', { name: 'Luyện tập theo tháng' }));
      const december = within(monthly.getByRole('row', { name: '12/2026 5 2' }));
      expect(december.getByRole('cell', { name: '5' })).toBeInTheDocument();
      expect(monthly.getByRole('rowheader', { name: '11/2026' })).toBeInTheDocument();
      const byAttempts = within(screen.getByRole('region', { name: 'Môn có nhiều lượt luyện tập nhất' }));
      expect(byAttempts.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['Kinh tế lượngBSA1309', 'MarketingMAR']);
      const byStudents = within(screen.getByRole('region', { name: 'Môn có nhiều sinh viên luyện tập nhất' }));
      expect(byStudents.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['MarketingMAR', 'Kinh tế lượngBSA1309']);
    } finally {
      HTMLDialogElement.prototype.showModal = originalShowModal;
    }
  });
});
