import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../pages/Navbar', () => ({ default: () => null }));
vi.mock('../pages/Footer', () => ({ default: () => null }));
vi.mock('../services/learningActivitiesApi', () => ({
  listStudentActivities: vi.fn(),
  getLearningActivity: vi.fn(),
  submitLearningActivity: vi.fn(),
}));

import LearningActivitiesPage from '../pages/LearningActivitiesPage';
import { getLearningActivity, listStudentActivities, submitLearningActivity } from '../services/learningActivitiesApi';

const LISTED = [
  { id: 'a1', title: 'Thảo luận độc lập dân tộc', activity_type: 'discussion_generator', workspace_id: 'BAS1122',
    subject_name: 'Tư tưởng Hồ Chí Minh', student_status: 'new', submitted: false },
  { id: 'a2', title: 'Minigame phân khúc', activity_type: 'minigame_generator', workspace_id: 'MAR1314',
    subject_name: 'Marketing căn bản', student_status: 'completed', submitted: true },
];
const OPENED = {
  ...LISTED[0],
  content: { questions: [{ question: 'Câu hỏi một?' }, { question: 'Câu hỏi hai?' }] },
};

describe('LearningActivitiesPage', () => {
  beforeEach(() => {
    listStudentActivities.mockResolvedValue(LISTED);
    getLearningActivity.mockResolvedValue(OPENED);
    submitLearningActivity.mockResolvedValue({ id: 's1', score: null });
  });

  it('groups activities by course and has nothing about classrooms', async () => {
    render(<LearningActivitiesPage />);
    expect(await screen.findByRole('heading', { name: 'Tư tưởng Hồ Chí Minh' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Marketing căn bản' })).toBeInTheDocument();
    expect(screen.getByText('Thảo luận độc lập dân tộc')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/lớp/i);
    expect(document.querySelector('a[href*="classes"]')).toBeNull();
    expect(listStudentActivities).toHaveBeenCalledWith();
  });

  it('submits every answer by question index', async () => {
    const user = userEvent.setup();
    render(<LearningActivitiesPage />);
    await user.click((await screen.findAllByRole('button', { name: 'Mở hoạt động' }))[0]);
    expect(await screen.findByText('1. Câu hỏi một?')).toBeInTheDocument();
    const boxes = screen.getAllByPlaceholderText('Nhập câu trả lời của bạn...');
    await user.type(boxes[0], 'Trả lời một');
    await user.type(boxes[1], 'Trả lời hai');
    await user.click(screen.getByRole('button', { name: 'Nộp hoạt động' }));
    await waitFor(() => expect(submitLearningActivity).toHaveBeenCalledWith('a1', [
      { index: 0, value: 'Trả lời một' }, { index: 1, value: 'Trả lời hai' },
    ]));
    expect(await screen.findByText('Đã hoàn thành')).toBeInTheDocument();
  });

  it('does not send a submission with an unanswered question', async () => {
    const user = userEvent.setup();
    render(<LearningActivitiesPage />);
    await user.click((await screen.findAllByRole('button', { name: 'Mở hoạt động' }))[0]);
    await user.type((await screen.findAllByPlaceholderText('Nhập câu trả lời của bạn...'))[0], 'Chỉ một câu');
    await user.click(screen.getByRole('button', { name: 'Nộp hoạt động' }));
    expect(submitLearningActivity).not.toHaveBeenCalled();
  });

  it('shows the server message when the list cannot be loaded', async () => {
    listStudentActivities.mockRejectedValue(new Error('Phiên đăng nhập đã hết hạn'));
    render(<LearningActivitiesPage />);
    expect(await screen.findByText('Phiên đăng nhập đã hết hạn')).toBeInTheDocument();
  });
});
