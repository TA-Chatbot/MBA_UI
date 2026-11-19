import React from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import fixture from '../../components/performance/__fixtures__/report.sample.json';
import AdminPerformance, { TABS } from '../../pages/AdminPerformance';
import {
  fmtInt, presetRange, todayInTz, HIDE_IDS_KEY,
} from '../../components/performance/format';

vi.mock('../../pages/Navbar', () => ({ default: () => <header data-testid="navbar" /> }));
vi.mock('../../pages/Footer', () => ({ default: () => <footer /> }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const clone = (v) => JSON.parse(JSON.stringify(v));

const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const openTab = (label) => fireEvent.click(screen.getByRole('tab', { name: label }));

/** Every tab's section headings are reachable by opening that tab. */
function expectEveryTabRenders() {
  TABS.forEach((tab) => {
    openTab(tab.label);
    expect(screen.getByRole('tab', { name: tab.label })).toHaveAttribute('aria-selected', 'true');
    tab.sections.forEach((title) => {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    });
  });
}

const isReportCall = (call) => String(call[0]).includes('/admin/performance/report');
const reportCalls = () => global.fetch.mock.calls.filter(isReportCall);

/** Routes fetch by URL: report requests take the queued responses in order. */
function mockApi({ reports = [], settings, onPut, traces = [] } = {}) {
  const queue = [...reports];
  const traceQueue = [...traces];
  let last = null;
  global.fetch = vi.fn(async (url, init = {}) => {
    const u = String(url);
    if (u.includes('/admin/performance/report')) {
      const next = queue.length ? queue.shift() : last;
      last = next;
      return typeof next === 'function' ? next(u) : next;
    }
    if (u.includes('/admin/performance/trace/')) {
      return traceQueue.length > 1 ? traceQueue.shift() : traceQueue[0];
    }
    if (u.includes('/admin/performance/settings')) {
      if ((init.method || 'GET') === 'PUT') return onPut ? onPut(JSON.parse(init.body)) : jsonResponse(200, {});
      return jsonResponse(200, settings);
    }
    return jsonResponse(200, {});
  });
}

async function renderWithReport(report = fixture) {
  mockApi({ reports: [jsonResponse(200, report)] });
  render(<AdminPerformance />);
  await screen.findByRole('heading', { level: 2, name: 'Chỉ số chính' });
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
});

beforeEach(() => {
  localStorage.setItem('access_token', 'test-token');
  // setup.js stubs window.location; give it the parts the page reads its tab and range from.
  window.location = { href: '', pathname: '/mini/admin/performance', search: '', hash: '', reload: vi.fn() };
});

describe('AdminPerformance page', () => {
  it('requests the default "7 ngày qua" range with the bearer token', async () => {
    await renderWithReport();
    const [url, init] = reportCalls()[0];
    const { from, to } = presetRange('last7', todayInTz());
    expect(url).toContain(`from=${from}`);
    expect(url).toContain(`to=${to}`);
    expect(url).not.toContain('refresh=1');
    expect(init.headers.Authorization).toBe('Bearer test-token');
  });

  it('opens on the overview and renders every tab from the fixture', async () => {
    await renderWithReport();
    expect(screen.getAllByRole('tab')).toHaveLength(TABS.length);
    expect(screen.getByRole('tab', { name: 'Tổng quan' })).toHaveAttribute('aria-selected', 'true');
    expect(within(screen.getByTestId('kpi-requests')).getByText(fmtInt(fixture.kpis.requests.value))).toBeInTheDocument();
    expectEveryTabRenders();
  });

  it('keeps the tab and range in the URL', async () => {
    const replaceState = vi.spyOn(window.history, 'replaceState');
    await renderWithReport();
    openTab('Chi phí');
    const url = String(replaceState.mock.calls.at(-1)[2]);
    replaceState.mockRestore();
    expect(url.startsWith('/mini/admin/performance?')).toBe(true);
    const params = new URLSearchParams(url.split('?')[1]);
    expect(params.get('tab')).toBe('chi-phi');
    const { from, to } = presetRange('last7', todayInTz());
    expect(params.get('from')).toBe(from);
    expect(params.get('to')).toBe(to);
  });

  it('opens the tab and custom range named in the URL', async () => {
    const { from } = presetRange('last30', todayInTz());
    window.location.search = `?tab=nguoi-dung&from=${from}&to=${from}`;
    mockApi({ reports: [jsonResponse(200, fixture)] });
    render(<AdminPerformance />);
    await screen.findByRole('heading', { level: 2, name: 'Hành vi người dùng' });
    expect(screen.getByRole('tab', { name: 'Người dùng' })).toHaveAttribute('aria-selected', 'true');
    expect(reportCalls()[0][0]).toContain(`from=${from}&to=${from}`);
  });

  it('moves between tabs with the arrow keys', async () => {
    await renderWithReport();
    const first = screen.getByRole('tab', { name: 'Tổng quan' });
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Sử dụng' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Sử dụng' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Dữ liệu' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the error banner on 502 and keeps the previous report after a failed retry', async () => {
    mockApi({
      reports: [
        jsonResponse(200, fixture),
        jsonResponse(502, { detail: 'Langfuse không phản hồi' }),
        jsonResponse(502, { detail: 'Langfuse vẫn không phản hồi' }),
      ],
    });
    render(<AdminPerformance />);
    await screen.findByRole('heading', { level: 2, name: 'Chỉ số chính' });

    fireEvent.click(screen.getByRole('button', { name: /Làm mới/ }));
    const banner = await screen.findByTestId('perf-error');
    expect(banner).toHaveTextContent('Langfuse không phản hồi');
    expect(banner).toHaveTextContent('lỗi 502');
    expect(reportCalls()[1][0]).toContain('refresh=1');
    // previous data still on screen
    expect(screen.getByRole('heading', { level: 2, name: 'Nhận xét chính' })).toBeInTheDocument();
    expect(within(screen.getByTestId('kpi-requests')).getByText(fmtInt(fixture.kpis.requests.value))).toBeInTheDocument();

    fireEvent.click(within(banner).getByRole('button', { name: /Thử lại/ }));
    await waitFor(() => expect(screen.getByTestId('perf-error')).toHaveTextContent('Langfuse vẫn không phản hồi'));
    expect(reportCalls()).toHaveLength(3);
    expect(reportCalls()[2][0]).toContain('refresh=1'); // retry repeats the failed request
    expect(screen.getByRole('heading', { level: 2, name: 'Lưu lượng theo ngày' })).toBeInTheDocument();
    expect(within(screen.getByTestId('kpi-requests')).getByText(fmtInt(fixture.kpis.requests.value))).toBeInTheDocument();
  });

  it('shows the banner without a report when the first load fails, then recovers on retry', async () => {
    mockApi({
      reports: [
        jsonResponse(503, { detail: 'Chưa cấu hình khóa Langfuse' }),
        jsonResponse(200, fixture),
      ],
    });
    render(<AdminPerformance />);
    const banner = await screen.findByTestId('perf-error');
    expect(banner).toHaveTextContent('Chưa cấu hình khóa Langfuse');
    expect(screen.queryByRole('heading', { level: 2, name: 'Chỉ số chính' })).not.toBeInTheDocument();

    fireEvent.click(within(banner).getByRole('button', { name: /Thử lại/ }));
    await screen.findByRole('heading', { level: 2, name: 'Chỉ số chính' });
    expect(screen.queryByTestId('perf-error')).not.toBeInTheDocument();
  });

  it('shows the empty state when there are no requests', async () => {
    const empty = clone(fixture);
    empty.kpis.requests.value = 0;
    mockApi({ reports: [jsonResponse(200, empty)] });
    render(<AdminPerformance />);
    expect(await screen.findByTestId('perf-empty')).toHaveTextContent('Không có request nào trong khoảng thời gian này');
    expect(screen.queryByRole('heading', { level: 2, name: 'Phân bố sử dụng' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Chất lượng dữ liệu' })).toBeInTheDocument();
  });

  it('switches displayed user ids when "Ẩn ID" is toggled and remembers it', async () => {
    const report = clone(fixture);
    const person = { user: 'b99dctest001', user_masked: 'u_deadbeef' };
    report.users.top = [{ ...(fixture.users.top[0] || {}), ...person }];
    report.reliability.slowest = [{ ...(fixture.reliability.slowest[0] || {}), ...person, trace_id: 'trace-1' }];
    report.reliability.error_rows = [];
    await renderWithReport(report);

    // top users (Người dùng) and slowest requests (Hiệu năng) both show the id
    openTab('Người dùng');
    expect(screen.getByText('b99dctest001')).toBeInTheDocument();
    openTab('Hiệu năng');
    expect(screen.getByText('b99dctest001')).toBeInTheDocument();
    expect(screen.queryByText('u_deadbeef')).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: /Ẩn ID/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('u_deadbeef')).toBeInTheDocument();
    expect(screen.queryByText('b99dctest001')).not.toBeInTheDocument();
    openTab('Người dùng');
    expect(screen.getByText('u_deadbeef')).toBeInTheDocument();
    expect(localStorage.getItem(HIDE_IDS_KEY)).toBe('1');

    fireEvent.click(toggle);
    expect(screen.getByText('b99dctest001')).toBeInTheDocument();
    expect(localStorage.getItem(HIDE_IDS_KEY)).toBe('0');
  });

  it('starts with ids hidden when the choice was saved', async () => {
    localStorage.setItem(HIDE_IDS_KEY, '1');
    const report = clone(fixture);
    report.users.top = [{ ...(fixture.users.top[0] || {}), user: 'b99dctest001', user_masked: 'u_deadbeef' }];
    await renderWithReport(report);
    openTab('Người dùng');
    expect(screen.getByText('u_deadbeef')).toBeInTheDocument();
    expect(screen.queryByText('b99dctest001')).not.toBeInTheDocument();
  });

  it('links slow requests to their Langfuse trace in a new tab', async () => {
    const report = clone(fixture);
    report.meta.trace_url_base = 'https://lang.example/project/p/traces/';
    report.reliability.slowest = [{ ...(fixture.reliability.slowest[0] || {}), trace_id: 'abc123' }];
    report.reliability.error_rows = [];
    await renderWithReport(report);
    openTab('Hiệu năng');
    const section = screen.getByRole('region', { name: 'Độ tin cậy và lỗi' });
    const link = within(section).getByRole('link', { name: /Trace/ });
    expect(link).toHaveAttribute('href', 'https://lang.example/project/p/traces/abc123');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('marks an incomplete cost KPI and hides its change arrow', async () => {
    const report = clone(fixture);
    report.kpis.cost = { value: 0.37, previous: 0.45, change_pct: -17.8, incomplete: true };
    await renderWithReport(report);
    const card = screen.getByTestId('kpi-cost');
    const marker = within(card).getByText('chưa đủ*');
    expect(marker).toHaveAttribute('title', 'Có model chưa có giá — xem Cài đặt');
    expect(card.textContent).not.toMatch(/[▲▼]/);
  });

  it('warns about unpriced models and opens Settings from the warning', async () => {
    const report = clone(fixture);
    report.cost.unpriced = [{ model: 'gpt-test-unpriced', requests: 12 }];
    mockApi({
      reports: [jsonResponse(200, report)],
      settings: { excluded_users: ['ptit:*'], prices: {}, semester_end: null, models_seen: [] },
    });
    render(<AdminPerformance />);
    const warning = await screen.findByText(/Chưa có giá cho model: gpt-test-unpriced/);
    const box = warning.closest('[role="status"]');
    fireEvent.click(within(box).getByRole('button', { name: /Mở Cài đặt/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('shows "Không có dữ liệu user mới/quay lại" when first-seen data is unavailable', async () => {
    const report = clone(fixture);
    report.users.available = false;
    await renderWithReport(report);
    openTab('Người dùng');
    expect(screen.getByText(/Không có dữ liệu user mới\/quay lại/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Top 10 user' })).toBeInTheDocument();
  });

  it('shows returning users since the first log, with weekly cohorts', async () => {
    await renderWithReport();
    openTab('Người dùng');
    const section = screen.getByRole('region', { name: 'Quay lại từ log đầu tiên' });
    const lifetime = fixture.users.lifetime;
    expect(within(section).getByText(fmtInt(lifetime.users))).toBeInTheDocument();
    expect(within(section).getByText(fmtInt(lifetime.returned))).toBeInTheDocument();
    expect(within(section).getByText('42% số user')).toBeInTheDocument();
    expect(within(section).getByText('31/08 – 06/09')).toBeInTheDocument();
    // a cell in the running week (28/09) is starred; earlier weeks are not
    expect(within(section).getAllByText('25%*')).toHaveLength(2);
    expect(within(section).getByText('29%')).toBeInTheDocument();
  });

  it('explains when the lifetime returning data is unavailable', async () => {
    const report = clone(fixture);
    report.users.lifetime = { available: false };
    await renderWithReport(report);
    openTab('Người dùng');
    const section = screen.getByRole('region', { name: 'Quay lại từ log đầu tiên' });
    expect(within(section).getByText(/Chưa có dữ liệu lịch sử người dùng/)).toBeInTheDocument();
  });

  it('lists the top input-token requests with their question and prompt make-up', async () => {
    await renderWithReport();
    openTab('Chi phí');
    const section = screen.getByRole('region', { name: 'Request tốn nhiều input token' });
    const rows = within(section).getAllByRole('row');
    expect(rows).toHaveLength(1 + fixture.cost.top_input.rows.length);
    expect(within(rows[1]).getByText(fmtInt(22647))).toBeInTheDocument();
    expect(within(rows[1]).getByText(/^CHƯƠNG 1\. TỔ CHỨC.*…$/)).toBeInTheDocument();
    expect(within(rows[1]).getByText('không có lịch sử · 10 đoạn · câu hỏi ×3')).toBeInTheDocument();
    expect(within(rows[2]).getByText('3 lượt lịch sử · 10 đoạn')).toBeInTheDocument();
    expect(within(rows[1]).getByRole('link', { name: /Trace/ }))
      .toHaveAttribute('href', `${fixture.meta.trace_url_base}fx-top-1`);
    expect(within(section).getByText('41,6%')).toBeInTheDocument();
    expect(within(section).getByText('5%')).toBeInTheDocument();   // input_share 5.02, one decimal at most
  });

  it('hides user ids in the top input-token table too', async () => {
    localStorage.setItem(HIDE_IDS_KEY, '1');
    await renderWithReport();
    openTab('Chi phí');
    const section = screen.getByRole('region', { name: 'Request tốn nhiều input token' });
    expect(within(section).getByText('u_3b1f0e27')).toBeInTheDocument();
    expect(within(section).queryByText('b23dcqt031')).not.toBeInTheDocument();
  });

  it('still lists the token counts when the prompts could not be fetched', async () => {
    const report = clone(fixture);
    const top = report.cost.top_input;
    top.available = false;
    top.composition = null;
    top.rows = top.rows.map((r) => ({ ...r, question: null, prompt: null }));
    await renderWithReport(report);
    openTab('Chi phí');
    const section = screen.getByRole('region', { name: 'Request tốn nhiều input token' });
    expect(within(section).getByText(/Không lấy được nội dung prompt/)).toBeInTheDocument();
    expect(within(section).queryByText(/Thành phần prompt của/)).not.toBeInTheDocument();
    expect(within(within(section).getAllByRole('row')[1]).getByText(fmtInt(22647))).toBeInTheDocument();
  });

  it('opens a popup with the full question and the whole LLM input when a question is clicked', async () => {
    const detail = {
      trace_id: 'fx-top-1',
      time: '2026-09-22T21:14:03+07:00',
      source: 'MAR1419',
      question: 'CHƯƠNG 1. TỔ CHỨC VÀ VĂN HÓA TỔ CHỨC … đến hết đề bài, phần cuối chỉ có trong popup',
      answer: `Văn hóa tổ chức là hệ thống giá trị chung. ${'Giải thích thêm. '.repeat(80)}`.trim(),
      system_prompt: 'Bạn là trợ giảng môn Hành vi tổ chức.',
      prompt_parts: {
        chars: 120, history_chars: 0, history_turns: 0, context_chars: 60, chunks: 1,
        question_chars: 40, question_repeats: 3, other_chars: 20,
      },
      prompt_segments: [
        { kind: 'other', text: '(Raw user: …)\n\nDựa trên ngữ cảnh tài liệu môn học bên dưới.\n\n' },
        { kind: 'context', text: '[Đoạn 1] (Bai giang HVTC.pdf | score=0.671):\nnội dung đoạn 1\n' },
        { kind: 'other', text: '\n---\nCâu hỏi của người học: …\n\nNội dung:\n- Ưu tiên ngữ cảnh.' },
      ],
      excerpts: [{ n: 1, file: 'Bai giang HVTC.pdf', score: 0.671, chars: 60 }],
    };
    mockApi({ reports: [jsonResponse(200, fixture)], traces: [jsonResponse(200, detail)] });
    render(<AdminPerformance />);
    await screen.findByRole('heading', { level: 2, name: 'Chỉ số chính' });
    openTab('Chi phí');
    const section = screen.getByRole('region', { name: 'Request tốn nhiều input token' });
    const trigger = within(section).getByRole('button', { name: /^CHƯƠNG 1\. TỔ CHỨC/ });
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết câu hỏi' });
    await within(dialog).findByText(detail.question);
    const traceCall = global.fetch.mock.calls.find((c) => String(c[0]).includes('/admin/performance/trace/'));
    expect(String(traceCall[0])).toMatch(/\/admin\/performance\/trace\/fx-top-1$/);
    expect(traceCall[1].headers.Authorization).toBe('Bearer test-token');
    expect(within(dialog).getByText(detail.system_prompt)).toBeInTheDocument();
    expect(within(dialog).getByRole('heading', { name: 'Tài liệu truy xuất', level: 4 })).toBeInTheDocument();
    expect(within(dialog).getAllByRole('heading', { name: 'Câu hỏi và hướng dẫn trả lời', level: 4 })).toHaveLength(2);
    expect(within(dialog).getByText(/nội dung đoạn 1/)).toBeInTheDocument();
    expect(within(dialog).getByRole('cell', { name: 'Bai giang HVTC.pdf' })).toBeInTheDocument();
    expect(within(dialog).getByText(/câu hỏi lặp 3 lần/)).toBeInTheDocument();
    expect(within(dialog).getByText(detail.answer)).toBeInTheDocument();
    // a long text starts folded and opens in place
    const unfold = within(dialog).getByRole('button', { name: `Xem toàn bộ (${fmtInt(detail.answer.length)} ký tự)` });
    expect(unfold).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(unfold);
    expect(within(dialog).getByRole('button', { name: 'Thu gọn' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(dialog).getByText('b23dcqt031')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('shows a retry in the question popup when the detail fails to load', async () => {
    mockApi({
      reports: [jsonResponse(200, fixture)],
      traces: [
        jsonResponse(502, { detail: 'Langfuse không phản hồi' }),
        jsonResponse(200, { trace_id: 'fx-top-2', question: 'trả lời câu hỏi chi tiết (đầy đủ)', answer: 'ok', prompt_segments: [] }),
      ],
    });
    render(<AdminPerformance />);
    await screen.findByRole('heading', { level: 2, name: 'Chỉ số chính' });
    openTab('Chi phí');
    fireEvent.click(screen.getByRole('button', { name: 'trả lời câu hỏi chi tiết' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chi tiết câu hỏi' });
    expect(await within(dialog).findByText(/Langfuse không phản hồi/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thử lại' }));
    expect(await within(dialog).findByText('trả lời câu hỏi chi tiết (đầy đủ)')).toBeInTheDocument();
    expect(within(dialog).getByText(/Langfuse không có tin nhắn gửi model/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng chi tiết câu hỏi' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the hourly drill-down when a day is clicked', async () => {
    await renderWithReport();
    const days = fixture.usage.days;
    if (days.length === 0) return;
    openTab('Sử dụng');
    const section = screen.getByRole('region', { name: 'Phân bố sử dụng' });
    const dayButton = within(section).getAllByRole('button', { expanded: false })[0];
    fireEvent.click(dayButton);
    expect(await screen.findByTestId('perf-hourly')).toHaveTextContent('Theo giờ');
  });

  it('fetches a new range when a preset is picked', async () => {
    await renderWithReport();
    fireEvent.click(screen.getByRole('button', { name: 'Tuần trước (T2–CN)' }));
    const { from, to } = presetRange('lastWeek', todayInTz());
    await waitFor(() => expect(reportCalls().some((c) => c[0].includes(`from=${from}&to=${to}`))).toBe(true));
  });

  it('blocks a custom range where the end is before the start', async () => {
    await renderWithReport();
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-09-20' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-09-10' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu');
    expect(screen.getByRole('button', { name: 'Áp dụng' })).toBeDisabled();
  });

  it('renders a sparse report (empty arrays and nulls) without crashing', async () => {
    const sparse = {
      meta: { ...fixture.meta, previous: null, trace_url_base: null },
      kpis: { requests: { value: 3, previous: null, change_pct: null } },
      highlights: [],
      usage: { slots: [], days: [], slot_totals: [], heatmap: [], weekdays: [] },
      courses: { rows: [], weekday_matrix: { sources: [], names: [], rows: [] }, cohorts: [] },
      models: { rows: [], stats: [] },
      latency: {
        histogram: { bin_width: null, latency: [], ttft: [], last_bin_open: false },
        scatter: [], daily: [], slots: [], thresholds: [], ttft_share_median: null,
      },
      cost: {
        input_tokens: null, output_tokens: null, total_tokens: null, cost: null, cost_per_request: null,
        estimated_share: null, unpriced: [], daily: [], forecast: null,
      },
      users: {
        available: false, unique: 0, no_user_id: 0, requests_per_user: null, top10pct_share: null,
        active_2plus_days: 0, distribution: [], sessions: null, groups: [], daily_groups: [], retention: null, top: [],
      },
      reliability: { errors: 0, error_rate: 0, error_rows: [], slowest: [] },
      data_quality: { rows_read: 0, rows_analyzed: 0, excluded: [], missing: [], notes: [] },
    };
    await renderWithReport(sparse);
    expectEveryTabRenders();
  });

  it('renders when whole sections are null', async () => {
    const nulls = {
      meta: fixture.meta,
      kpis: { requests: { value: 3, previous: null, change_pct: null } },
      highlights: null, usage: null, courses: null, models: null, latency: null,
      cost: null, users: null, reliability: null, data_quality: null,
    };
    await renderWithReport(nulls);
    expectEveryTabRenders();
  });
});

describe('Settings drawer', () => {
  const settings = {
    excluded_users: ['ptit:*', 'b23dcmr001'],
    prices: { 'gpt-4o-mini': { input: 0.15, output: 0.6 } },
    semester_end: '2026-12-31',
    updated_at: '2026-09-29T09:00:00+07:00',
    updated_by: 'admin',
    models_seen: [
      { model: 'gpt-4o-mini', requests: 80, has_price: true, has_langfuse_cost: false },
      { model: 'gpt-6-luna', requests: 400, has_price: false, has_langfuse_cost: false },
    ],
  };

  it('saves with PUT, closes, and reloads the report with refresh=1', async () => {
    let putBody = null;
    mockApi({
      reports: [jsonResponse(200, fixture)],
      settings,
      onPut: (body) => { putBody = body; return jsonResponse(200, { ...settings, ...body }); },
    });
    render(<AdminPerformance />);
    await screen.findByRole('heading', { level: 2, name: 'Chỉ số chính' });

    fireEvent.click(screen.getByRole('button', { name: /^Cài đặt$/ }));
    const dialog = await screen.findByRole('dialog');
    const textarea = await within(dialog).findByLabelText('User bị loại trừ');
    expect(textarea.value).toBe('ptit:*\nb23dcmr001');
    // the unpriced model seen in the last 30 days gets a highlighted row
    expect(within(dialog).getByDisplayValue('gpt-6-luna')).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: 'ptit:*\n\n  test*  ' } });
    fireEvent.change(within(dialog).getByLabelText('Giá input gpt-6-luna'), { target: { value: '0,2' } });
    fireEvent.change(within(dialog).getByLabelText('Giá output gpt-6-luna'), { target: { value: '0.8' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Lưu/ }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(putBody).toEqual({
      excluded_users: ['ptit:*', 'test*'],
      prices: { 'gpt-4o-mini': { input: 0.15, output: 0.6 }, 'gpt-6-luna': { input: 0.2, output: 0.8 } },
      semester_end: '2026-12-31',
    });
    await waitFor(() => expect(reportCalls().length).toBe(2));
    expect(reportCalls()[1][0]).toContain('refresh=1');
  });

  it('shows validation errors returned by the backend', async () => {
    mockApi({
      reports: [jsonResponse(200, fixture)],
      settings,
      onPut: () => jsonResponse(422, {
        detail: [{ loc: ['body', 'prices', 'gpt-4o-mini', 'input'], msg: 'Input should be greater than or equal to 0' }],
      }),
    });
    render(<AdminPerformance />);
    await screen.findByRole('heading', { level: 2, name: 'Chỉ số chính' });
    fireEvent.click(screen.getByRole('button', { name: /^Cài đặt$/ }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText('User bị loại trừ');
    fireEvent.click(within(dialog).getByRole('button', { name: /Lưu/ }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('prices.gpt-4o-mini.input: Input should be greater than or equal to 0');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(reportCalls()).toHaveLength(1);
  });
});
