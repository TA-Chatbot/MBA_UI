import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import AdminPracticeExams from '../pages/AdminPracticeExams';

vi.mock('../pages/Navbar', () => ({ default: () => null }));
vi.mock('../pages/AdminExamUsage', () => ({ default: () => null }));
afterEach(() => vi.unstubAllGlobals());

it('giữ báo cáo khi chuyển giữa lịch sử và thống kê', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, clear: () => {} });
  const fetchReport = vi.fn(async () => new Response(JSON.stringify({
    summary: { attempts: 0, students: 0, assigned_students: 0, average_score: null, completion: null },
    topics: [], classes: [], rows: [], weeks: [], months: [], course_stats: [], completion_groups: [],
    score_bands: [], weak_chapters: [], group_by: 'subject',
  }), { status: 200 }));
  vi.stubGlobal('fetch', fetchReport);
  render(<MemoryRouter initialEntries={['/admin/practice-exams']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AdminPracticeExams /></MemoryRouter>);
  expect(await screen.findByText('Không có lịch sử luyện tập phù hợp.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Thống kê luyện tập' }));
  expect(screen.getByRole('heading', { name: 'Luyện tập theo tháng' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Lịch sử luyện tập' }));
  expect(screen.getByText('Không có lịch sử luyện tập phù hợp.')).toBeInTheDocument();
  expect(fetchReport).toHaveBeenCalledTimes(1);
});
