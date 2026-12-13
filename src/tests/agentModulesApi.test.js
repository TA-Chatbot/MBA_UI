import { describe, it, expect, vi } from 'vitest';
import { getModuleSession } from '../services/agentModulesApi';

describe('agentModulesApi errors', () => {
  // SeminarPage resyncs the session when a turn fails with a conflict code; without
  // `code` on the error it can only keep resending and failing.
  it('exposes the platform error code and HTTP status', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ detail: { code: 'session_conflict', message: 'Session changed in another request' } }),
    });
    await expect(getModuleSession('s1')).rejects.toMatchObject({ code: 'session_conflict', status: 409 });
  });

  it('leaves code null when the server sends a plain message', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ detail: 'Không có quyền' }) });
    await expect(getModuleSession('s1')).rejects.toMatchObject({ code: null, status: 403, message: 'Không có quyền' });
  });
});
