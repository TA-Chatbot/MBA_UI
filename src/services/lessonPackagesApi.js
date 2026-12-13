import { API_ENDPOINTS } from "../config/api";

function headers() {
  return { Authorization: `Bearer ${localStorage.getItem("access_token") || ""}`, "Content-Type": "application/json" };
}

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : `Yêu cầu thất bại (HTTP ${response.status})`);
  return payload;
}

export const listLessonPackages = () => request(API_ENDPOINTS.LESSON_PACKAGES);
export const getLessonPackage = (packageId) => request(API_ENDPOINTS.LESSON_PACKAGE(packageId));
export const createLessonPackage = (payload) => request(API_ENDPOINTS.LESSON_PACKAGES, { method: "POST", body: JSON.stringify(payload) });
export const updateLessonPackage = (packageId, payload) => request(API_ENDPOINTS.LESSON_PACKAGE(packageId), { method: "PUT", body: JSON.stringify(payload) });
export const deleteLessonPackage = (packageId) => request(API_ENDPOINTS.LESSON_PACKAGE(packageId), { method: "DELETE" });
