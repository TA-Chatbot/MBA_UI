import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { downloadDocument, fetchDocumentBlob, fetchDocumentMetadata } from "../services/documentApi";
import DocumentMindmap from "../components/DocumentMindmap";
import "./DocumentViewerPage.css";

export default function DocumentViewerPage() {
  const { documentId: rawDocumentId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const documentId = Number(rawDocumentId);
  const requestedPage = Math.max(Number(searchParams.get("page")) || 1, 1);

  const [metadata, setMetadata] = useState(null);
  const [objectUrl, setObjectUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [mindmapOpen, setMindmapOpen] = useState(false);
  const displayName = metadata?.original_filename || metadata?.filename;

  const page = useMemo(() => {
    if (!metadata?.page_count) return requestedPage;
    return Math.min(requestedPage, metadata.page_count);
  }, [metadata, requestedPage]);

  useEffect(() => {
    if (!Number.isInteger(documentId) || documentId <= 0) {
      setError("Mã tài liệu không hợp lệ.");
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let localObjectUrl = "";
    setLoading(true);
    setError("");

    (async () => {
      try {
        const info = await fetchDocumentMetadata(documentId, controller.signal);
        setMetadata(info);
        if (!info.preview_supported || info.media_type !== "application/pdf") return;

        const blob = await fetchDocumentBlob(documentId, "inline", controller.signal);
        const signature = await blob.slice(0, 1024).text();
        if (!signature.includes("%PDF-")) {
          throw new Error("Nội dung trả về không phải tài liệu PDF hợp lệ.");
        }
        localObjectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setObjectUrl(localObjectUrl);
      } catch (loadError) {
        if (loadError.name !== "AbortError") {
          setError(loadError.message || "Không thể mở tài liệu.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => {
      controller.abort();
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [documentId]);

  const changePage = useCallback((nextPage) => {
    const maximum = metadata?.page_count || Number.MAX_SAFE_INTEGER;
    const normalized = Math.min(Math.max(nextPage, 1), maximum);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("page", String(normalized));
    setSearchParams(nextParams, { replace: true });
  }, [metadata?.page_count, searchParams, setSearchParams]);

  const handleDownload = async () => {
    if (!metadata || downloading) return;
    setDownloading(true);
    setError("");
    try {
      await downloadDocument(documentId, displayName);
    } catch (downloadError) {
      setError(downloadError.message || "Không thể tải tài liệu.");
    } finally {
      setDownloading(false);
    }
  };

  const closeViewer = () => {
    if (window.opener) window.close();
    else navigate(-1);
  };

  return (
    <main className="document-viewer-page">
      <header className="document-viewer-toolbar">
        <div className="document-viewer-title">
          <strong>{displayName || "Tài liệu"}</strong>
          {metadata?.size_bytes > 0 && (
            <span>{(metadata.size_bytes / 1024 / 1024).toFixed(1)} MB</span>
          )}
        </div>

        <div className="document-viewer-pagination">
          <button type="button" onClick={() => changePage(page - 1)} disabled={page <= 1}>‹</button>
          <label>
            Trang
            <input
              type="number"
              min="1"
              max={metadata?.page_count || undefined}
              value={page}
              onChange={(event) => changePage(Number(event.target.value) || 1)}
            />
            {metadata?.page_count > 0 && <span>/ {metadata.page_count}</span>}
          </label>
          <button
            type="button"
            onClick={() => changePage(page + 1)}
            disabled={metadata?.page_count > 0 && page >= metadata.page_count}
          >›</button>
        </div>

        <div className="document-viewer-actions">
          <button type="button" onClick={() => setMindmapOpen(true)} disabled={!metadata?.workspace_id}>Bản đồ tư duy</button>
          <button type="button" onClick={handleDownload} disabled={!metadata || downloading}>
            {downloading ? "Đang tải…" : "Tải xuống"}
          </button>
          <button type="button" onClick={closeViewer}>Đóng</button>
        </div>
      </header>

      <section className="document-viewer-content">
        {loading && <div className="document-viewer-state">Đang tải tài liệu…</div>}
        {!loading && error && <div className="document-viewer-state document-viewer-state--error">{error}</div>}
        {!loading && !error && metadata && !metadata.preview_supported && (
          <div className="document-viewer-state">
            <p>
              {metadata.preview_status === "processing"
                ? "Bản xem trước đang được xử lý."
                : metadata.preview_error || "Định dạng này chưa hỗ trợ xem trực tiếp."}
            </p>
            <button type="button" onClick={handleDownload}>Tải file gốc</button>
          </div>
        )}
        {!loading && !error && objectUrl && (
          <iframe
            key={`${objectUrl}-${page}`}
            src={`${objectUrl}#page=${page}&zoom=page-width`}
            title={displayName || "PDF document"}
            className="document-viewer-frame"
          />
        )}
      </section>
      {mindmapOpen && (
        <DocumentMindmap documentId={documentId} workspaceId={metadata.workspace_id} name={displayName} onClose={() => setMindmapOpen(false)} />
      )}
    </main>
  );
}
