import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';

vi.mock('../pages/Navbar', () => ({ default: () => null }));
vi.mock('../pages/Footer', () => ({ default: () => null }));
vi.mock('../hooks/useAgentWorkspaces', () => ({
  default: () => ({ workspaces: [{ id: 'BAS1122', name: 'Quản trị học' }], loading: false, error: '' }),
}));
vi.mock('../services/documentApi', () => ({
  fetchCourseMaterials: vi.fn(),
  buildCourseMaterials: vi.fn(),
  expandCourseMindmapNode: vi.fn(),
  fetchMaterialReading: vi.fn(),
  reportMaterialReading: vi.fn(),
  fetchMaterialReadingStats: vi.fn(),
}));

import MaterialsPage from '../pages/MaterialsPage';
import {
  buildCourseMaterials, expandCourseMindmapNode, fetchCourseMaterials, fetchMaterialReading, fetchMaterialReadingStats, reportMaterialReading,
} from '../services/documentApi';

const READY = {
  status: 'ready', documents: 3, failed: 1, built_at: '2026-12-14T07:00:00', built_by: 'teacher1',
  summary: {
    overview: 'Môn học trình bày nền tảng của quản trị.', objectives: ['Hiểu các chức năng quản trị'], keyConcepts: ['Quản trị: điều hành tổ chức'],
    importantPoints: [], reviewQuestions: ['Quản trị là gì?'],
    chapters: [
      { title: 'Chương 2.pdf', overview: 'Nói về hoạch định.', keyConcepts: ['Hoạch định: đặt mục tiêu'], importantPoints: ['Mục tiêu rõ ràng'] },
      { title: 'Chương 10.pdf', overview: 'Nói về kiểm soát.', keyConcepts: [], importantPoints: [] },
    ],
  },
  mindmap: { title: 'Quản trị học', central_topic: 'Quản trị học', evidence: [], nodes: [
    { id: 'n0', parent_id: null, level: 0, label: 'Quản trị học', description: 'Gốc' },
    { id: 'n1', parent_id: 'n0', level: 1, label: 'Hoạch định', description: 'Nhánh' }] },
};

const asRole = (role) => localStorage.setItem('user_role', role);

