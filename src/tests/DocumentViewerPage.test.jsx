import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../services/documentApi', () => ({
  fetchDocumentMetadata: vi.fn(),
  fetchDocumentBlob: vi.fn(),
  downloadDocument: vi.fn(),
}));

import DocumentViewerPage from '../pages/DocumentViewerPage';
import { fetchDocumentBlob, fetchDocumentMetadata } from '../services/documentApi';

// Citations and the document picker open /document-viewer/:id. PDFs render in the
// page; Word files are download-only (product decision), never a broken viewer.
function open(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/document-viewer/:documentId" element={<DocumentViewerPage />} /></Routes>
    </MemoryRouter>
  );
}

describe('DocumentViewerPage', () => {
  beforeEach(() => {
    // jsdom's Blob has no text(); browsers do. Test-only polyfill.
    if (!Blob.prototype.text) {
      Blob.prototype.text = function text() {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsText(this);
        });
      };
    }
    global.URL.createObjectURL = vi.fn(() => 'blob:pdf');
    global.URL.revokeObjectURL = vi.fn();
  });

  it('renders a PDF at the cited page under its display name', async () => {
    fetchDocumentMetadata.mockResolvedValue({
      id: 7, filename: '20260718_105355_Giao trinh.pdf', original_filename: 'Giao trinh.pdf',
      media_type: 'application/pdf', preview_supported: true, size_bytes: 2 * 1024 * 1024,
    });
    fetchDocumentBlob.mockResolvedValue(new Blob(['%PDF-1.7 ...'], { type: 'application/pdf' }));
    open('/document-viewer/7?page=3');
    const frame = await screen.findByTitle('Giao trinh.pdf');
    expect(frame.getAttribute('src')).toContain('#page=3');
    expect(screen.getByText('Giao trinh.pdf')).toBeInTheDocument();
    expect(screen.queryByText(/20260718_105355_/)).not.toBeInTheDocument();
  });

  it('offers a download instead of a preview for a Word file', async () => {
    fetchDocumentMetadata.mockResolvedValue({
      id: 8, filename: 'Bai giang.docx', original_filename: 'Bai giang.docx',
      media_type: 'application/octet-stream', preview_supported: false, size_bytes: 10,
    });
    open('/document-viewer/8');
    expect(await screen.findByText(/chưa hỗ trợ xem trực tiếp/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải file gốc' })).toBeInTheDocument();
    expect(fetchDocumentBlob).not.toHaveBeenCalled();
  });

  it('shows the server message when the document cannot be opened', async () => {
    fetchDocumentMetadata.mockRejectedValue(new Error('Bạn không có quyền với môn học này'));
    open('/document-viewer/9');
    expect(await screen.findByText('Bạn không có quyền với môn học này')).toBeInTheDocument();
  });

  it('rejects a non-numeric id without calling the server', async () => {
    open('/document-viewer/abc');
    await waitFor(() => expect(screen.getByText('Mã tài liệu không hợp lệ.')).toBeInTheDocument());
    expect(fetchDocumentMetadata).not.toHaveBeenCalled();
  });
});
