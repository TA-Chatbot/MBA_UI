import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../pages/Navbar', () => ({ default: () => null }));
vi.mock('../pages/Footer', () => ({ default: () => null }));
vi.mock('../hooks/useAgentWorkspaces', () => ({
  default: () => ({ workspaces: [{ id: 'BAS1122', name: 'Tư tưởng Hồ Chí Minh' }], loading: false, error: '' }),
}));

vi.mock('../utils/excelExport', () => ({ downloadXlsx: vi.fn() }));

import TeacherDebateGradingPage from '../pages/TeacherDebateGradingPage';
import { downloadXlsx } from '../utils/excelExport';
import { API_ENDPOINTS } from '../config/api';

const SESSIONS = [
  { id: 's1', student: 'student1', finished: true, rounds: 2, ai_score: 72, ai_turn_scores: [60, 80], teacher_score: null, created_at: '2026-12-01T08:00:00' },
];
const DETAIL = {
  ...SESSIONS[0],
  transcript: [
    { round: 1, question: 'Câu hỏi một?', answer: 'Trả lời một', ai_score: 60 },
    { round: 2, question: 'Câu hỏi hai?', answer: null, ai_score: null },
    { round: 3, question: null, answer: 'Trả lời ba', ai_score: 40 },
  ],
  ai_evaluation: { score: 72, feedback: 'Khá' },
  teacher_grade: null,
};

function mockApi(gradeResponse = { ok: true, json: async () => ({ score: 85, comment: 'Tốt', graded_by: 'teacher1' }) }) {
  global.fetch = vi.fn(async (url, options = {}) => {
    if (options.method === 'PUT') return gradeResponse;
    if (url === API_ENDPOINTS.TEACHER_DEBATE_SESSION('s1')) return { ok: true, json: async () => DETAIL };
    return { ok: true, json: async () => ({ sessions: SESSIONS }) };
  });
}

async function openSession(user) {
  render(<TeacherDebateGradingPage />);
  await user.click(await screen.findByRole('button', { name: /student1/ }));
  await screen.findByText('Câu hỏi một?');
}

