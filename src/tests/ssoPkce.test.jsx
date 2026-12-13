import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  SSO_REDIRECT_URI,
  buildSsoLoginUrl,
  sha256Challenge,
  takePkceSession,
} from '../utils/ssoPkce';
import AuthSuccess from '../components/AuthSuccess';

// Keycloak client `ptit-connect` rejects /auth without code_challenge
// ("Missing parameter: code_challenge_method"), so every login must carry PKCE.
const queryOf = (url) => new URLSearchParams(url.split('?')[1]);

describe('ssoPkce', () => {
  beforeEach(() => sessionStorage.clear());

  it('computes the S256 challenge from RFC 7636 Appendix B', async () => {
    expect(await sha256Challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
    );
  });

  it('builds a login URL whose challenge matches the stored verifier', async () => {
    const params = queryOf(await buildSsoLoginUrl());
    const { verifier, state } = takePkceSession();

    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(params.get('client_id')).toBe('ptit-connect');
    expect(params.get('response_type')).toBe('code');
    expect(params.get('redirect_uri')).toBe(SSO_REDIRECT_URI);
    expect(params.get('state')).toBe(state);
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('code_challenge')).toBe(await sha256Challenge(verifier));
  });

  it('uses a fresh verifier and state for every login', async () => {
    const first = queryOf(await buildSsoLoginUrl());
    const second = queryOf(await buildSsoLoginUrl());

    expect(second.get('state')).not.toBe(first.get('state'));
    expect(second.get('code_challenge')).not.toBe(first.get('code_challenge'));
  });

  it('hands out the PKCE session only once', async () => {
    await buildSsoLoginUrl();

    expect(takePkceSession().verifier).toBeTruthy();
    expect(takePkceSession()).toEqual({ verifier: null, state: null });
  });
});

describe('AuthSuccess SSO callback', () => {
  const renderCallback = (search) =>
    render(
      <MemoryRouter initialEntries={[`/access-auth${search}`]}>
        <AuthSuccess />
      </MemoryRouter>
    );

  beforeEach(() => {
    sessionStorage.clear();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'app-token', token_type: 'bearer', user_role: 'user' }),
    });
  });

  it('sends the code with the verifier that matches the login challenge', async () => {
    const login = queryOf(await buildSsoLoginUrl());

    renderCallback(`?code=abc&state=${login.get('state')}`);

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const [url, init] = fetch.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(url).toMatch(/\/auth_mini\/generate\/access-token\/sso$/);
    expect(body.code).toBe('abc');
    expect(body.redirect_uri).toBe(SSO_REDIRECT_URI);
    expect(await sha256Challenge(body.code_verifier)).toBe(login.get('code_challenge'));
    expect(await screen.findByText('Đăng nhập thành công!')).toBeInTheDocument();
    expect(takePkceSession().verifier).toBeNull();
  });

  it('rejects a callback whose state was not issued by this browser', async () => {
    await buildSsoLoginUrl();

    renderCallback('?code=abc&state=forged');

    expect(await screen.findByText(/không hợp lệ hoặc đã hết hạn/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects a callback when no login was started in this tab', async () => {
    renderCallback('?code=abc&state=anything');

    expect(await screen.findByText(/không hợp lệ hoặc đã hết hạn/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows the Keycloak error instead of exchanging a code', async () => {
    renderCallback('?error=invalid_request&error_description=Missing+parameter%3A+code_challenge_method');

    expect(await screen.findByText('Missing parameter: code_challenge_method')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
