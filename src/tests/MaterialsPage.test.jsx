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
  fetchDocumentMindmap: vi.fn(),
  buildDocumentPreviewUrl: (id) => `/mini/document-viewer/${id}`,
}));

import MaterialsPage from '../pages/MaterialsPage';
import { fetchDocumentMindmap, fetchDocumentSummary, listDocuments } from '../services/documentApi';

const documents = [
  { id: 2, original_filename: 'Chương 2.pdf' },
  { id: 1, original_filename: 'Chương 1.pdf' },
];
const sections = (count) => Array.from({ length: count }, (_, index) => ({ summary: `Nội dung phần ${index + 1}` }));

describe('MaterialsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listDocuments.mockResolvedValue(documents);
    fetchDocumentSummary.mockResolvedValue({ sections: sections(3) });
    fetchDocumentMindmap.mockResolvedValue(null);
  });

  it('liệt kê tài liệu của môn theo tên và lọc bằng ô tìm', async () => {
    render(<MaterialsPage />);
    const list = within(await screen.findByRole('region', { name: 'Danh sách tài liệu' }));
    expect((await list.findAllByRole('button')).map((button) => button.textContent)).toEqual(['Chương 1.pdf', 'Chương 2.pdf']);
    fireEvent.change(screen.getByLabelText('Tìm tài liệu'), { target: { value: 'chương 2' } });
    expect(list.getAllByRole('button').map((button) => button.textContent)).toEqual(['Chương 2.pdf']);
    expect(listDocuments).toHaveBeenCalledWith('BAS1122', expect.anything());
  });

  it('mở tài liệu thì hiện tóm tắt, chia từng đợt khi có nhiều phần', async () => {
    fetchDocumentSummary.mockResolvedValue({ sections: sections(25) });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    expect(await screen.findByText('Nội dung phần 1')).toBeInTheDocument();
    expect(fetchDocumentSummary).toHaveBeenCalledWith(1, expect.anything());
    expect(screen.queryByText('Nội dung phần 21')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm 5 phần' }));
    expect(screen.getByText('Nội dung phần 25')).toBeInTheDocument();
  });

  it('báo chưa có tóm tắt hoặc chưa có mindmap thay vì để trống', async () => {
    fetchDocumentSummary.mockResolvedValue({ sections: [] });
    render(<MaterialsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Chương 1.pdf' }));
    expect(await screen.findByText('Tài liệu này chưa có tóm tắt.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Bản đồ tư duy/ }));
    expect(await screen.findByText('Giảng viên chưa tạo bản đồ tư duy cho tài liệu này.')).toBeInTheDocument();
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
  });
});
