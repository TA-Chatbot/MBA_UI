import { describe, it, expect, vi, beforeEach } from 'vitest';
import { downloadDocument } from '../services/documentApi';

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
