import { API_ENDPOINTS } from "../config/api";

function headers() {
  return {
    Authorization: `Bearer ${localStorage.getItem("access_token") || ""}`,
    "Content-Type": "application/json",
  };
}

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.detail;
    throw new Error(typeof detail === "string" ? detail : payload?.message || `Yêu cầu thất bại (HTTP ${response.status})`);
  }
  return payload;
}

export function publishLearningActivity(payload) {
  return request(API_ENDPOINTS.LEARNING_ACTIVITIES, { method: "POST", body: JSON.stringify(payload) });
}

export function listStudentActivities() {
  return request(API_ENDPOINTS.STUDENT_LEARNING_ACTIVITIES);
}

export function getLearningActivity(activityId) {
  return request(API_ENDPOINTS.LEARNING_ACTIVITY(activityId));
}

export function submitLearningActivity(activityId, answers) {
  return request(API_ENDPOINTS.LEARNING_ACTIVITY_SUBMISSIONS(activityId), {
    method: "POST",
    body: JSON.stringify({ answers }),
  });
}

export function listTeacherActivities() {
  return request(API_ENDPOINTS.TEACHER_LEARNING_ACTIVITIES);
}

export function listActivitySubmissions(activityId) {
  return request(API_ENDPOINTS.LEARNING_ACTIVITY_SUBMISSIONS(activityId));
}