describe('MaterialsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    asRole('user');
    fetchCourseMaterials.mockResolvedValue(READY);
    fetchMaterialReading.mockResolvedValue({});
    reportMaterialReading.mockResolvedValue({});
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('hiện giáo trình tóm tắt cả môn theo từng tài liệu, không liệt kê hàng nghìn đoạn', async () => {
    render(<MaterialsPage />);
    expect(await screen.findByText('Môn học trình bày nền tảng của quản trị.')).toBeInTheDocument();
    expect(fetchCourseMaterials).toHaveBeenCalledWith('BAS1122', expect.anything());
    const toc = within(screen.getByRole('navigation', { name: 'Mục lục' }));
    expect(toc.getAllByRole('button').map((item) => item.textContent)).toEqual(['•Tổng quan môn học', '1Chương 2', '2Chương 10']);
    expect(screen.getByText('Tổng hợp từ 2/3 tài liệu của môn', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(/Tóm tắt chi tiết từng phần/)).toBeNull();
    expect(screen.queryByRole('button', { name: /học liệu/i })).toBeNull();      // students cannot build
    expect(screen.queryByRole('tab', { name: /Thống kê/ })).toBeNull();          // nor see the reading statistics
  });

  it('khái niệm hiện thành thuật ngữ và phần giải nghĩa, viết hoa chữ đầu', async () => {
    render(<MaterialsPage />);
    const term = await screen.findByText('Quản trị', { selector: 'dt' });
    expect(term.nextElementSibling).toHaveTextContent(/^Điều hành tổ chức$/);
  });

  it('chuyển sang bản đồ tư duy của cả môn', async () => {
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('tab', { name: /Bản đồ tư duy/ }));
    expect(await screen.findByText('Hoạch định')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đào sâu ý này bằng AI' })).toBeNull();   // only lecturers deepen it
  });

  it('mục lục: bấm phần nào thì hiện đúng phần đó, có nút sang phần tiếp', async () => {
    render(<MaterialsPage />);
    const toc = within(await screen.findByRole('navigation', { name: 'Mục lục' }));
    fireEvent.click(toc.getByRole('button', { name: /Chương 2/ }));
    expect(screen.getByText('Nói về hoạch định.')).toBeInTheDocument();
    expect(screen.queryByText('Môn học trình bày nền tảng của quản trị.')).toBeNull();
    expect(toc.getByRole('button', { name: /Chương 2/ })).toHaveAttribute('aria-current', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Phần tiếp: Chương 10/ }));
    expect(screen.getByText('Nói về kiểm soát.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Phần tiếp/ })).toBeNull();      // the last section
  });

  it('đọc đến cuối phần và đủ lâu thì được tính là đã đọc hết', async () => {
    let observer;
    vi.stubGlobal('IntersectionObserver', class { constructor(callback) { this.callback = callback; observer = this; } observe() {} disconnect() {} });
    reportMaterialReading.mockResolvedValueOnce({ overview: { seconds: 30, completed_at: null } })
      .mockResolvedValue({ overview: { seconds: 30, completed_at: '2026-12-16T03:00:00' } });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<MaterialsPage />);
    await screen.findByText('Môn học trình bày nền tảng của quản trị.');
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(reportMaterialReading).toHaveBeenLastCalledWith('BAS1122', { section: 'overview', seconds: 30, completed: false });
    expect(screen.getByText('Đọc đến cuối phần này để được tính là đã đọc.')).toBeInTheDocument();
    await act(async () => { observer.callback([{ isIntersecting: true }]); });
    expect(reportMaterialReading).toHaveBeenLastCalledWith('BAS1122', { section: 'overview', seconds: 0, completed: true });
    expect(await screen.findByText('Bạn đã đọc hết phần này.')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Mục lục' })).getByRole('img', { name: 'Đã đọc hết' })).toBeInTheDocument();
  });

  it('cuộn ngay xuống cuối mà chưa đọc đủ lâu thì chưa được tính', async () => {
    let observer;
    vi.stubGlobal('IntersectionObserver', class { constructor(callback) { this.callback = callback; observer = this; } observe() {} disconnect() {} });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<MaterialsPage />);
    await screen.findByText('Môn học trình bày nền tảng của quản trị.');
    await act(async () => { observer.callback([{ isIntersecting: true }]); });
    expect(reportMaterialReading).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(reportMaterialReading).toHaveBeenCalledWith('BAS1122', { section: 'overview', seconds: 5, completed: true });
  });

  it('giảng viên xem thống kê đọc của môn', async () => {
    asRole('teacher');
    fetchMaterialReadingStats.mockResolvedValue({ sections: ['overview'], enrolled: 4, days: 0, readers: 1, finished_all: 1, avg_seconds: 60,
      per_section: [{ section: 'overview', readers: 1, completed: 1, avg_seconds: 60 }], progress: [{ done: 0, count: 0 }, { done: 1, count: 1 }],
      time: [{ from_minutes: 0, to_minutes: 5, count: 1 }], daily: [] });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('tab', { name: /Thống kê đọc/ }));
    expect(await screen.findAllByText('1 (25%)')).toHaveLength(2);         // opened, and read every section
    expect(fetchMaterialReadingStats).toHaveBeenCalledWith('BAS1122', expect.anything(), 0);
  });

  it('quản trị viên đào sâu một ý của bản đồ tư duy bằng AI', async () => {
    asRole('admin');
    expandCourseMindmapNode.mockResolvedValue({ ...READY, added: 1, mindmap: { ...READY.mindmap, nodes: [...READY.mindmap.nodes,
      { id: 'n1.a', parent_id: 'n1', level: 2, label: 'Mục tiêu SMART', description: 'Cụ thể, đo được' }] } });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('tab', { name: /Bản đồ tư duy/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hoạch định' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đào sâu ý này bằng AI' }));
    expect(expandCourseMindmapNode).toHaveBeenCalledWith('BAS1122', 'n1');
    expect(await screen.findByRole('button', { name: 'Mục tiêu SMART' })).toBeInTheDocument();
    expect(screen.getByText('Đã thêm 1 ý con cho "Hoạch định".')).toBeInTheDocument();
  });

  it('sinh viên được báo khi chưa có học liệu và không có nút tạo', async () => {
    fetchCourseMaterials.mockResolvedValue({ status: 'none' });
    render(<MaterialsPage />);
    expect(await screen.findByText('Quản trị viên chưa tạo học liệu cho môn học này.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo học liệu cho môn' })).toBeNull();
  });

  it('quản trị viên bấm tạo thì thấy tiến độ, rồi học liệu hiện ra khi xong', async () => {
    asRole('admin');
    fetchCourseMaterials.mockResolvedValueOnce({ status: 'none' }).mockResolvedValue(READY);
    buildCourseMaterials.mockResolvedValue({ status: 'building', progress: { done: 1, total: 4 } });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo học liệu cho môn' }));
    expect(await screen.findByText('Đã xử lý 1/4 tài liệu.', { exact: false })).toBeInTheDocument();
    expect(buildCourseMaterials).toHaveBeenCalledWith('BAS1122');
    await act(async () => { await vi.advanceTimersByTimeAsync(4100); });
    expect(await screen.findByText('Môn học trình bày nền tảng của quản trị.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cập nhật học liệu' })).toBeInTheDocument();
  });

  it('báo lỗi lần tạo trước và cho quản trị viên thử lại', async () => {
    asRole('admin');
    fetchCourseMaterials.mockResolvedValue({ status: 'failed', error: 'Không tạo được học liệu.' });
    render(<MaterialsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tạo được học liệu.');
    expect(screen.getByRole('button', { name: 'Thử tạo lại' })).toBeInTheDocument();
  });

  it('giảng viên xem học liệu và thống kê nhưng không tạo, không đào sâu: việc tạo là của quản trị viên', async () => {
    asRole('teacher');
    render(<MaterialsPage />);
    await screen.findByText('Môn học trình bày nền tảng của quản trị.');
    expect(screen.queryByRole('button', { name: /học liệu/i })).toBeNull();
    expect(screen.getByRole('tab', { name: /Thống kê đọc/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Bản đồ tư duy/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hoạch định' }));
    expect(screen.queryByRole('button', { name: 'Đào sâu ý này bằng AI' })).toBeNull();
  });

  it('không có đường mở tài liệu gốc: tài liệu của môn là riêng tư', async () => {
    render(<MaterialsPage />);
    await screen.findByText('Môn học trình bày nền tảng của quản trị.');
    expect(screen.queryByText(/Tài liệu của môn \(/)).toBeNull();
    expect(screen.queryAllByRole('link')).toEqual([]);
  });
});
