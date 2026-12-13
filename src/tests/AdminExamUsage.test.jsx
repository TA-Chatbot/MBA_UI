import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AdminExamUsage from '../pages/AdminExamUsage';

afterEach(() => vi.unstubAllGlobals());

it('hiển thị dữ liệu sử dụng thực tế, lọc theo vai trò và xem chi tiết', async () => {
  const common = { topic: 'WEB', course_name: 'Phân tích web', classes: ['CLC A'], title: 'Đề giữa kỳ', at: '2026-12-12T08:00:00Z' };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ events: [
    { ...common, role: 'teacher', username: 'gv1', name: 'Giảng viên A', exam_id: 'one' },
    { ...common, role: 'student', username: 'sv1', name: 'Sinh viên A', exam_id: 'two' },
  ] }), { status: 200 })));
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  render(<AdminExamUsage />);
  const table = await screen.findByRole('region', { name: 'Danh sách người dùng bài kiểm tra' });
  expect(within(table).getByText('Giảng viên A')).toBeInTheDocument();
  expect(within(table).getByText('Sinh viên A')).toBeInTheDocument();
  expect(screen.queryByText('Tạo bài kiểm tra')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sinh viên', exact: true }));
  expect(within(table).queryByText('Giảng viên A')).not.toBeInTheDocument();
  fireEvent.click(within(table).getByRole('button', { name: 'Xem chi tiết' }));
  expect(within(screen.getByRole('dialog')).getByText('Đề giữa kỳ')).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Đóng cửa sổ' }));
  fireEvent.click(screen.getByRole('button', { name: 'Môn học', exact: true }));
  expect(within(screen.getByRole('region', { name: 'Danh sách môn học' })).getByText('Phân tích web')).toBeInTheDocument();
});
