import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('../services/documentApi', () => ({ fetchMaterialReadingStats: vi.fn() }));
vi.mock('../utils/excelExport', () => ({ downloadXlsx: vi.fn() }));

import ReadingStats, { summarise, formatDuration } from '../components/ReadingStats';
import { fetchMaterialReadingStats } from '../services/documentApi';
import { downloadXlsx } from '../utils/excelExport';

const title = (id) => (id === 'overview' ? 'Tổng quan môn học' : id.replace(/\.pdf$/, ''));
const STATS = {
  sections: ['overview', 'Chương 2.pdf'], enrolled: 5, days: 0, readers: 2, finished_all: 1, avg_seconds: 210,
  per_section: [{ section: 'overview', readers: 2, completed: 2, avg_seconds: 150 }, { section: 'Chương 2.pdf', readers: 1, completed: 1, avg_seconds: 120 }],
  progress: [{ done: 0, count: 0 }, { done: 1, count: 1 }, { done: 2, count: 1 }],
  time: [{ from_minutes: 0, to_minutes: 5, count: 1 }, { from_minutes: 5, to_minutes: 15, count: 1 }, { from_minutes: 15, to_minutes: 30, count: 0 },
    { from_minutes: 30, to_minutes: 60, count: 0 }, { from_minutes: 60, to_minutes: null, count: 0 }],
  daily: [{ date: '2026-12-15', new_readers: 2, completions: 2 }, { date: '2026-12-16', new_readers: 0, completions: 1 }],
};

describe('ReadingStats', () => {
  beforeEach(() => fetchMaterialReadingStats.mockResolvedValue(STATS));

  it('gom số liệu tổng cho các biểu đồ', () => {
    const stats = summarise(STATS, title);
    expect(stats.progress.map((bucket) => [bucket.name, bucket.count])).toEqual([['0/2 phần', 0], ['1/2 phần', 1], ['2/2 phần', 1]]);
    expect(stats.time.map((bucket) => bucket.name)).toEqual(['< 5 phút', '5–15 phút', '15–30 phút', '30–60 phút', '≥ 60 phút']);
    expect(stats.sections.map((row) => [row.name, row.openedPct, row.completedPct])).toEqual([['Tổng quan môn học', 40, 40], ['Chương 2', 20, 20]]);
    expect(formatDuration(3720)).toBe('1 giờ 2 phút');
  });

  it('hiện các số chính và bảng theo từng phần, không có danh sách từng sinh viên', async () => {
    render(<ReadingStats workspaceId="BAS1122" title={title} />);
    expect(await screen.findByText('2 (40%)')).toBeInTheDocument();            // opened the textbook
    expect(screen.getByText('1 (20%)')).toBeInTheDocument();                   // read every section
    expect(screen.getByText('4 phút')).toBeInTheDocument();                    // average reading time
    const bySection = within(screen.getByRole('table', { name: 'Theo từng phần' })).getAllByRole('row').map((row) => row.textContent);
    expect(bySection.slice(1)).toEqual(['Tổng quan môn học2240%3 phút', 'Chương 21120%2 phút']);
    expect(screen.getByText(/3 sinh viên chưa mở không tính ở đây/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Theo từng sinh viên' })).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('xuất Excel số liệu tổng: tổng quan, theo phần, theo ngày', async () => {
    render(<ReadingStats workspaceId="BAS1122" title={title} />);
    fireEvent.click(await screen.findByRole('button', { name: /Xuất Excel/ }));
    const { filename, sheets } = downloadXlsx.mock.calls[0][0];
    expect(filename).toBe('Thong_ke_doc_BAS1122.xlsx');
    expect(sheets.map((sheet) => sheet.sheetName)).toEqual(['Tổng quan', 'Theo phần', 'Theo ngày']);
    expect(sheets[0].rows.slice(0, 4)).toEqual([['Sinh viên của môn', 5], ['Đã mở giáo trình', 2], ['Đọc hết mọi phần', 1], ['Thời gian đọc trung bình', '4 phút']]);
    expect(sheets[0].rows).toContainEqual(['Thời gian đọc < 5 phút', 1]);
  });

  it('lọc 7 ngày: tải lại số liệu của 7 ngày, giữ số cũ mờ đi trong lúc tải, đổi nhãn theo khoảng', async () => {
    render(<ReadingStats workspaceId="BAS1122" title={title} />);
    await screen.findByText('2 (40%)');
    expect(fetchMaterialReadingStats).toHaveBeenLastCalledWith('BAS1122', expect.anything(), 0);
    let resolve;
    fetchMaterialReadingStats.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Khoảng thời gian' })).getByRole('button', { name: '7 ngày' }));
    expect(fetchMaterialReadingStats).toHaveBeenLastCalledWith('BAS1122', expect.anything(), 7);
    expect(screen.getByText('2 (40%)')).toBeInTheDocument();                     // previous render kept while loading
    expect(screen.getByText('Đang tải…')).toBeInTheDocument();
    resolve({ ...STATS, days: 7, readers: 1, finished_all: 0 });
    expect(await screen.findByText('Đọc trong 7 ngày')).toBeInTheDocument();
    expect(screen.getByText('1 (20%)')).toBeInTheDocument();
    expect(screen.getByText('Chỉ tính việc đọc trong 7 ngày gần đây (giờ Việt Nam).')).toBeInTheDocument();
    expect(screen.getByText(/4 sinh viên không đọc trong 7 ngày không tính ở đây/)).toBeInTheDocument();
  });
});
