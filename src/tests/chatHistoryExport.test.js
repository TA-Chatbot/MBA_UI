import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../utils/excelExport', () => ({ downloadXlsx: vi.fn() }));

import { exportStudentChatExcel, fetchAllChatHistory } from '../utils/chatHistoryExport';
import { downloadXlsx } from '../utils/excelExport';

// The page shows 20 messages at a time; an export of "this student's history"
// must contain all of them or fail, never silently stop at one page.
function pager(total) {
  const all = Array.from({ length: total }, (_, index) => ({ id: index + 1 }));
  return vi.fn(async (skip, limit) => ({ items: all.slice(skip, skip + limit), total }));
}

describe('fetchAllChatHistory', () => {
  it('walks every page in order', async () => {
    const fetchPage = pager(45);
    const messages = await fetchAllChatHistory(fetchPage, 20);
    expect(messages.map((m) => m.id)).toEqual(Array.from({ length: 45 }, (_, index) => index + 1));
    expect(fetchPage.mock.calls).toEqual([[0, 20], [20, 20], [40, 20]]);
  });

  it('asks once more when the last page was full, and stops on the empty page', async () => {
    // The API does not report a reliable total, so a full page may or may not be the last.
    const fetchPage = pager(40);
    expect((await fetchAllChatHistory(fetchPage, 20)).length).toBe(40);
    expect(fetchPage.mock.calls).toEqual([[0, 20], [20, 20], [40, 20]]);
  });

  it('refuses to produce a truncated file when the history is longer than the page cap', async () => {
    const endless = vi.fn(async (skip, limit) => ({ items: Array.from({ length: limit }, (_, i) => ({ id: skip + i })) }));
    await expect(fetchAllChatHistory(endless, 2, 3)).rejects.toThrow(/quá dài/);
    expect(endless).toHaveBeenCalledTimes(3);
  });

  it('fails as a whole when a page fails', async () => {
    const fetchPage = vi.fn()
      .mockResolvedValueOnce({ items: [{ id: 1 }], total: 40 })
      .mockRejectedValueOnce(new Error('Phiên đăng nhập đã hết hạn'));
    await expect(fetchAllChatHistory(fetchPage, 1)).rejects.toThrow('Phiên đăng nhập đã hết hạn');
  });

  it('returns nothing for a student with no messages', async () => {
    expect(await fetchAllChatHistory(pager(0), 20)).toEqual([]);
  });
});

describe('exportStudentChatExcel', () => {
  beforeEach(() => downloadXlsx.mockClear());
  const page = (count, start = 0) => ({
    ok: true,
    json: async () => ({
      status: 'ok',
      chat_history: Array.from({ length: count }, (_, i) => ({
        message: `Câu ${start + i}`, response: 'Trả lời', timestamp: `2026-12-0${1 + ((start + i) % 9)}T08:00:00`,
      })),
    }),
  });

  it('writes one row per message, oldest first', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(page(3));
    const count = await exportStudentChatExcel({ studentId: 'student1', source: 'BAS1122', topicName: 'TTHCM', expectedCount: 3 });
    expect(count).toBe(3);
    const options = downloadXlsx.mock.calls[0][0];
    expect(options.headers).toEqual(['STT', 'Thời gian', 'Phiên', 'Câu hỏi', 'Trả lời']);
    expect(options.rows.map((row) => row[3])).toEqual(['Câu 0', 'Câu 1', 'Câu 2']);
  });

  // The history API answers HTTP 200 with an empty list when its database call fails,
  // and the proxy passes upstream errors through as 200. Neither may end the export quietly.
  it('refuses a response that is not a successful history page', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ detail: 'upstream failed' }) });
    await expect(exportStudentChatExcel({ studentId: 'student1', source: 'BAS1122' })).rejects.toThrow(/không hợp lệ/);
    expect(downloadXlsx).not.toHaveBeenCalled();
  });

  it('refuses to write a file with fewer messages than the student has', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(page(100)).mockResolvedValueOnce(page(0));
    await expect(
      exportStudentChatExcel({ studentId: 'student1', source: 'BAS1122', expectedCount: 450 })
    ).rejects.toThrow(/100\/450/);
    expect(downloadXlsx).not.toHaveBeenCalled();
  });
});