describe('TeacherDebateGradingPage', () => {
  beforeEach(() => localStorage.setItem('access_token', 'tok'));

  it('lists the sessions of the selected course with AI and teacher scores', async () => {
    mockApi();
    render(<TeacherDebateGradingPage />);
    const row = await screen.findByRole('button', { name: /student1/ });
    expect(row).toHaveTextContent('72');
    expect(row).toHaveTextContent('Chưa chấm');
    expect(global.fetch.mock.calls[0][0]).toBe(API_ENDPOINTS.TEACHER_DEBATE_SESSIONS('BAS1122'));
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
  });

  it('shows the transcript, marking a question the student did not answer', async () => {
    mockApi();
    const user = userEvent.setup();
    await openSession(user);
    expect(screen.getByText('Trả lời một')).toBeInTheDocument();
    expect(screen.getByText('Câu hỏi hai?')).toBeInTheDocument();
    expect(screen.getByText('Sinh viên chưa trả lời')).toBeInTheDocument();
    // An answer whose question was not recorded is still shown.
    expect(screen.getByText('Trả lời ba')).toBeInTheDocument();
    expect(screen.getByText('Không ghi nhận câu hỏi của lượt này')).toBeInTheDocument();
  });

  it('saves a grade between 0 and 100 and shows it in the list', async () => {
    mockApi();
    const user = userEvent.setup();
    await openSession(user);
    await user.type(screen.getByLabelText('Điểm của giảng viên (0–100)'), '85');
    await user.type(screen.getByLabelText('Nhận xét'), 'Tốt');
    await user.click(screen.getByRole('button', { name: 'Lưu điểm' }));
    await waitFor(() => expect(global.fetch.mock.calls.some(([, o]) => o?.method === 'PUT')).toBe(true));
    const [url, options] = global.fetch.mock.calls.find(([, o]) => o?.method === 'PUT');
    expect(url).toBe(API_ENDPOINTS.TEACHER_DEBATE_GRADE('s1'));
    expect(JSON.parse(options.body)).toEqual({ score: 85, comment: 'Tốt' });
    expect(await screen.findByText('Đã lưu điểm.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /student1/ })).toHaveTextContent('85');
  });

  it('refuses a grade outside 0–100 without calling the server', async () => {
    mockApi();
    const user = userEvent.setup();
    await openSession(user);
    await user.type(screen.getByLabelText('Điểm của giảng viên (0–100)'), '120');
    await user.click(screen.getByRole('button', { name: 'Lưu điểm' }));
    expect(await screen.findByText('Điểm phải là số nguyên từ 0 đến 100.')).toBeInTheDocument();
    expect(global.fetch.mock.calls.some(([, o]) => o?.method === 'PUT')).toBe(false);
  });

  it('exports the listed sessions with AI and teacher scores', async () => {
    mockApi();
    const user = userEvent.setup();
    render(<TeacherDebateGradingPage />);
    await screen.findByRole('button', { name: /student1/ });
    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    await waitFor(() => expect(downloadXlsx).toHaveBeenCalled());
    const options = downloadXlsx.mock.calls[0][0];
    expect(options.headers).toEqual(['STT', 'Sinh viên', 'Thời gian', 'Số lượt', 'Trạng thái', 'Điểm AI', 'Điểm AI từng lượt', 'Điểm giảng viên']);
    expect(options.rows).toEqual([[1, 'student1', expect.any(String), 2, 'Đã kết thúc', 72, '60; 80', '']]);
    expect(options.filename).toMatch(/^Diem_debate_BAS1122.*\.xlsx$/);
  });

  it('shows the server message when saving fails', async () => {
    mockApi({ ok: false, json: async () => ({ detail: 'Bạn không có quyền với môn học này' }) });
    const user = userEvent.setup();
    await openSession(user);
    await user.type(screen.getByLabelText('Điểm của giảng viên (0–100)'), '50');
    await user.click(screen.getByRole('button', { name: 'Lưu điểm' }));
    expect(await screen.findByText('Bạn không có quyền với môn học này')).toBeInTheDocument();
  });

  it('says it is loading instead of "no sessions" before the list arrives', async () => {
    let release;
    global.fetch = vi.fn(() => new Promise((resolve) => { release = () => resolve({ ok: true, json: async () => ({ sessions: [] }) }); }));
    render(<TeacherDebateGradingPage />);
    expect(await screen.findByText('Đang tải danh sách phiên debate…')).toBeInTheDocument();
    expect(screen.queryByText('Môn học này chưa có phiên debate nào.')).not.toBeInTheDocument();
    release();
    expect(await screen.findByText('Môn học này chưa có phiên debate nào.')).toBeInTheDocument();
  });

  it('marks the open session for assistive technology', async () => {
    mockApi();
    const user = userEvent.setup();
    await openSession(user);
    expect(screen.getByRole('button', { name: /student1/ })).toHaveAttribute('aria-current', 'true');
  });

  it('explains a rejected grade using the server validation message', async () => {
    mockApi({ ok: false, json: async () => ({ detail: [{ msg: 'Input should be less than or equal to 100' }] }) });
    const user = userEvent.setup();
    await openSession(user);
    await user.type(screen.getByLabelText('Điểm của giảng viên (0–100)'), '50');
    await user.click(screen.getByRole('button', { name: 'Lưu điểm' }));
    expect(await screen.findByText(/Input should be less than or equal to 100/)).toBeInTheDocument();
  });

  it('ignores a slow answer for a session the teacher has already left', async () => {
    const second = { ...SESSIONS[0], id: 's2', student: 'student2' };
    const pending = {};
    global.fetch = vi.fn((url) => {
      if (url === API_ENDPOINTS.TEACHER_DEBATE_SESSION('s1')) return new Promise((resolve) => { pending.s1 = resolve; });
      if (url === API_ENDPOINTS.TEACHER_DEBATE_SESSION('s2')) {
        return Promise.resolve({ ok: true, json: async () => ({ ...DETAIL, id: 's2', student: 'student2', transcript: [{ round: 1, question: 'Câu của phiên hai?', answer: 'x', ai_score: 1 }] }) });
      }
      return Promise.resolve({ ok: true, json: async () => ({ sessions: [SESSIONS[0], second] }) });
    });
    const user = userEvent.setup();
    render(<TeacherDebateGradingPage />);
    await user.click(await screen.findByRole('button', { name: /student1/ }));
    await user.click(screen.getByRole('button', { name: /student2/ }));
    expect(await screen.findByText('Câu của phiên hai?')).toBeInTheDocument();
    pending.s1({ ok: true, json: async () => DETAIL });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByText('Câu của phiên hai?')).toBeInTheDocument();
    expect(screen.queryByText('Câu hỏi một?')).not.toBeInTheDocument();
  });
});
