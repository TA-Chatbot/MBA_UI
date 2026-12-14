import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { downloadDocument, fetchDocumentAutoMindmap, fetchDocumentStudySummary } from '../services/documentApi';

describe('downloadDocument', () => {
  beforeEach(() => {
    global.URL.createObjectURL = vi.fn(() => 'blob:x');
    global.URL.revokeObjectURL = vi.fn();
  });

  it('saves the file under its display name, not the stored name with upload prefix', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ filename: '20260718_105355_Giao trinh.pdf', original_filename: 'Giao trinh.pdf' }) })
      .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['x']) });
    let savedAs = null;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { savedAs = this.download; });
    await downloadDocument(7);
    expect(savedAs).toBe('Giao trinh.pdf');
  });
});

describe('fetchDocumentStudySummary', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('asks again while another reader\'s request is still generating the summary (503)', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ detail: 'Đang tạo tóm tắt' }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ summary: { overview: 'x' } }) });
    const pending = fetchDocumentStudySummary(7);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(pending).resolves.toEqual({ summary: { overview: 'x' } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('stops asking when the reader leaves', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    const controller = new AbortController();
    const pending = fetchDocumentStudySummary(7, controller.signal);
    const settled = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await settled;
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('the automatic mindmap waits the same way, since it builds the summary first', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ mindmap: null }) });
    const pending = fetchDocumentAutoMindmap(7);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(pending).resolves.toEqual({ mindmap: null });
    expect(fetch.mock.calls[1][0]).toMatch(/\/mba\/documents\/7\/auto-mindmap$/);
  });
});
