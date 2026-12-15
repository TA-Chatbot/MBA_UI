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
  listDocuments: vi.fn(),
  buildDocumentPreviewUrl: (id) => `/mini/document-viewer/${id}`,
}));

import MaterialsPage from '../pages/MaterialsPage';
import { buildCourseMaterials, fetchCourseMaterials, listDocuments } from '../services/documentApi';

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
    listDocuments.mockResolvedValue([{ id: 5, original_filename: 'Chương 2.pdf' }, { id: 4, original_filename: 'Chương 1.pdf' }]);
  });
  afterEach(() => vi.useRealTimers());

  it('hiện giáo trình tóm tắt cả môn theo từng tài liệu, không liệt kê hàng nghìn đoạn', async () => {
    render(<MaterialsPage />);
    expect(await screen.findByText('Môn học trình bày nền tảng của quản trị.')).toBeInTheDocument();
    expect(fetchCourseMaterials).toHaveBeenCalledWith('BAS1122', expect.anything());
    const chapters = [...screen.getByRole('region', { name: 'Nội dung theo tài liệu' }).querySelectorAll(':scope > ol > li > details > summary')];
    expect(chapters.map((item) => item.textContent)).toEqual(['1.Chương 2', '2.Chương 10']);
    expect(screen.getByText('Tổng hợp từ 2/3 tài liệu của môn', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(/Tóm tắt chi tiết từng phần/)).toBeNull();
    expect(screen.queryByRole('button', { name: /học liệu/i })).toBeNull();      // students cannot build
  });

  it('chuyển sang bản đồ tư duy của cả môn', async () => {
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('tab', { name: /Bản đồ tư duy/ }));
    expect(await screen.findByText('Hoạch định')).toBeInTheDocument();
  });

  it('sinh viên được báo khi giảng viên chưa tạo học liệu và không có nút tạo', async () => {
    fetchCourseMaterials.mockResolvedValue({ status: 'none' });
    render(<MaterialsPage />);
    expect(await screen.findByText('Giảng viên chưa tạo học liệu cho môn học này.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo học liệu cho môn' })).toBeNull();
  });

  it('giảng viên bấm tạo thì thấy tiến độ, rồi học liệu hiện ra khi xong', async () => {
    asRole('teacher');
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

  it('báo lỗi lần tạo trước và cho giảng viên thử lại', async () => {
    asRole('admin');
    fetchCourseMaterials.mockResolvedValue({ status: 'failed', error: 'Không tạo được học liệu.' });
    render(<MaterialsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tạo được học liệu.');
    expect(screen.getByRole('button', { name: 'Thử tạo lại' })).toBeInTheDocument();
  });

  it('vẫn có đường mở từng tài liệu gốc', async () => {
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByText('Tài liệu của môn (2)'));
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Chương 1.pdf', 'Chương 2.pdf']);
  });
});
