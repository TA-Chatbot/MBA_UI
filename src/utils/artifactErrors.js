const FRIENDLY_MESSAGES = {
  knowledge_not_found: "Chưa tìm thấy tài liệu phù hợp với nội dung này. Hãy chọn thêm tài liệu hoặc điều chỉnh chủ đề.",
  module_input_validation_failed: "Thông tin đầu vào chưa đủ để tạo nội dung. Hãy kiểm tra lại mục tiêu và tài liệu đã chọn.",
  retrieval_timeout: "Việc tìm kiếm tài liệu đang mất nhiều thời gian. Hãy thử lại hoặc chọn ít tài liệu hơn.",
  llm_quota_exhausted: "Dịch vụ AI đang tạm hết hạn mức xử lý. Vui lòng thử lại sau ít phút.",
  llm_circuit_open: "Dịch vụ AI đang bận. Vui lòng thử lại sau ít phút.",
  llm_provider_unavailable: "Dịch vụ AI đang tạm thời không sẵn sàng. Vui lòng thử lại sau ít phút.",
  output_json_invalid: "Nội dung tạo ra chưa hoàn chỉnh. Hãy thử tạo lại phần này.",
  module_output_validation_failed: "Nội dung tạo ra chưa đạt yêu cầu. Hãy thử tạo lại phần này.",
  worker_timeout: "Quá trình tạo nội dung bị gián đoạn. Hãy thử lại phần này.",
};

function errorCode(source) {
  return source?.error_code
    || source?.code
    || source?.payload?.detail?.code
    || source?.payload?.code
    || null;
}

export function friendlyArtifactMessage(source, fallback = "Chưa thể tạo nội dung lúc này. Hãy thử lại sau ít phút.") {
  const code = errorCode(source);
  if (code && FRIENDLY_MESSAGES[code]) return FRIENDLY_MESSAGES[code];
  if (source?.status === 504) return "Quá trình xử lý mất nhiều thời gian. Hãy thử lại hoặc chọn ít tài liệu hơn.";
  if (source?.status === 401 || source?.status === 403) return "Phiên làm việc đã thay đổi. Hãy đăng nhập lại để tiếp tục.";
  if (source?.name === "AbortError") return "";
  return fallback;
}

export function logArtifactFailure(source) {
  if (source && source.name !== "AbortError") {
    console.error("Artifact generation failed:", source);
  }
}
