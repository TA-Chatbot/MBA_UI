import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setChatbotVisibility } from '../utils/chatbotVisibility';
import { API_ENDPOINTS } from '../config/api';

describe('setChatbotVisibility', () => {
  beforeEach(() => localStorage.setItem('access_token', 'tok'));

  it('sends only the visibility flag to the existing update route', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 3, is_active: false }) });
    const updated = await setChatbotVisibility(3, false);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe(API_ENDPOINTS.ADMIN_CHATBOT_BY_ID(3));
    expect(options.method).toBe('PUT');
    expect(options.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(options.body)).toEqual({ is_active: false });
    expect(updated.is_active).toBe(false);
  });

  it('throws the server message so the switch can be put back', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ detail: 'Not enough permissions' }) });
    await expect(setChatbotVisibility(3, true)).rejects.toThrow('Not enough permissions');
  });
});
