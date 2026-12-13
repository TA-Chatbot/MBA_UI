import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PublishActivityButton } from '../components/AgentJobUi';
import { API_ENDPOINTS } from '../config/api';

// An activity goes to the students of the artifact's course. There are no classrooms.
const ARTIFACT = {
  id: 'art-1', module_key: 'discussion_generator', workspace_id: 'BAS1122',
  payload: { title: 'Thảo luận độc lập dân tộc', questions: [{ question: 'Câu 1?' }] },
};

describe('PublishActivityButton', () => {
  beforeEach(() => localStorage.setItem('access_token', 'tok'));

  it('is not offered for artifacts students cannot do', () => {
    const { container } = render(<PublishActivityButton artifact={{ ...ARTIFACT, module_key: 'evidence_audit' }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('publishes to the course of the artifact, with no classroom', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'act-1' }) });
    const onPublished = vi.fn();
    const user = userEvent.setup();
    render(<PublishActivityButton artifact={ARTIFACT} subjectName="Tư tưởng Hồ Chí Minh" onPublished={onPublished} />);

    await user.click(screen.getByRole('button', { name: /Giao cho sinh viên/ }));
    expect(screen.queryByText(/Lớp học/)).not.toBeInTheDocument();
    expect(screen.getByText(/sinh viên của môn Tư tưởng Hồ Chí Minh/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Hướng dẫn cho sinh viên/), 'Làm trước buổi học');
    await user.click(screen.getByRole('button', { name: 'Giao hoạt động' }));

    await waitFor(() => expect(onPublished).toHaveBeenCalledWith({ id: 'act-1' }));
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe(API_ENDPOINTS.LEARNING_ACTIVITIES);
    expect(options.method).toBe('POST');
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({
      artifact_id: 'art-1', activity_type: 'discussion_generator', workspace_id: 'BAS1122',
      subject_name: 'Tư tưởng Hồ Chí Minh', title: 'Thảo luận độc lập dân tộc',
      instructions: 'Làm trước buổi học', lesson_package_id: null, close_at: null,
    });
    expect(body).not.toHaveProperty('classroom_id');
    expect(screen.getByRole('button', { name: /Đã giao/ })).toBeDisabled();
  });

  it('marks only the artifact that was handed out, not the next one shown in its place', async () => {
    // The lesson designer reuses one button while the teacher switches between artifacts.
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'act-1' }) });
    const user = userEvent.setup();
    const { rerender } = render(<PublishActivityButton artifact={ARTIFACT} />);
    await user.click(screen.getByRole('button', { name: /Giao cho sinh viên/ }));
    await user.click(screen.getByRole('button', { name: 'Giao hoạt động' }));
    expect(await screen.findByRole('button', { name: /Đã giao/ })).toBeDisabled();
    rerender(<PublishActivityButton artifact={{ ...ARTIFACT, id: 'art-2', module_key: 'minigame_generator' }} />);
    expect(screen.getByRole('button', { name: /Giao cho sinh viên/ })).toBeEnabled();
    rerender(<PublishActivityButton artifact={ARTIFACT} />);
    expect(screen.getByRole('button', { name: /Đã giao/ })).toBeDisabled();
  });

  it('tells the teacher when this result was already handed out', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false, status: 409, json: async () => ({ detail: 'Kết quả này đã được giao cho sinh viên' }),
    });
    const onError = vi.fn();
    const user = userEvent.setup();
    render(<PublishActivityButton artifact={ARTIFACT} onError={onError} />);
    await user.click(screen.getByRole('button', { name: /Giao cho sinh viên/ }));
    await user.click(screen.getByRole('button', { name: 'Giao hoạt động' }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith('Kết quả này đã được giao cho sinh viên'));
  });
});
