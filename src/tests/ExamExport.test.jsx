import React from 'react';
import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../utils/excelExport', () => ({ downloadXlsx: vi.fn() }));

import ExamSubmissions from '../components/ExamSubmissions';
import { downloadXlsx } from '../utils/excelExport';

const student = (name, className, attempts, submitted_at, score) => ({
  username: name.toLowerCase(), name, class_name: className, attempts, submitted_at, score,
});

it('xuất Excel đúng danh sách đang lọc, theo thứ tự đã nộp rồi mới đến chưa làm', async () => {
  const students = [student('Chua', 'L1', 0, null), student('Nop', 'L1', 1, '2026-12-18T03:30:00Z', 7.5), student('Khac', 'L2', 0, null)];
  render(<ExamSubmissions report={{ exam: { id: 'x', title: 'Giữa kỳ: đợt 1/2' }, students }} onRefresh={() => {}} />);
  fireEvent.change(screen.getByLabelText('Lọc theo lớp'), { target: { value: 'L1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xuất Excel' }));
  await waitFor(() => expect(downloadXlsx).toHaveBeenCalledTimes(1));
  const file = downloadXlsx.mock.calls[0][0];
  expect(file.filename).toBe('bai-nop-Giữa kỳ- đợt 1-2.xlsx');
  expect(file.rows.map((row) => [row[1], row[5], row[7]])).toEqual([['Nop', 'Đã nộp', 7.5], ['Chua', 'Chưa làm', undefined]]);
  expect(file.rows[0]).toHaveLength(file.headers.length);
});
