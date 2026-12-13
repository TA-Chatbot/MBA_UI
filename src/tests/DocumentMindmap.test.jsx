import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../services/agentModulesApi', () => ({
  submitProfileJob: vi.fn(),
  waitForJob: vi.fn(),
  getArtifact: vi.fn(),
}));

import DocumentMindmap from '../components/DocumentMindmap';
import { getArtifact, submitProfileJob, waitForJob } from '../services/agentModulesApi';

const artifact = {
  id: 'a1',
  payload: {
    title: 'Sơ đồ Marketing',
    central_topic: 'Marketing',
    nodes: [
      { id: 'n0', parent_id: null, level: 0, label: 'Marketing', description: 'Gốc' },
      { id: 'n1', parent_id: 'n0', level: 1, label: 'Phân khúc', description: 'STP' },
    ],
    evidence: [],
  },
};

describe('DocumentMindmap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('tạo mindmap cho đúng tài liệu và nhớ kết quả', async () => {
    submitProfileJob.mockResolvedValue({ id: 'job1' });
    waitForJob.mockResolvedValue({ status: 'completed', result_payload: { artifact_id: 'a1' } });
    getArtifact.mockResolvedValue(artifact);

    render(<DocumentMindmap documentId={7} workspaceId="ws1" name="Bai 1.pdf" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tạo bản đồ tư duy' }));

    await screen.findByText('Phân khúc');
    const [profile, capability, body] = submitProfileJob.mock.calls[0];
    expect([profile, capability]).toEqual(['ami_creator', 'mindmap_generator']);
    expect(body.workspace_id).toBe('ws1');
    expect(body.input_payload.document_ids).toEqual([7]);
    expect(localStorage.getItem('document-mindmap-7')).toBe('a1');
  });

  it('mở lại thì hiện mindmap đã tạo mà không gọi tạo mới', async () => {
    localStorage.setItem('document-mindmap-7', 'a1');
    getArtifact.mockResolvedValue(artifact);

    render(<DocumentMindmap documentId={7} workspaceId="ws1" name="Bai 1.pdf" onClose={vi.fn()} />);

    await screen.findByText('Phân khúc');
    expect(submitProfileJob).not.toHaveBeenCalled();
  });

  it('báo lỗi khi job thất bại', async () => {
    submitProfileJob.mockResolvedValue({ id: 'job1' });
    waitForJob.mockResolvedValue({ status: 'failed', code: 'knowledge_not_found' });

    render(<DocumentMindmap documentId={7} workspaceId="ws1" name="Bai 1.pdf" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tạo bản đồ tư duy' }));

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });
});
