import { API_ENDPOINTS } from "../config/api";

/** Hide or show a chatbot (course) without deleting it. Admin only; the server enforces that. */
export async function setChatbotVisibility(chatbotId, isActive) {
  const response = await fetch(API_ENDPOINTS.ADMIN_CHATBOT_BY_ID(chatbotId), {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${localStorage.getItem("access_token") || ""}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ is_active: isActive }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof payload.detail === "string" ? payload.detail : "Không thể thay đổi trạng thái chatbot");
  }
  return payload;
}
