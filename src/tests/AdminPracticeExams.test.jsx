import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import AdminPracticeExams from '../pages/AdminPracticeExams';

vi.mock('../pages/Navbar', () => ({ default: () => null }));
vi.mock('../pages/AdminPracticeReport', () => ({ default: ({ embedded, statistics }) => <div>{embedded ? statistics ? 'Nội dung thống kê luyện tập' : 'Nội dung lịch sử' : 'Sai chế độ'}</div> }));
vi.mock('../pages/AdminExamUsage', () => ({ default: () => <div>Nội dung thống kê bài kiểm tra</div> }));

it('gộp lịch sử và bài kiểm tra trong một trang với liên kết truy cập trực tiếp', () => {
  render(<MemoryRouter initialEntries={['/admin/practice-exams']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><AdminPracticeExams /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Quản lý luyện tập kiểm tra' })).toBeInTheDocument();
  expect(screen.getByText('Nội dung lịch sử')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Thống kê tính năng bài kiểm tra' }));
  expect(screen.getByText('Nội dung thống kê bài kiểm tra')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Thống kê tính năng bài kiểm tra' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(screen.getByRole('link', { name: 'Thống kê luyện tập' }));
  expect(screen.getByText('Nội dung thống kê luyện tập')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Thống kê luyện tập' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(screen.getByRole('link', { name: 'Lịch sử luyện tập' }));
  expect(screen.getByText('Nội dung lịch sử')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Thống kê luyện tập' })).toHaveAttribute('href', '/admin/practice-exams?tab=statistics');
});
