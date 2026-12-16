import { API_ENDPOINTS } from "../config/api";

function authHeaders(extra = {}) {
  const token = localStorage.getItem("access_token");
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    "ngrok-skip-browser-warning": "69420",
    ...extra,
  };
}

async function responseError(response, fallback) {
  const payload = await response.json().catch(() => null);
  return new Error(payload?.detail || fallback || `HTTP ${response.status}`);
}

export async function fetchDocumentMetadata(documentId, signal) {
  const response = await fetch(API_ENDPOINTS.DOCUMENT_METADATA(documentId), {
    headers: authHeaders({ Accept: "application/json" }),
    signal,
  });
  if (!response.ok) throw await responseError(response, "Không thể lấy thông tin tài liệu");
  return response.json();
}

export async function listDocuments(workspaceId, signal) {
  const response = await fetch(API_ENDPOINTS.DOCUMENT_OPTIONS(workspaceId), { headers: authHeaders({ Accept: "application/json" }), signal });
  if (!response.ok) throw await responseError(response, "Không thể tải danh sách tài liệu");
  return (await response.json()).files || [];
}

export async function fetchDocumentSummary(documentId, signal) {
  const response = await fetch(API_ENDPOINTS.DOCUMENT_SUMMARY(documentId), { headers: authHeaders({ Accept: "application/json" }), signal });
  if (!response.ok) throw await responseError(response, "Không thể tải tóm tắt tài liệu");
  return response.json();
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, ms);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
  });
}

// 503: another reader's request is already generating it with the AI; ask again for up to ~5 minutes.
async function fetchGenerated(url, signal, fallback) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, { headers: authHeaders({ Accept: "application/json" }), signal });
    if (response.status === 503 && attempt < 60) {
      await wait(5000, signal);
      continue;
    }
    if (!response.ok) throw await responseError(response, fallback);
    return response.json();
  }
}

export async function fetchCourseMaterials(workspaceId, signal) {
  const response = await fetch(API_ENDPOINTS.COURSE_MATERIALS(workspaceId), { headers: authHeaders({ Accept: "application/json" }), signal });
  if (!response.ok) throw await responseError(response, "Không thể tải học liệu của môn");
  return response.json();
}

export async function buildCourseMaterials(workspaceId) {
  const response = await fetch(`${API_ENDPOINTS.COURSE_MATERIALS(workspaceId)}/build`, { method: "POST", headers: authHeaders({ Accept: "application/json" }) });
  if (!response.ok) throw await responseError(response, "Không thể bắt đầu tạo học liệu");
  return response.json();
}

export async function expandCourseMindmapNode(workspaceId, nodeId) {
  const response = await fetch(`${API_ENDPOINTS.COURSE_MATERIALS(workspaceId)}/mindmap/nodes/${encodeURIComponent(nodeId)}/expand`,
    { method: "POST", headers: authHeaders({ Accept: "application/json" }) });
  if (!response.ok) throw await responseError(response, "Không thể đào sâu ý này");
  return response.json();
}

export async function fetchMaterialReading(workspaceId, signal) {
  const response = await fetch(`${API_ENDPOINTS.COURSE_MATERIALS(workspaceId)}/reading`, { headers: authHeaders({ Accept: "application/json" }), signal });
  if (!response.ok) throw await responseError(response, "Không thể tải tiến độ đọc");
  return response.json();
}

// keepalive: the last report of a page that is closing still reaches the server.
export async function reportMaterialReading(workspaceId, report) {
  const response = await fetch(`${API_ENDPOINTS.COURSE_MATERIALS(workspaceId)}/reading`, {
    method: "POST", keepalive: true, body: JSON.stringify(report),
    headers: authHeaders({ Accept: "application/json", "Content-Type": "application/json" }),
  });
  if (!response.ok) throw await responseError(response, "Không thể lưu tiến độ đọc");
  return response.json();
}

export async function fetchMaterialReadingStats(workspaceId, signal) {
  const response = await fetch(`${API_ENDPOINTS.COURSE_MATERIALS(workspaceId)}/reading-stats`, { headers: authHeaders({ Accept: "application/json" }), signal });
  if (!response.ok) throw await responseError(response, "Không thể tải thống kê đọc");
  return response.json();
}

export function fetchDocumentStudySummary(documentId, signal) {
  return fetchGenerated(API_ENDPOINTS.DOCUMENT_STUDY_SUMMARY(documentId), signal, "Không thể tạo tóm tắt tài liệu");
}

export function fetchDocumentAutoMindmap(documentId, signal) {
  return fetchGenerated(API_ENDPOINTS.DOCUMENT_AUTO_MINDMAP(documentId), signal, "Không thể tạo bản đồ tư duy");
}

export async function regenerateDocumentStudySummary(documentId) {
  const response = await fetch(`${API_ENDPOINTS.DOCUMENT_STUDY_SUMMARY(documentId)}/regenerate`, {
    method: "POST",
    headers: authHeaders({ Accept: "application/json" }),
  });
  if (!response.ok) throw await responseError(response, "Không thể tạo lại tóm tắt");
  return response.json();
}

// null khi giảng viên chưa chia sẻ bản đồ tư duy cho tài liệu này.
export async function fetchDocumentMindmap(documentId, signal) {
  const response = await fetch(API_ENDPOINTS.DOCUMENT_MINDMAP(documentId), { headers: authHeaders({ Accept: "application/json" }), signal });
  if (response.status === 404) return null;
  if (!response.ok) throw await responseError(response, "Không thể tải bản đồ tư duy");
  return response.json();
}

export async function publishDocumentMindmap(documentId, artifactId) {
  const response = await fetch(API_ENDPOINTS.DOCUMENT_MINDMAP(documentId), {
    method: "PUT",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ artifact_id: artifactId }),
  });
  if (!response.ok) throw await responseError(response, "Không thể chia sẻ bản đồ tư duy");
  return response.json();
}

export async function fetchDocumentBlob(documentId, disposition = "inline", signal) {
  const response = await fetch(API_ENDPOINTS.DOCUMENT_FILE(documentId, disposition), {
    headers: authHeaders(),
    signal,
  });
  if (!response.ok) throw await responseError(response, "Không thể tải tài liệu");
  return response.blob();
}

export async function downloadDocument(documentId, fallbackFilename = "document") {
  const metadata = await fetchDocumentMetadata(documentId);
  const blob = await fetchDocumentBlob(documentId, "attachment");
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = metadata.original_filename || metadata.filename || fallbackFilename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function buildDocumentPreviewUrl(documentId, page = 0) {
  const base = import.meta.env.BASE_URL || "/";
  const params = new URLSearchParams();
  if (Number(page) > 0) params.set("page", String(Math.floor(Number(page))));
  const query = params.toString();
  return `${base}document-viewer/${documentId}${query ? `?${query}` : ""}`;
}
