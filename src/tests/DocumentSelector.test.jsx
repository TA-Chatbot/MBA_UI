import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DocumentSelector from '../components/DocumentSelector';
import { API_ENDPOINTS } from '../config/api';

// Documents are chosen by the numeric id the agent service assigns, never by file name:
// the same id is what jobs filter on and what citations link to.
const FILES = [
  { id: 2, filename: '20260719_013852_Giao trinh chuyen.pdf', original_filename: 'Giao trinh chuyen.pdf', file_type: '.pdf', status: 'indexed' },
  { id: 1, filename: 'Bai giang.docx', original_filename: 'Bai giang.docx', file_type: '.docx', status: 'indexed' },
];

function mockFetch(response) {
  global.fetch = vi.fn().mockResolvedValue(response);
}

describe('DocumentSelector', () => {
  beforeEach(() => localStorage.setItem('access_token', 'tok'));

  it('asks the document registry for the course, with the bearer token', async () => {
    mockFetch({ ok: true, json: async () => ({ files: FILES }) });
    render(<DocumentSelector workspaceId="BAS1122" value={[]} onChange={() => {}} />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe(API_ENDPOINTS.DOCUMENT_OPTIONS('BAS1122'));
    expect(url).toContain('/mba/documents?workspace_id=BAS1122');
    expect(options.headers.Authorization).toBe('Bearer tok');
  });

  it('lists documents by display name and reports the chosen numeric ids', async () => {
    mockFetch({ ok: true, json: async () => ({ files: FILES }) });
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<DocumentSelector workspaceId="BAS1122" value={[]} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /Chọn cụ thể/i }));
    expect(await screen.findByText('Giao trinh chuyen.pdf')).toBeInTheDocument();
    expect(screen.getByText('Bai giang.docx')).toBeInTheDocument();
    expect(screen.queryByText(/20260719_013852_/)).not.toBeInTheDocument();

    await user.click(screen.getByText('Giao trinh chuyen.pdf').closest('label'));
    await user.click(screen.getByRole('button', { name: /Áp dụng/i }));
    expect(onChange).toHaveBeenCalledWith([2]);
  });

  it('shows the error and selects nothing when the list cannot be loaded', async () => {
    mockFetch({ ok: false, json: async () => ({ detail: 'Bạn không có quyền với môn học này' }) });
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<DocumentSelector workspaceId="MAR1314" value={[]} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: /Chọn cụ thể/i }));
    expect(await screen.findByText('Bạn không có quyền với môn học này')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
