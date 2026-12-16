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
  sections: ['overview', 'Chương 2.pdf'], enrolled: 5, days: 0,
  per_section: [{ section: 'overview', readers: 2, completed: 2, avg_seconds: 150 }, { section: 'Chương 2.pdf', readers: 1, completed: 1, avg_seconds: 120 }],
  students: [
    { username: 'b1', full_name: 'Nguyễn Văn A', seconds: 400, completed: 2, last_at: '2026-12-16T03:00:00', sections: { overview: { seconds: 280, completed_at: '2026-12-15T01:00:00' }, 'Chương 2.pdf': { seconds: 120, completed_at: '2026-12-16T03:00:00' } } },
    { username: 'b2', full_name: '', seconds: 20, completed: 1, last_at: '2026-12-15T03:00:00', sections: { overview: { seconds: 20, completed_at: '2026-12-15T03:00:00' } } },
  ],
  not_started: [{ username: 'b3', full_name: 'Trần Thị C' }, { username: 'b4', full_name: '' }, { username: 'b5', full_name: '' }],
  daily: [{ date: '2026-12-15', new_readers: 2, completions: 2 }, { date: '2026-12-16', new_readers: 0, completions: 1 }],
};
const rows = () => within(screen.getByRole('region', { name: 'Theo từng sinh viên' })).getAllByRole('row').slice(1);
const statusFilter = (name) => within(screen.getByRole('group', { name: 'Lọc theo trạng thái' })).getByRole('button', { name });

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
    fireEvent.click(statusFilter('Chưa mở'));
    expect(rows().map((row) => row.textContent)).toEqual(['Trần Thị Cb3Chưa mở0/20 phút—', 'b4Chưa mở0/20 phút—', 'b5Chưa mở0/20 phút—']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm sinh viên' }), { target: { value: 'trần' } });
    expect(rows()).toHaveLength(1);
    fireEvent.click(statusFilter('Tất cả'));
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

  it('lọc 7 ngày: tải lại số liệu của 7 ngày, giữ số cũ mờ đi trong lúc tải, đổi nhãn theo khoảng', async () => {
    render(<ReadingStats workspaceId="BAS1122" title={title} formatDate={formatDate} />);
    await screen.findByText('Nguyễn Văn A');
    expect(fetchMaterialReadingStats).toHaveBeenLastCalledWith('BAS1122', expect.anything(), 0);
    expect(screen.getByText('Đã mở giáo trình')).toBeInTheDocument();
    let resolve;
    fetchMaterialReadingStats.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Khoảng thời gian' })).getByRole('button', { name: '7 ngày' }));
    expect(fetchMaterialReadingStats).toHaveBeenLastCalledWith('BAS1122', expect.anything(), 7);
    expect(screen.getByText('Nguyễn Văn A')).toBeInTheDocument();                 // previous render kept while loading
    expect(screen.getByText('Đang tải…')).toBeInTheDocument();
    resolve({ ...STATS, days: 7, students: [STATS.students[1]], not_started: [...STATS.not_started, { username: 'b1', full_name: 'Nguyễn Văn A' }] });
    expect(await screen.findByText('Đọc trong 7 ngày')).toBeInTheDocument();
    expect(screen.getByText('Chỉ tính việc đọc trong 7 ngày gần đây (giờ Việt Nam).')).toBeInTheDocument();
    fireEvent.click(statusFilter('Không đọc'));
    expect(rows().map((row) => row.textContent)).toContain('Nguyễn Văn Ab1Không đọc0/20 phút—');
  });

  it('bấm tiêu đề cột để sắp xếp tăng/giảm', async () => {
    render(<ReadingStats workspaceId="BAS1122" title={title} formatDate={formatDate} />);
    await screen.findByText('Nguyễn Văn A');
    const header = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
    const firstCells = () => rows().map((row) => row.children[1].textContent);
    fireEvent.click(header('Sinh viên'));
    expect(header('Sinh viên').closest('th')).toHaveAttribute('aria-sort', 'ascending');
    expect(firstCells()).toEqual(['b2', 'b4', 'b5', 'Nguyễn Văn Ab1', 'Trần Thị Cb3']);
    fireEvent.click(header('Sinh viên'));
    expect(header('Sinh viên').closest('th')).toHaveAttribute('aria-sort', 'descending');
    expect(firstCells()[0]).toBe('Trần Thị Cb3');
    fireEvent.click(header('Thời gian đọc'));
    expect(firstCells().slice(0, 2)).toEqual(['Nguyễn Văn Ab1', 'b2']);              // longest first
    fireEvent.click(header('Thời gian đọc'));
    expect(firstCells().at(-1)).toBe('Nguyễn Văn Ab1');
    expect(header('Trạng thái').closest('th')).toHaveAttribute('aria-sort', 'none');
  });
});
