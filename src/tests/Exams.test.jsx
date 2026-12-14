import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ManageExams from '../pages/ManageExams';
import ExamSubmissions from '../components/ExamSubmissions';
import { ExamInbox, StudentExam } from '../pages/StudentExams';

vi.mock('../pages/Navbar', () => ({ default: () => null }));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(() => vi.unstubAllGlobals());

const routerOptions = { v7_startTransition: true, v7_relativeSplatPath: true };
const response = (data, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status });
const details = {
  id: 'sample', title: 'Phân tích web giữa kỳ', course_name: 'Phân tích web', class_name: 'CLC K48A', teacher_name: 'Giảng viên A',
  opens_at: '2026-12-18T03:30:00Z', closes_at: '2026-12-20T03:30:00Z', duration_minutes: 90, num_questions: 2,
  server_now: '2026-12-18T04:00:00Z', status: 'open', single_attempt: true, unread: true,
};

const openCreate = async () => {
  const create = await screen.findByRole('button', { name: 'Tạo bài kiểm tra' });
  await waitFor(() => expect(create).toBeEnabled());
  fireEvent.click(create);
};

it('tạo và xem bộ đề trước khi giao bài', async () => {
  const request = vi.fn(async (url, init) => {
    const path = String(url);
    if (path.endsWith('/options')) return response({ courses: [{ topic: 'WEB', name: 'Phân tích web' }] });
    if (path.includes('/options?topic=')) return response({ classes: [{ id: 'CLC K48A', name: 'CLC K48A', students: 23 }], question_count: 40,
      chapters: [{ value: '1', label: 'Chương 1', count: 35 }, { value: '2', label: 'Chương 2', count: 5 }] });
    if (path.endsWith('/preview') || path.endsWith('/prepare')) return response({ ...JSON.parse(request.mock.calls.find(([p, args]) => p.endsWith('/teacher/exams') && args.method === 'POST')[1].body), id: 'sample', status: 'draft', prepared: path.endsWith('/prepare'), questions: [{ text: 'Câu đã chọn', choices: ['Một', 'Hai'], correct: 1 }] });
    if (init.method === 'PUT') return response({ ...JSON.parse(init.body), id: 'sample', status: 'draft' });
    if (init.method === 'POST') return response({ ...JSON.parse(init.body), id: 'sample', status: 'draft' }, 201);
    return response([]);
  });
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  await openCreate();
  fireEvent.change(await screen.findByLabelText(/Tên bài kiểm tra/), { target: { value: details.title } });
  fireEvent.change(screen.getByLabelText(/Môn học/), { target: { value: 'WEB' } });
  fireEvent.click(screen.getByText('Chọn lớp áp dụng'));
  fireEvent.click(await screen.findByRole('checkbox', { name: /CLC K48A/ }));
  await screen.findByText('Toàn bộ ngân hàng');
  fireEvent.click(screen.getByText('Toàn bộ ngân hàng'));
  fireEvent.click(screen.getByRole('checkbox', { name: /Chương 1/ }));
  expect(screen.getByRole('button', { name: 'Tạo bộ đề' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Xem bộ đề' }));
  const modal = await screen.findByRole('dialog', { name: 'Chi tiết bộ đề' });
  expect(within(modal).getByText('Câu đã chọn')).toBeInTheDocument();
  expect(within(modal).getByText('Đáp án đúng')).toBeInTheDocument();
  fireEvent.click(within(modal).getByRole('button', { name: 'Đóng cửa sổ' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tạo bộ đề' }));
  expect(await screen.findByText('Đã tạo bộ đề. Bạn có thể giao bài cho lớp.')).toBeInTheDocument();
  const draft = request.mock.calls.find(([, init]) => init.method === 'POST' && init.body);
  expect(JSON.parse(draft[1].body)).toMatchObject({ chapters: ['1'], single_attempt: true });
});

it('lưu bản nháp với câu hỏi tải từ Excel và câu hỏi nhập tay', async () => {
  const request = vi.fn(async (url, init) => {
    const path = String(url);
    if (path.endsWith('/options')) return response({ courses: [{ topic: 'WEB', name: 'Phân tích web' }] });
    if (path.includes('/options?topic=')) return response({ classes: [], question_count: 0, chapters: [] });
    if (path.endsWith('/questions/upload')) {
      expect(init.body.get('file').name).toBe('de-kiem-tra.xlsx');
      return response({ questions: [{ text: 'Câu Excel', choices: ['Một', 'Hai'], correct: 1 }] });
    }
    if (init.method === 'POST') return response({ ...JSON.parse(init.body), id: 'sample', status: 'draft' }, 201);
    return response([]);
  });
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  await openCreate();
  fireEvent.change(await screen.findByLabelText(/Tên bài kiểm tra/), { target: { value: 'Đề tự soạn' } });
  fireEvent.change(screen.getByLabelText(/Môn học/), { target: { value: 'WEB' } });
  expect(await screen.findByText('Ngân hàng hiện chưa chia chương cho bộ đề.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Nguồn câu hỏi/), { target: { value: 'custom' } });
  fireEvent.change(screen.getByLabelText(/Tải tệp Excel lên/), { target: { files: [new File(['xlsx'], 'de-kiem-tra.xlsx')] } });
  expect(await screen.findByText('Đã thêm 1 câu hỏi từ tệp Excel.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Thêm câu hỏi bằng tay' }));
  const manual = within(screen.getByRole('group', { name: 'Câu 2', exact: true }));
  fireEvent.change(manual.getByLabelText('Nội dung câu hỏi'), { target: { value: 'Câu nhập tay' } });
  fireEvent.change(manual.getByLabelText('Lựa chọn A'), { target: { value: 'Một' } });
  fireEvent.change(manual.getByLabelText('Lựa chọn B'), { target: { value: 'Hai' } });
  fireEvent.click(manual.getByRole('radio', { name: /Chọn A là đáp án đúng/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
  expect(await screen.findByText('Đã lưu bản nháp.')).toBeInTheDocument();
  const draft = request.mock.calls.find(([url, init]) => String(url).endsWith('/teacher/exams') && init.method === 'POST');
  expect(JSON.parse(draft[1].body)).toMatchObject({ source: 'custom', num_questions: 2,
    custom_questions: [{ text: 'Câu Excel', correct: 1 }, { text: 'Câu nhập tay', correct: 0 }] });
});

it('sửa giờ đóng bài đã giao và giữ nguyên giờ mở khi có lượt làm', async () => {
  const exam = { ...details, opens_at: '2099-12-18T03:30:00Z', closes_at: '2099-12-20T03:30:00Z', status: 'published', opening_locked: true };
  const request = vi.fn(async (url, init) => {
    if (String(url).endsWith('/options')) return response({ courses: [] });
    if (String(url).endsWith('/schedule')) return response({ ...exam, ...JSON.parse(init.body) });
    return response([exam]);
  });
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Sửa lịch làm bài' }));
  expect(screen.getByLabelText('Thời gian mở bài')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Thời gian đóng bài'), { target: { value: '2099-12-20T11:30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu lịch làm bài' }));
  expect(await screen.findByText('Đã cập nhật lịch làm bài.')).toBeInTheDocument();
  const [, update] = request.mock.calls.find(([url]) => String(url).endsWith('/schedule'));
  expect(JSON.parse(update.body)).toEqual({ closes_at: '2099-12-20T04:30:00.000Z' });
});

it('mở từ thông báo, lưu câu trả lời và giữ khóa kết quả sau khi nộp', async () => {
  let submitted = false;
  const request = vi.fn(async (url, init) => {
    const path = String(url);
    if (path.endsWith('/student/exams')) return response([details]);
    if (path.endsWith('/read') || path.endsWith('/answer')) return response(null, 204);
    if (path.endsWith('/start')) return response({ number: 1, server_now: details.server_now, expires_at: '2026-12-18T05:30:00Z', answers: {},
      questions: [{ text: 'GA4 là gì?', choices: ['A giả định', 'B giả định'] }, { text: 'Câu tiếp theo?', choices: ['Một', 'Hai'] }] });
    if (path.endsWith('/submit')) { submitted = true; return response({ submitted_at: details.server_now }); }
    return response({ ...details, status: submitted ? 'submitted' : 'open' });
  });
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions} initialEntries={['/notifications']}><Routes>
    <Route path="/notifications" element={<ExamInbox />} /><Route path="/exams/:examId" element={<StudentExam />} />
  </Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole('link', { name: 'Vào làm bài' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Vào làm bài' }));
  const option = await screen.findByRole('radio', { name: /A giả định/ });
  fireEvent.click(option);
  await waitFor(() => expect(option).toBeChecked());
  const question = within(screen.getByRole('group', { name: 'GA4 là gì?' }));
  expect(question.getAllByRole('radio')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Nộp bài', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận nộp' }));
  expect(await screen.findByText('Đã nộp bài kiểm tra.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Xem kết quả' })).toBeNull();
  expect(request.mock.calls.some(([url]) => String(url).endsWith('/read'))).toBe(true);
});

it('hiển thị đầy đủ từng bài được giao cùng nút vào bài tương ứng', async () => {
  const exams = [
    { ...details, id: 'first', title: 'Bài thứ nhất', status: 'open' },
    { ...details, id: 'second', title: 'Bài thứ hai', status: 'open' },
    { ...details, id: 'third', title: 'Bài đang làm', status: 'in_progress' },
    { ...details, id: 'fourth', title: 'Bài chưa mở', status: 'scheduled' },
  ];
  vi.stubGlobal('fetch', vi.fn(async () => response(exams)));
  render(<MemoryRouter future={routerOptions}><ExamInbox /></MemoryRouter>);
  expect(await screen.findByText('4 bài kiểm tra · 4 bài mới')).toBeInTheDocument();
  for (const exam of exams) {
    const card = screen.getByRole('heading', { name: exam.title }).closest('article');
    const link = within(card).getByRole('link');
    expect(link).toHaveAttribute('href', `/exams/${exam.id}`);
    expect(link).toHaveTextContent(exam.status === 'open' ? 'Vào làm bài' : exam.status === 'in_progress' ? 'Tiếp tục làm bài' : 'Xem bài kiểm tra');
  }
});

it('chỉ chia sẻ bộ đề khi giảng viên bấm nút', async () => {
  const exam = { ...details, topic: 'WEB', status: 'draft', shared_at: null };
  const request = vi.fn(async (url, init) => {
    if (String(url).endsWith('/options')) return response({ courses: [] });
    if (String(url).endsWith('/share')) return response({ exam: { ...exam, shared_at: '2026-12-18T03:30:00Z' }, recipient_count: 2, created_count: 2 });
    return response([exam]);
  });
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  const share = await screen.findByRole('button', { name: 'Chia sẻ đề' });
  expect(request.mock.calls.some(([url]) => String(url).endsWith('/share'))).toBe(false);
  fireEvent.click(share);
  expect(screen.getByText(/Tất cả giảng viên khác được phân dạy môn Phân tích web trong học kỳ này/)).toBeInTheDocument();
  expect(request.mock.calls.some(([url]) => String(url).endsWith('/share'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
  expect(request.mock.calls.some(([url]) => String(url).endsWith('/share'))).toBe(false);
  fireEvent.click(share);
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận chia sẻ' }));
  expect(await screen.findByText('Đã gửi bản nháp riêng cho 2 giảng viên cùng môn.')).toBeInTheDocument();
  expect(screen.getByText('Đã chia sẻ')).toBeInTheDocument();
  expect(request.mock.calls.find(([url]) => String(url).endsWith('/share'))[1].method).toBe('POST');
});

it('lọc bảng điểm theo lớp và xem câu sai của lượt đã chốt', async () => {
  const exam = { ...details, topic: 'WEB', status: 'published' };
  const students = [
    { username: 'sv1', name: 'Sinh viên A', class_name: 'CLC K48A', attempts: 2, graded_attempt: 1, submitted_at: null, score: 4.5, wrong_count: 1, skipped_count: 1 },
    { username: 'sv2', name: 'Sinh viên B', class_name: 'CLC K48B', attempts: 0, graded_attempt: null, score: null },
  ];
  const request = vi.fn(async (url) => {
    const path = String(url);
    if (path.endsWith('/options')) return response({ courses: [] });
    if (path.endsWith('/submissions')) return response({ exam, released: false, students });
    if (path.includes('/submission-detail')) return response({ number: 1, attempts: [1], score: 4.5, correct: 1, total: 3, submitted_at: exam.opens_at,
      missed_questions: [{ number: 1, text: 'Phân tích dữ liệu?', answer: 'B', correct_answer: 'A' },
        { number: 3, text: 'Đọc báo cáo?', answer: null, correct_answer: 'C' }] });
    return response([exam]);
  });
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Xem bài nộp' }));
  expect(await screen.findByRole('dialog', { name: 'Bài nộp của sinh viên' })).toBeInTheDocument();
  fireEvent.change(await screen.findByLabelText('Lọc theo lớp'), { target: { value: 'CLC K48A' } });
  expect(screen.queryByText('Sinh viên B')).not.toBeInTheDocument();
  expect(screen.getByText('4,5')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Xem bài làm của Sinh viên A' }));
  expect(await screen.findByText('Câu 1. Phân tích dữ liệu?')).toBeInTheDocument();
  expect(screen.getByText('Sinh viên bỏ trống câu này.')).toBeInTheDocument();
  expect(request.mock.calls.some(([url]) => String(url).includes('submission-detail?username=sv1'))).toBe(true);
});

it('giao lại bộ đề đã tạo cho một lớp với lịch riêng', async () => {
  const exam = { ...details, topic: 'WEB', status: 'draft', prepared: true, classes: ['L2'] };
  const request = vi.fn(async (url, init) => {
    const path = String(url);
    if (path.endsWith('/options')) return response({ courses: [] });
    if (path.includes('/options?topic=')) return response({ classes: [{ id: 'L2', name: 'Lớp mới', students: 12 }] });
    if (path.endsWith('/assign')) return response({ ...exam, id: 'assignment', status: 'published', student_count: 12 });
    return response([exam]);
  });
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Giao bài cho lớp' }));
  expect(screen.getByRole('dialog', { name: 'Giao bài cho lớp' })).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Giao bài cho lớp' })).getByRole('button', { name: 'Đóng cửa sổ' }));
  expect(screen.queryByRole('dialog', { name: 'Giao bài cho lớp' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Giao bài cho lớp' }));
  expect(await screen.findByRole('checkbox', { name: /Lớp mới/ })).toBeChecked();
  fireEvent.change(screen.getByLabelText(/Thời gian mở/), { target: { value: '2099-12-18T10:30' } });
  fireEvent.change(screen.getByLabelText(/Thời gian đóng/), { target: { value: '2099-12-20T10:30' } });
  fireEvent.click(within(screen.getByRole('form', { name: 'Giao bài cho lớp' })).getByRole('button', { name: 'Giao bài cho lớp' }));
  expect(await screen.findByText('Đã giao bài cho 12 sinh viên trong học kỳ hiện tại.')).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Giao bài cho lớp' })).not.toBeInTheDocument();
  const [, init] = request.mock.calls.find(([url]) => String(url).endsWith('/assign'));
  expect(JSON.parse(init.body)).toMatchObject({ classes: ['L2'], opens_at: '2099-12-18T03:30:00.000Z' });
});

it('sao chép đề đã giao, giữ câu hỏi và yêu cầu chọn lại lớp', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const exam = { ...details, topic: 'WEB', status: 'published', classes: ['L1'], duration_minutes: 90 };
  const request = vi.fn(async (url) => {
    const path = String(url);
    if (path.endsWith('/options')) return response({ courses: [{ topic: 'WEB', name: 'Phân tích web' }] });
    if (path.includes('/options?topic=')) return response({ classes: [{ id: 'L2', name: 'Lớp mới', students: 5 }], question_count: 10, chapters: [] });
    if (path.endsWith('/questions')) return response({ ...exam, questions: [{ text: 'Nội dung gốc', choices: ['Một', 'Hai'], correct: 1 }] });
    return response([exam]);
  });
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  expect(await screen.findByRole('cell', { name: 'L1' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Giao bài cho lớp' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sao chép và chỉnh sửa đề này' }));
  expect(await screen.findByDisplayValue('Nội dung gốc')).toBeInTheDocument();
  expect(screen.getByText('Chọn lớp áp dụng')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Tạo bộ đề' })).toBeDisabled();
});

it('xác nhận trước khi xóa và giữ dữ liệu nếu chọn hủy', async () => {
  const exam = { ...details, topic: 'WEB', status: 'published', classes: ['L1'] };
  let deleted = false;
  const request = vi.fn(async (url, init) => {
    if (String(url).endsWith('/options')) return response({ courses: [] });
    if (init.method === 'DELETE') { deleted = true; return response(null, 204); }
    return response(deleted ? [] : [exam]);
  });
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  const remove = await screen.findByRole('button', { name: 'Xóa bộ đề Phân tích web giữa kỳ' });
  fireEvent.click(remove);
  let dialog = screen.getByRole('dialog', { name: 'Xóa bộ đề?' });
  expect(within(dialog).getByText(/sinh viên sẽ không thể tiếp tục truy cập bài làm/)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy' }));
  expect(request.mock.calls.some(([, init]) => init.method === 'DELETE')).toBe(false);
  fireEvent.click(remove);
  dialog = screen.getByRole('dialog', { name: 'Xóa bộ đề?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận xóa' }));
  expect(await screen.findByText('Đã xóa bộ đề.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Xóa bộ đề Phân tích web giữa kỳ' })).not.toBeInTheDocument();
});

it('gộp lần giao vào khung bộ đề và giữ đủ thao tác', async () => {
  const parent = { ...details, id: 'bank', title: 'Đề gốc', topic: 'WEB', status: 'draft', prepared: true, classes: ['__unclassified__'], assigned_classes: ['__unclassified__'] };
  const delivery = { ...details, id: 'delivery', title: 'Đề gốc', topic: 'WEB', status: 'published', assignment_of: 'bank', classes: ['__unclassified__'] };
  const request = vi.fn(async (url) => String(url).endsWith('/options') ? response({ courses: [] }) : response([delivery, parent]));
  vi.stubGlobal('fetch', request);
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  expect(await screen.findByText('Đề gốc')).toBeInTheDocument();
  const list = screen.getByRole('heading', { name: 'Bài kiểm tra của tôi' }).closest('section');
  expect(within(list).getAllByRole('rowheader')).toHaveLength(1);
  expect(within(list).getByRole('cell', { name: 'Lớp chung' })).toBeInTheDocument();
  expect(within(list).getByRole('button', { name: 'Xem bài nộp' })).toBeInTheDocument();
  expect(within(list).getByRole('button', { name: 'Xem bộ đề' })).toBeInTheDocument();
  expect(within(list).getByRole('button', { name: 'Sao chép và chỉnh sửa đề này' })).toBeInTheDocument();
  expect(within(list).getByRole('button', { name: 'Chia sẻ đề' })).toBeInTheDocument();
  expect(within(list).queryByRole('button', { name: /Xóa lần giao/ })).not.toBeInTheDocument();
  expect(within(list).getByRole('button', { name: 'Xóa bộ đề Đề gốc' })).toBeInTheDocument();
});

it('các bộ đề đã giao có cùng các thao tác dù được tạo theo cách nào', async () => {
  const dates = { opens_at: '2099-12-18T03:30:00Z', closes_at: '2099-12-20T03:30:00Z' };
  const parent = { ...details, ...dates, id: 'bank', title: 'Đề mới', topic: 'WEB', status: 'draft', prepared: true, classes: ['L1'], assigned_classes: ['L1'] };
  const delivery = { ...details, ...dates, id: 'delivery', title: 'Đề mới', topic: 'WEB', status: 'published', assignment_of: 'bank', classes: ['L1'] };
  const old = { ...details, ...dates, id: 'old', title: 'Đề cũ', topic: 'WEB', status: 'published', classes: ['L1'] };
  vi.stubGlobal('fetch', vi.fn(async (url) => String(url).endsWith('/options') ? response({ courses: [] }) : response([delivery, parent, old])));
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  await screen.findByText('Đề mới');
  const list = screen.getByRole('heading', { name: 'Bài kiểm tra của tôi' }).closest('section');
  const actions = (title) => within(within(list).getByRole('button', { name: `Xóa bộ đề ${title}` }).closest('tr'))
    .getAllByRole('button').map((button) => button.getAttribute('aria-label').replace(title, ''));
  expect(actions('Đề mới')).toEqual(actions('Đề cũ'));
  expect(actions('Đề mới')).toEqual(['Xem bộ đề', 'Xem bài nộp', 'Sửa lịch làm bài', 'Sao chép và chỉnh sửa đề này', 'Chia sẻ đề', 'Xóa bộ đề ']);
});

it('hiện người tạo và từng lần giao mà không cần mở thêm', async () => {
  const parent = { ...details, id: 'bank', title: 'Đề gốc', teacher_name: 'Cô Lan', topic: 'WEB', status: 'draft', prepared: true, classes: ['L1', 'L2'], assigned_classes: ['L1', 'L2'] };
  const delivery = (id, name) => ({ ...parent, id, status: 'published', assignment_of: 'bank', classes: [name], assigned_classes: undefined,
    opens_at: '2099-12-18T03:30:00Z', closes_at: '2099-12-20T03:30:00Z', student_count: 5, completed_count: 2, in_progress_count: 1 });
  vi.stubGlobal('fetch', vi.fn(async (url) => String(url).endsWith('/options') ? response({ courses: [] }) : response([delivery('a', 'L1'), delivery('b', 'L2'), parent])));
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  expect(await screen.findByText('Người tạo: Cô Lan')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Xem bài nộp' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: 'Sửa lịch làm bài' })).toHaveLength(2);
  expect(screen.getAllByRole('cell', { name: '3 / 5' })).toHaveLength(2);
});

it('hiển thị số liệu tham gia và lọc theo tab', async () => {
  const published = { ...details, id: 'p', title: 'Đang mở', topic: 'WEB', status: 'published', classes: ['L1'], opens_at: '2020-01-01T00:00:00Z',
    closes_at: '2099-12-20T03:30:00Z', student_count: 10, completed_count: 6, in_progress_count: 1 };
  const draft = { ...details, id: 'd', title: 'Chưa giao', topic: 'WEB', status: 'draft', classes: [], student_count: 0 };
  vi.stubGlobal('fetch', vi.fn(async (url) => String(url).endsWith('/options') ? response({ courses: [] }) : response([published, draft])));
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  expect(await screen.findByText('7 / 10')).toBeInTheDocument();
  expect(screen.getByText('(60%)')).toBeInTheDocument();
  expect(screen.getByText('(30%)')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Nháp (1)' }));
  expect(screen.getByRole('rowheader', { name: /Chưa giao/ })).toBeInTheDocument();
  expect(screen.queryByRole('rowheader', { name: /Đang mở/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Tìm kiếm bài kiểm tra'), { target: { value: 'không có' } });
  expect(screen.getByText('Không có bài kiểm tra phù hợp bộ lọc.')).toBeInTheDocument();
});

it('xếp bài nộp theo thứ tự đã nộp, đang làm, chưa làm', () => {
  const student = (name, attempts, submitted_at) => ({ username: name, name, class_name: 'L1', attempts, submitted_at });
  const students = [student('Chưa', 0, null), student('Đang', 1, null), student('Nộp', 1, '2026-12-18T03:30:00Z')];
  render(<ExamSubmissions report={{ exam: { id: 'x' }, students }} onRefresh={() => {}} />);
  expect(screen.getAllByRole('rowheader').map((cell) => cell.firstChild.textContent)).toEqual(['Nộp', 'Đang', 'Chưa']);
});

it('mở bài làm đầy đủ của sinh viên trong cửa sổ riêng và chỉ đóng cửa sổ đó', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => response({ number: 1, attempts: [1], correct: 1, total: 2, score: 5, submitted_at: '2026-12-18T03:30:00Z',
    missed_questions: [], questions: [{ text: 'Câu một', choices: ['Đúng', 'Sai'], correct: 0, answer: 0 }, { text: 'Câu hai', choices: ['Ba', 'Bốn'], correct: 0, answer: 1 }] })));
  const students = [{ username: 'sv1', name: 'Sinh viên A', class_name: 'L1', attempts: 1, graded_attempt: 1, submitted_at: '2026-12-18T03:30:00Z', score: 5 }];
  render(<ExamSubmissions report={{ exam: { id: 'x' }, students }} onRefresh={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Xem bài làm của Sinh viên A' }));
  const modal = screen.getByRole('dialog', { name: 'Bài làm của Sinh viên A' });
  expect(await within(modal).findByText('Câu một')).toBeInTheDocument();
  expect(within(modal).getByText('Sinh viên chọn · Đúng')).toBeInTheDocument();
  expect(within(modal).getByText('Sinh viên chọn · Sai')).toBeInTheDocument();
  fireEvent.click(within(modal).getByRole('button', { name: 'Đóng cửa sổ' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('rowheader')).toBeInTheDocument();
});

it('tách đề tự tạo với đề được giảng viên khác chia sẻ', async () => {
  const mine = { ...details, id: 'mine', title: 'Đề của tôi', topic: 'WEB', status: 'draft', shared_by: null };
  const received = { ...details, id: 'got', title: 'Đề được gửi', topic: 'WEB', status: 'draft', shared_by: 'Cô Lan' };
  vi.stubGlobal('fetch', vi.fn(async (url) => String(url).endsWith('/options') ? response({ courses: [] }) : response([mine, received])));
  render(<MemoryRouter future={routerOptions}><ManageExams /></MemoryRouter>);
  const titles = () => screen.getAllByRole('rowheader').map((cell) => cell.firstChild.textContent);
  fireEvent.click(await screen.findByRole('button', { name: 'Được chia sẻ (1)' }));
  expect(titles()).toEqual(['Đề được gửi']);
  expect(screen.getByRole('button', { name: 'Tất cả (1)' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Tôi tạo (1)' }));
  expect(titles()).toEqual(['Đề của tôi']);
  fireEvent.click(screen.getByRole('button', { name: 'Mọi đề (2)' }));
  expect(titles()).toHaveLength(2);
});
