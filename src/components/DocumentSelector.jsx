import { useEffect, useMemo, useState } from "react";
import { FaCheck, FaFileAlt, FaFolderOpen, FaSearch, FaSpinner, FaTimes } from "react-icons/fa";
import { API_ENDPOINTS } from "../config/api";
import { buildDocumentPreviewUrl } from "../services/documentApi";

const STATUS_LABELS = {
  indexed: "Sẵn sàng",
  indexing: "Đang lập chỉ mục",
  processing: "Đang xử lý",
  parsing: "Đang đọc",
  pending: "Đang chờ",
  failed: "Lỗi xử lý",
};

function documentName(document) {
  return document.original_filename || document.filename || `Tài liệu ${document.id}`;
}

function sortByDocumentName(a, b) {
  return documentName(a).localeCompare(documentName(b), "vi", {
    numeric: true,
    sensitivity: "base",
  });
}

export default function DocumentSelector({ workspaceId, value = [], onChange, disabled = false }) {
  const [documents, setDocuments] = useState([]);
  const [query, setQuery] = useState("");
  const [fileType, setFileType] = useState("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState(value.length ? "specific" : "all");
  const [draft, setDraft] = useState(value.map(Number));

  useEffect(() => {
    if (value.length) setScope("specific");
    else if (!open) setScope("all");
  }, [open, value]);

  useEffect(() => {
    setOpen(false);
    setScope("all");
    setDraft([]);
  }, [workspaceId]);

  useEffect(() => {
    if (!workspaceId) {
      setDocuments([]);
      return undefined;
    }
    const controller = new AbortController();
    async function loadDocuments() {
      try {
        setLoading(true);
        setError("");
        const response = await fetch(API_ENDPOINTS.DOCUMENT_OPTIONS(workspaceId), {
          headers: { Authorization: `Bearer ${localStorage.getItem("access_token") || ""}` },
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.detail || "Không thể tải danh sách tài liệu");
        setDocuments([...(payload.files || [])].sort(sortByDocumentName));
      } catch (loadError) {
        if (loadError.name !== "AbortError") {
          setDocuments([]);
          setError(loadError.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadDocuments();
    return () => controller.abort();
  }, [workspaceId]);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const selectedSet = useMemo(() => new Set(value.map(Number)), [value]);
  const draftSet = useMemo(() => new Set(draft.map(Number)), [draft]);
  const selectedDocuments = useMemo(
    () => documents.filter((document) => selectedSet.has(Number(document.id))).sort(sortByDocumentName),
    [documents, selectedSet],
  );
  const types = useMemo(
    () => [...new Set(documents.map((document) => document.file_type?.toLowerCase()).filter(Boolean))].sort(),
    [documents],
  );
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("vi");
    return documents
      .filter((document) => !normalized || documentName(document).toLocaleLowerCase("vi").includes(normalized))
      .filter((document) => fileType === "all" || document.file_type?.toLowerCase() === fileType)
      .sort(sortByDocumentName);
  }, [documents, fileType, query]);
  const selectableVisible = filtered.filter((document) => document.status === "indexed");
  const allVisibleSelected = selectableVisible.length > 0
    && selectableVisible.every((document) => draftSet.has(Number(document.id)));

  function chooseAllDocuments() {
    setScope("all");
    setOpen(false);
    onChange([]);
  }

  function openPicker() {
    setDraft(value.map(Number));
    setQuery("");
    setFileType("all");
    setOpen(true);
  }

  function toggleDraft(documentId) {
    const id = Number(documentId);
    setDraft((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function toggleVisible() {
    const visibleIds = selectableVisible.map((document) => Number(document.id));
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      setDraft((current) => current.filter((id) => !visibleSet.has(Number(id))));
      return;
    }
    setDraft((current) => [...new Set([...current.map(Number), ...visibleIds])]);
  }

  function applySelection() {
    if (!draft.length) return;
    setScope("specific");
    onChange(draft);
    setOpen(false);
  }

  function removeSelected(documentId) {
    const next = value.filter((id) => Number(id) !== Number(documentId));
    onChange(next);
    if (!next.length) setScope("all");
  }

  function openDocument(document) {
    const documentId = Number(document?.id);
    if (!Number.isInteger(documentId) || documentId <= 0) return;
    window.open(
      buildDocumentPreviewUrl(documentId),
      "_blank",
      "noopener,noreferrer",
    );
  }

  return <fieldset disabled={disabled} className="min-w-0 space-y-3">
    <legend className="text-sm font-semibold text-slate-800">Nguồn tài liệu</legend>
    <div className="grid grid-cols-2 rounded-lg border border-slate-300 bg-slate-50 p-1 text-sm">
      <button type="button" onClick={chooseAllDocuments} className={`min-h-10 rounded-md px-3 font-medium ${scope === "all" ? "bg-white text-red-700 shadow-sm" : "text-slate-600"}`}>Toàn bộ tài liệu</button>
      <button type="button" onClick={() => { setScope("specific"); openPicker(); }} className={`min-h-10 rounded-md px-3 font-medium ${scope === "specific" ? "bg-white text-red-700 shadow-sm" : "text-slate-600"}`}>Chọn cụ thể</button>
    </div>

    {scope === "all" ? <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
      AI sẽ tìm kiếm trong tất cả tài liệu sẵn sàng của môn học.
    </div> : <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <span className="text-sm font-semibold text-slate-800">Đã chọn {value.length} tài liệu</span>
        <button type="button" onClick={openPicker} className="inline-flex items-center gap-2 text-sm font-semibold text-red-600 hover:text-red-700"><FaFolderOpen /> Thay đổi</button>
      </div>
      {selectedDocuments.length ? <div className="max-h-36 overflow-y-auto">
        {selectedDocuments.map((document) => <div key={document.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5 last:border-b-0">
          <FaFileAlt className="shrink-0 text-slate-400" />
          <button type="button" onClick={() => openDocument(document)} className="min-w-0 flex-1 truncate text-left text-sm font-medium text-slate-700 hover:text-red-600 hover:underline" title="Xem tài liệu">{documentName(document)}</button>
          <button type="button" title="Bỏ tài liệu" onClick={() => removeSelected(document.id)} className="inline-flex size-8 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"><FaTimes /></button>
        </div>)}
      </div> : <button type="button" onClick={openPicker} className="flex w-full items-center justify-center gap-2 px-4 py-5 text-sm font-semibold text-red-600"><FaFolderOpen /> Chọn ít nhất một tài liệu</button>}
    </div>}

    {open && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="document-picker-title">
      <div className="flex h-[92vh] w-full max-w-4xl flex-col bg-white shadow-2xl sm:h-[min(760px,90vh)] sm:rounded-lg">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div><h2 id="document-picker-title" className="text-xl font-bold text-slate-900">Chọn tài liệu tham chiếu</h2><p className="mt-1 text-sm text-slate-500">Tìm kiếm và chọn các tài liệu phù hợp với nội dung cần tạo.</p></div>
          <button type="button" title="Đóng" onClick={() => setOpen(false)} className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><FaTimes /></button>
        </header>

        <div className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-[minmax(0,1fr)_180px] sm:px-6">
          <label className="relative"><span className="sr-only">Tìm tài liệu</span><FaSearch className="absolute left-3 top-3.5 text-slate-400" /><input autoFocus type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo tên tài liệu..." className="w-full rounded-lg border border-slate-300 py-3 pl-10 pr-3" /></label>
          <label><span className="sr-only">Loại tài liệu</span><select value={fileType} onChange={(event) => setFileType(event.target.value)} className="w-full rounded-lg border border-slate-300 p-3"><option value="all">Tất cả định dạng</option>{types.map((type) => <option key={type} value={type}>{type.toUpperCase()}</option>)}</select></label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && <div className="flex items-center justify-center gap-2 p-12 text-slate-500"><FaSpinner className="animate-spin" /> Đang tải tài liệu...</div>}
          {!loading && error && <div className="m-5 rounded-lg bg-red-50 p-4 text-red-700">{error}</div>}
          {!loading && !error && !documents.length && <div className="p-12 text-center text-slate-500">Môn học chưa có tài liệu.</div>}
          {!loading && !error && documents.length > 0 && !filtered.length && <div className="p-12 text-center text-slate-500">Không tìm thấy tài liệu phù hợp.</div>}
          {!loading && !error && selectableVisible.length > 0 && <label className="sticky top-0 z-10 flex cursor-pointer items-center gap-3 border-b bg-slate-50 px-5 py-3 text-sm font-semibold sm:px-6"><input type="checkbox" checked={allVisibleSelected} onChange={toggleVisible} className="size-4 accent-red-600" /> Chọn tất cả kết quả đang hiển thị <span className="ml-auto text-xs font-normal text-slate-500">{selectableVisible.length} tài liệu</span></label>}
          {!loading && !error && filtered.map((document) => {
            const ready = document.status === "indexed";
            const checked = draftSet.has(Number(document.id));
            return <label key={document.id} className={`flex items-start gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 ${ready ? "cursor-pointer hover:bg-slate-50" : "cursor-not-allowed opacity-60"} ${checked ? "bg-red-50/60" : ""}`}>
              <span className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded border ${checked ? "border-red-600 bg-red-600 text-white" : "border-slate-300 bg-white"}`}><input type="checkbox" checked={checked} disabled={!ready} onChange={() => toggleDraft(document.id)} className="sr-only" />{checked && <FaCheck className="text-xs" />}</span>
              <FaFileAlt className="mt-1 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1"><button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); openDocument(document); }} className="block max-w-full break-words text-left text-sm font-semibold text-slate-800 hover:text-red-600 hover:underline" title="Xem tài liệu">{documentName(document)}</button><span className="mt-1 block text-xs text-slate-500">{STATUS_LABELS[document.status] || document.status}{document.page_count ? ` · ${document.page_count} trang` : ""}{document.file_type ? ` · ${document.file_type.toUpperCase()}` : ""}</span></span>
              {checked && <span className="shrink-0 rounded bg-red-100 px-2 py-1 text-xs font-semibold text-red-700">Đã chọn</span>}
            </label>;
          })}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-4 sm:px-6">
          <span className="text-sm font-semibold text-slate-700">Đã chọn {draft.length} tài liệu</span>
          <div className="flex gap-2"><button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 font-semibold text-slate-700 hover:bg-slate-50">Hủy</button><button type="button" disabled={!draft.length} onClick={applySelection} className="rounded-lg bg-red-600 px-5 py-2.5 font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">Áp dụng</button></div>
        </footer>
      </div>
    </div>}
  </fieldset>;
}
