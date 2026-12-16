import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('../services/documentApi', () => ({ fetchMaterialReadingStats: vi.fn() }));
vi.mock('../utils/excelExport', () => ({ downloadXlsx: vi.fn() }));

import ReadingStats, { summarise, formatDuration } from '../components/ReadingStats';
import { fetchMaterialReadingStats } from '../services/documentApi';
import { downloadXlsx } from '../utils/excelExport';

const title = (id) => (id === 'overview' ? 'Tổng quan môn học' : id.replace(/\.pdf$/, ''));
const formatDate = (value) => (value ? value.slice(0, 10) : '');
const STATS = {
  sections: ['overview', 'Chương 2.pdf'], enrolled: 5,
  per_section: [{ section: 'overview', readers: 2, completed: 2, avg_seconds: 150 }, { section: 'Chương 2.pdf', readers: 1, completed: 1, avg_seconds: 120 }],
  students: [
    { username: 'b1', full_name: 'Nguyễn Văn A', seconds: 400, completed: 2, last_at: '2026-12-16T03:00:00', sections: { overview: { seconds: 280, completed_at: '2026-12-15T01:00:00' }, 'Chương 2.pdf': { seconds: 120, completed_at: '2026-12-16T03:00:00' } } },
    { username: 'b2', full_name: '', seconds: 20, completed: 1, last_at: '2026-12-15T03:00:00', sections: { overview: { seconds: 20, completed_at: '2026-12-15T03:00:00' } } },
  ],
  not_started: [{ username: 'b3', full_name: 'Trần Thị C' }, { username: 'b4', full_name: '' }, { username: 'b5', full_name: '' }],
  daily: [{ date: '2026-12-15', new_readers: 2, completions: 2 }, { date: '2026-12-16', new_readers: 0, completions: 1 }],
};
const rows = () => within(screen.getByRole('region', { name: 'Theo từng sinh viên' })).getAllByRole('row').slice(1);

describe('ReadingStats', () => {
  beforeEach(() => fetchMaterialReadingStats.mockResolvedValue(STATS));

  it('gom số liệu cho các biểu đồ: tiến độ của người đã mở, khoảng thời gian đọc', () => {
    const stats = summarise(STATS, title);
    expect(stats.progress.map((bucket) => [bucket.name, bucket.count])).toEqual([['0/2 phần', 0], ['1/2 phần', 1], ['2/2 phần', 1]]);
    expect(stats.time.map((bucket) => bucket.count)).toEqual([1, 1, 0, 0, 0]);       // 20 s and 6.7 min
    expect(stats.sections.map((row) => [row.name, row.openedPct, row.completedPct])).toEqual([['Tổng quan môn học', 40, 40], ['Chương 2', 20, 20]]);
    expect([stats.finishedAll, stats.avgSeconds]).toEqual([1, 210]);
    expect(formatDuration(3720)).toBe('1 giờ 2 phút');
  });

  it('hiện các số chính và bảng theo từng phần', async () => {
    render(<ReadingStats workspaceId="BAS1122" title={title} formatDate={formatDate} />);
    expect(await screen.findByText('2 (40%)')).toBeInTheDocument();            // opened the textbook
    expect(screen.getByText('1 (20%)')).toBeInTheDocument();                   // read every section
    expect(screen.getByText('4 phút')).toBeInTheDocument();                    // average reading time
    const bySection = within(screen.getByRole('table', { name: 'Theo từng phần' })).getAllByRole('row').map((row) => row.textContent);
    expect(bySection.slice(1)).toEqual(['Tổng quan môn học2240%3 phút', 'Chương 21120%2 phút']);
  });

  it('bảng sinh viên có cả người chưa mở, tìm và lọc được, mở xem từng phần', async () => {
    render(<ReadingStats workspaceId="BAS1122" title={title} formatDate={formatDate} />);
    await screen.findByText('Nguyễn Văn A');
    expect(rows()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Chưa mở' }));
    expect(rows().map((row) => row.textContent)).toEqual(['Trần Thị Cb3Chưa mở0/20 phút—', 'b4Chưa mở0/20 phút—', 'b5Chưa mở0/20 phút—']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm sinh viên' }), { target: { value: 'trần' } });
    expect(rows()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Tất cả' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm sinh viên' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết b2' }));
    const detail = rows()[2].textContent;
    expect(detail).toContain('Tổng quan môn họcĐọc hết 2026-12-15');
    expect(detail).toContain('Chương 2Chưa mở');
  });

  it('xuất Excel ba trang: sinh viên, theo phần, theo ngày', async () => {
    render(<ReadingStats workspaceId="BAS1122" title={title} formatDate={formatDate} />);
    fireEvent.click(await screen.findByRole('button', { name: /Xuất Excel/ }));
    const { filename, sheets } = downloadXlsx.mock.calls[0][0];
    expect(filename).toBe('Thong_ke_doc_BAS1122.xlsx');
    expect(sheets.map((sheet) => sheet.sheetName)).toEqual(['Sinh viên', 'Theo phần', 'Theo ngày']);
    expect(sheets[0].rows).toHaveLength(5);
    expect(sheets[0].rows[0]).toEqual(['b1', 'Nguyễn Văn A', 'Đã đọc hết', 2, 7, '2026-12-16', 'Đã đọc hết', 'Đã đọc hết']);
    expect(sheets[0].rows[1].slice(-2)).toEqual(['Đã đọc hết', '']);
  });

  it('danh sách dài hiện từng 50 sinh viên', async () => {
    fetchMaterialReadingStats.mockResolvedValue({ ...STATS, enrolled: 62,
      not_started: Array.from({ length: 60 }, (_, index) => ({ username: `s${String(index).padStart(2, '0')}`, full_name: '' })) });
    render(<ReadingStats workspaceId="BAS1122" title={title} formatDate={formatDate} />);
    await screen.findByText('Nguyễn Văn A');
    expect(rows()).toHaveLength(50);
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm 12 sinh viên' }));
    expect(rows()).toHaveLength(62);
  });
});
