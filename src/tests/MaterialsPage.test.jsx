import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('../pages/Navbar', () => ({ default: () => null }));
vi.mock('../pages/Footer', () => ({ default: () => null }));
vi.mock('../hooks/useAgentWorkspaces', () => ({
  default: () => ({ workspaces: [{ id: 'BAS1122', name: 'Quản trị học' }], loading: false, error: '' }),
}));
vi.mock('../services/documentApi', () => ({
  listDocuments: vi.fn(),
  fetchDocumentSummary: vi.fn(),
  fetchDocumentStudySummary: vi.fn(),
  regenerateDocumentStudySummary: vi.fn(),
  fetchDocumentMindmap: vi.fn(),
  fetchDocumentAutoMindmap: vi.fn(),
  buildDocumentPreviewUrl: (id) => `/mini/document-viewer/${id}`,
}));

import MaterialsPage from '../pages/MaterialsPage';
import {
  fetchDocumentAutoMindmap, fetchDocumentMindmap, fetchDocumentStudySummary, fetchDocumentSummary, listDocuments, regenerateDocumentStudySummary,
} from '../services/documentApi';

const documents = [
  { id: 2, original_filename: 'Chương 2.pdf' },
  { id: 1, original_filename: 'Chương 1.pdf' },
];
const STUDY = {
  overview: 'Bài học giới thiệu quản trị.',
  objectives: ['Hiểu khái niệm quản trị'], keyConcepts: ['Quản trị: phối hợp nguồn lực'],
  importantPoints: ['Quản trị là một quá trình'], examples: ['Doanh nghiệp lập kế hoạch năm'],
  commonMistakes: ['Nhầm quản trị với lãnh đạo'], reviewQuestions: ['Quản trị là gì?'],
  sources: ['Chương 1.pdf'],
};
const HEADINGS = ['Mục tiêu học tập', 'Khái niệm cần nhớ', 'Luận điểm quan trọng', 'Ví dụ minh họa', 'Điểm dễ nhầm', 'Câu hỏi tự kiểm tra'];
const AUTO_MINDMAP = { title: 'Chương 1.pdf', central_topic: 'Quản trị', evidence: [], nodes: [
  { id: 'n0', parent_id: null, level: 0, label: 'Quản trị', description: 'Gốc' },
  { id: 'n1', parent_id: 'n0', level: 1, label: 'Khái niệm cần nhớ', description: 'Nhánh tự động' },
] };
const sections = (count) => Array.from({ length: count }, (_, index) => ({ summary: `Nội dung phần ${index + 1}` }));

