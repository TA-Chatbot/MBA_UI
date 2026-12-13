import { API_ENDPOINTS } from "../config/api";
import { downloadXlsx } from "./excelExport";

const PAGE_SIZE = 100;
const MAX_PAGES = 200;

/**
 * Collect every message by walking pages. The history API reports no reliable total,
 * so the walk ends on a short or empty page. Any failed page fails the whole export:
 * a file that silently stops halfway is worse than no file.
 */
export async function fetchAllChatHistory(fetchPage, pageSize = PAGE_SIZE, maxPages = MAX_PAGES) {
  const messages = [];
  for (let page = 0; page < maxPages; page += 1) {
    const { items } = await fetchPage(page * pageSize, pageSize);
    if (!items?.length) return messages;
    messages.push(...items);
    if (items.length < pageSize) return messages;
  }
  throw new Error("Lịch sử hỏi đáp quá dài để xuất trong một lần.");
}

function answerText(response) {
  if (typeof response === "string") return response;
  return response?.response || "";
}

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("vi-VN");
}

/** Download one student's full Q&A history for a course as an .xlsx file. */
export async function exportStudentChatExcel({ studentId, source, topicName, expectedCount = 0 }) {
  const token = localStorage.getItem("access_token");
  const messages = await fetchAllChatHistory(async (skip, limit) => {
    const response = await fetch(
      API_ENDPOINTS.CHAT_HISTORY(encodeURIComponent(studentId), limit, skip, encodeURIComponent(source)),
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    );
    if (!response.ok) throw new Error(`Không tải được lịch sử hỏi đáp (HTTP ${response.status})`);
    const data = await response.json();
    // The API answers 200 with an empty list when its own database call fails, and the
    // proxy relays upstream errors as 200; only a well-formed page may count as "the end".
    if (data?.status !== "ok" || !Array.isArray(data.chat_history)) {
      throw new Error("Máy chủ trả về dữ liệu lịch sử không hợp lệ.");
    }
    return { items: data.chat_history };
  });
  if (messages.length < expectedCount) {
    throw new Error(`Chỉ tải được ${messages.length}/${expectedCount} lượt hỏi đáp. Vui lòng thử lại.`);
  }
  // The API returns newest first; a report reads oldest first.
  const ordered = [...messages].sort(
    (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime(),
  );
  await downloadXlsx({
    filename: `Hoi_dap_${studentId}_${source}.xlsx`.replace(/\s+/g, "_"),
    sheetName: "Hỏi đáp",
    titleRows: [
      "LỊCH SỬ HỎI ĐÁP BÀI HỌC",
      `Sinh viên: ${studentId} | Môn học: ${topicName || source}`,
      `Số lượt hỏi: ${ordered.length} | Xuất lúc: ${new Date().toLocaleString("vi-VN")}`,
    ],
    headers: ["STT", "Thời gian", "Phiên", "Câu hỏi", "Trả lời"],
    rows: ordered.map((chat, index) => [
      index + 1,
      formatTime(chat.timestamp),
      chat.session_id || "",
      chat.message || "",
      answerText(chat.response),
    ]),
    colWidths: [6, 20, 16, 60, 90],
    wrapCols: [3, 4],
    centerCols: [0],
  });
  return ordered.length;
}
