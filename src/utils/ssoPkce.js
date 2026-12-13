// PKCE (RFC 7636) cho luồng đăng nhập SSO với Keycloak PTIT.
// Client `ptit-connect` bắt buộc code_challenge (S256): bước /auth gửi challenge,
// backend gửi lại code_verifier gốc khi đổi code lấy token. state chống CSRF, so lại ở callback.
import { resolveBaseUrl } from "../config/runtimeConfig";

const API_CONNECT_SSO = import.meta.env.VITE_API_CONNECT_SSO;
const VERIFIER_KEY = "sso_pkce_verifier";
const STATE_KEY = "sso_state";

// Keycloak so khớp redirect_uri tuyệt đối với URI đã đăng ký.
// Bước /auth và bước đổi token phải gửi cùng một chuỗi này.
export const SSO_REDIRECT_URI = `${resolveBaseUrl()}/mini/access-auth`;

const base64Url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const randomString = (size = 32) => base64Url(crypto.getRandomValues(new Uint8Array(size)));

export const sha256Challenge = async (verifier) =>
  base64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));

export const buildSsoLoginUrl = async () => {
  const verifier = randomString();
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: "ptit-connect",
    response_type: "code",
    redirect_uri: SSO_REDIRECT_URI,
    scope: "openid profile email",
    state,
    code_challenge: await sha256Challenge(verifier),
    code_challenge_method: "S256",
  });
  return `${API_CONNECT_SSO}?${params.toString()}`;
};

// Verifier và state chỉ dùng cho đúng một lần đổi code: đọc ra rồi xoá luôn.
export const takePkceSession = () => {
  const session = {
    verifier: sessionStorage.getItem(VERIFIER_KEY),
    state: sessionStorage.getItem(STATE_KEY),
  };
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  return session;
};