describe('MaterialsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('user_role', 'user');
    listDocuments.mockResolvedValue(documents);
    fetchDocumentStudySummary.mockResolvedValue({ document_id: 1, summary: STUDY, generated_at: '2026-12-14T00:00:00Z' });
    fetchDocumentSummary.mockResolvedValue({ sections: sections(3) });
    fetchDocumentMindmap.mockResolvedValue(null);
    fetchDocumentAutoMindmap.mockResolvedValue({ document_id: 1, mindmap: AUTO_MINDMAP });
  });

  it('liệt kê tài liệu của môn theo tên và lọc bằng ô tìm', async () => {
    render(<MaterialsPage />);
    const list = within(await screen.findByRole('region', { name: 'Danh sách tài liệu' }));
    expect((await list.findAllByRole('button')).map((button) => button.textContent)).toEqual(['Chương 1.pdf', 'Chương 2.pdf']);
    fireEvent.change(screen.getByLabelText('Tìm tài liệu'), { target: { value: 'chương 2' } });
    expect(list.getAllByRole('button').map((button) => button.textContent)).toEqual(['Chương 2.pdf']);
    expect(listDocuments).toHaveBeenCalledWith('BAS1122', expect.anything());
  });

  it('mở tài liệu thì hiện tóm tắt bài học: tổng quan, đủ 6 mục và nguồn', async () => {
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    expect(await screen.findByText('Bài học giới thiệu quản trị.')).toBeInTheDocument();
    expect(fetchDocumentStudySummary).toHaveBeenCalledWith(1, expect.anything());
    for (const heading of HEADINGS) expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    expect(screen.getByText('Nhầm quản trị với lãnh đạo')).toBeInTheDocument();
    expect(screen.getByText('Nguồn: Chương 1.pdf')).toBeInTheDocument();
  });

  it('mục rỗng thì không hiện thẻ', async () => {
    fetchDocumentStudySummary.mockResolvedValue({ document_id: 1, summary: { ...STUDY, commonMistakes: [], examples: undefined } });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    expect(await screen.findByRole('heading', { name: 'Mục tiêu học tập' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Điểm dễ nhầm' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ví dụ minh họa' })).not.toBeInTheDocument();
  });

  it('tóm tắt từng phần chỉ tải khi mở mục chi tiết, chia từng đợt khi có nhiều phần', async () => {
    fetchDocumentSummary.mockResolvedValue({ sections: sections(25) });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    await screen.findByText('Bài học giới thiệu quản trị.');
    expect(fetchDocumentSummary).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Tóm tắt chi tiết từng phần'));
    expect(await screen.findByText('Nội dung phần 1')).toBeInTheDocument();
    expect(fetchDocumentSummary).toHaveBeenCalledWith(1, expect.anything());
    expect(screen.queryByText('Nội dung phần 21')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm 5 phần' }));
    expect(screen.getByText('Nội dung phần 25')).toBeInTheDocument();
  });

  it('sinh viên không thấy nút tạo lại tóm tắt', async () => {
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    await screen.findByText('Bài học giới thiệu quản trị.');
    expect(screen.queryByRole('button', { name: 'Tạo lại tóm tắt' })).not.toBeInTheDocument();
  });

  it('giảng viên bấm tạo lại tóm tắt thì gọi API và hiện bản mới', async () => {
    localStorage.setItem('user_role', 'teacher');
    regenerateDocumentStudySummary.mockResolvedValue({ document_id: 1, summary: { ...STUDY, overview: 'Bản tóm tắt mới.' } });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo lại tóm tắt' }));
    expect(await screen.findByText('Bản tóm tắt mới.')).toBeInTheDocument();
    expect(regenerateDocumentStudySummary).toHaveBeenCalledWith(1);
  });

  it('API tóm tắt lỗi thì hiện thông báo lỗi', async () => {
    fetchDocumentStudySummary.mockRejectedValue(new Error('Không thể tạo tóm tắt, vui lòng thử lại'));
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tạo tóm tắt, vui lòng thử lại');
  });

  it('báo chưa có tóm tắt hoặc chưa có mindmap thay vì để trống', async () => {
    fetchDocumentStudySummary.mockResolvedValue({ document_id: 1, summary: null });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    expect(await screen.findByText('Tài liệu này chưa có tóm tắt.')).toBeInTheDocument();
    fetchDocumentAutoMindmap.mockResolvedValue({ document_id: 1, mindmap: null });
    fireEvent.click(screen.getByRole('tab', { name: /Bản đồ tư duy/ }));
    expect(await screen.findByText('Tài liệu này chưa có tóm tắt nên chưa có bản đồ tư duy.')).toBeInTheDocument();
  });

  it('chưa có mindmap giảng viên thì hiện bản tạo tự động từ tóm tắt', async () => {
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    fireEvent.click(await screen.findByRole('tab', { name: /Bản đồ tư duy/ }));
    expect(await screen.findByText('Nhánh tự động')).toBeInTheDocument();
    expect(screen.getByText('Bản đồ tư duy tạo tự động từ tóm tắt')).toBeInTheDocument();
    expect(fetchDocumentAutoMindmap).toHaveBeenCalledWith(1, expect.anything());
  });

  it('mindmap tự động lỗi thì hiện thông báo lỗi', async () => {
    fetchDocumentAutoMindmap.mockRejectedValue(new Error('Không thể tạo bản đồ tư duy, vui lòng thử lại'));
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    fireEvent.click(await screen.findByRole('tab', { name: /Bản đồ tư duy/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tạo bản đồ tư duy, vui lòng thử lại');
  });

  it('hiện bản đồ tư duy giảng viên đã chia sẻ', async () => {
    fetchDocumentMindmap.mockResolvedValue({ artifact: { payload: { title: 'Sơ đồ', central_topic: 'Quản trị', nodes: [
      { id: 'n0', parent_id: null, level: 0, label: 'Quản trị', description: 'Gốc' },
      { id: 'n1', parent_id: 'n0', level: 1, label: 'Hoạch định', description: 'Chức năng' },
    ], evidence: [] }, evidence: [] } });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    fireEvent.click(await screen.findByRole('tab', { name: /Bản đồ tư duy/ }));
    expect(await screen.findByText('Hoạch định')).toBeInTheDocument();
    expect(fetchDocumentMindmap).toHaveBeenCalledWith(1, expect.anything());
    expect(fetchDocumentAutoMindmap).not.toHaveBeenCalled();
    expect(screen.queryByText('Bản đồ tư duy tạo tự động từ tóm tắt')).not.toBeInTheDocument();
  });
});
