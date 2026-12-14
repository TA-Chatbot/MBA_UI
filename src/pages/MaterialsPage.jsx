import { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import { FaBookOpen, FaExternalLinkAlt, FaFileAlt, FaProjectDiagram, FaSearch } from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import MindmapTreeView from "../components/MindmapTreeView";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import {
  buildDocumentPreviewUrl,
  fetchDocumentAutoMindmap,
  fetchDocumentMindmap,
  fetchDocumentStudySummary,
  fetchDocumentSummary,
  listDocuments,
  regenerateDocumentStudySummary,
} from "../services/documentApi";

const PAGE = 20;
const STUDY_SECTIONS = [
  ["objectives", "Mục tiêu học tập"], ["keyConcepts", "Khái niệm cần nhớ"],
  ["importantPoints", "Luận điểm quan trọng"], ["examples", "Ví dụ minh họa"],
  ["commonMistakes", "Điểm dễ nhầm"], ["reviewQuestions", "Câu hỏi tự kiểm tra"],
];

const documentName = (document) => document.original_filename || document.filename || `Tài liệu ${document.id}`;

function useLoaded(load, key) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, data: null, error: "" });
    load(controller.signal)
      .then((data) => setState({ loading: false, data, error: "" }))
      .catch((error) => { if (error.name !== "AbortError") setState({ loading: false, data: null, error: error.message }); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

function StudySummary({ documentId }) {
  const { loading, data, error } = useLoaded((signal) => fetchDocumentStudySummary(documentId, signal), documentId);
  const [fresh, setFresh] = useState(null);
  const [regenerating, setRegenerating] = useState(false);
  const [regenerateError, setRegenerateError] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const canRegenerate = ["teacher", "admin"].includes(localStorage.getItem("user_role"));
  if (loading) return <p role="status" className="text-slate-500">Đang tạo tóm tắt (lần đầu có thể mất khoảng 1 phút)…</p>;
  const summary = fresh?.summary ?? data?.summary;
  // summary === null: the document has no section summaries either, so there is nothing to expand.
  if (!error && summary === null) return <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-slate-500">Tài liệu này chưa có tóm tắt.</p>;

  const regenerate = () => {
    setRegenerating(true);
    setRegenerateError("");
    regenerateDocumentStudySummary(documentId)
      .then(setFresh)
      .catch((reason) => setRegenerateError(reason.message))
      .finally(() => setRegenerating(false));
  };

  return <>
    {error && !fresh && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {summary && <article className="mb-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold text-slate-900">Tóm tắt bài học</h3>
        {canRegenerate && <button type="button" onClick={regenerate} disabled={regenerating} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-red-300 disabled:opacity-60">
          {regenerating ? "Đang tạo lại…" : "Tạo lại tóm tắt"}
        </button>}
      </div>
      {regenerateError && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{regenerateError}</p>}
      {summary.overview && <p className="mb-4 leading-relaxed text-slate-700">{summary.overview}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {STUDY_SECTIONS.filter(([key]) => summary[key]?.length).map(([key, label]) =>
          <section key={key} className="rounded-lg border border-slate-200 bg-white p-4">
            <h4 className="mb-2 font-semibold text-slate-900">{label}</h4>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
              {summary[key].map((item, index) => <li key={index}>{item}</li>)}
            </ul>
          </section>)}
      </div>
      {summary.sources?.length > 0 && <p className="mt-4 text-sm text-slate-500">Nguồn: {summary.sources.join(", ")}</p>}
    </article>}
    <details open={detailsOpen} className="rounded-lg border border-slate-200 bg-white p-4">
      {/* Controlled so the section summaries are fetched only once the reader opens them. */}
      <summary onClick={(event) => { event.preventDefault(); setDetailsOpen(!detailsOpen); }} className="cursor-pointer font-semibold text-slate-800">Tóm tắt chi tiết từng phần</summary>
      {detailsOpen && <div className="mt-4"><SectionSummaries documentId={documentId} /></div>}
    </details>
  </>;
}

function SectionSummaries({ documentId }) {
  const { loading, data, error } = useLoaded((signal) => fetchDocumentSummary(documentId, signal), documentId);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [documentId]);
  if (loading) return <p role="status" className="text-slate-500">Đang tải tóm tắt…</p>;
  if (error) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>;
  const sections = data?.sections || [];
  if (!sections.length) return <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-slate-500">Tài liệu này chưa có tóm tắt.</p>;
  return <>
    <p className="mb-3 text-sm text-slate-500">{sections.length} phần, sắp theo thứ tự trong tài liệu.</p>
    <ol className="space-y-3">
      {sections.slice(0, shown).map((section, index) => <li key={index} className="flex gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-50 text-xs font-bold text-red-700">{index + 1}</span>
        <div className="min-w-0 break-words text-sm leading-relaxed text-slate-700 [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"><ReactMarkdown>{section.summary}</ReactMarkdown></div>
      </li>)}
    </ol>
    {shown < sections.length && <button type="button" onClick={() => setShown(shown + PAGE)} className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-red-300">
      Xem thêm {Math.min(PAGE, sections.length - shown)} phần
    </button>}
  </>;
}

function Mindmap({ documentId }) {
  // A mindmap the teacher published wins; otherwise the one the AI drew from the study summary.
  const { loading, data, error } = useLoaded(
    async (signal) => (await fetchDocumentMindmap(documentId, signal)) || { auto: await fetchDocumentAutoMindmap(documentId, signal) },
    documentId,
  );
  if (loading) return <p role="status" className="text-slate-500">Đang tải bản đồ tư duy (lần đầu có thể mất khoảng 1 phút)…</p>;
  if (error) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>;
  if (data.auto) {
    if (!data.auto.mindmap) return <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-slate-500">Tài liệu này chưa có tóm tắt nên chưa có bản đồ tư duy.</p>;
    return <>
      <p className="mb-2 text-xs text-slate-500">Bản đồ tư duy tạo tự động từ tóm tắt</p>
      <MindmapTreeView output={data.auto.mindmap} title="Bản đồ tư duy của tài liệu" />
    </>;
  }
  const output = data.artifact?.payload;
  return <MindmapTreeView output={output} sources={output?.evidence || data.artifact?.evidence || []} title="Bản đồ tư duy của tài liệu" />;
}

export default function MaterialsPage() {
  const { workspaces, loading: loadingWorkspaces, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [tab, setTab] = useState("summary");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!workspaceId && workspaces.length) setWorkspaceId(workspaces[0].id);
  }, [workspaces, workspaceId]);
  useEffect(() => setSelectedId(null), [workspaceId]);

  const { loading, data: documents, error } = useLoaded(
    (signal) => (workspaceId ? listDocuments(workspaceId, signal) : Promise.resolve([])), workspaceId,
  );
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("vi");
    return [...(documents || [])]
      .filter((document) => !needle || documentName(document).toLocaleLowerCase("vi").includes(needle))
      .sort((a, b) => documentName(a).localeCompare(documentName(b), "vi", { numeric: true, sensitivity: "base" }));
  }, [documents, query]);
  const selected = (documents || []).find((document) => document.id === selectedId);

  return (
    <div className="min-h-screen bg-slate-50 pt-24"><Navbar /><main className="container mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6">
        <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900"><FaBookOpen className="text-red-600" /> Học liệu</h1>
        <p className="mt-2 text-slate-600">Tóm tắt và bản đồ tư duy của từng tài liệu trong môn học của bạn.</p>
      </header>
      {workspaceError && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{workspaceError}</p>}
      <label className="mb-5 block max-w-md text-sm font-medium text-slate-700">Môn học
        <select value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)} disabled={loadingWorkspaces} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
          {!workspaces.length && <option value="">{loadingWorkspaces ? "Đang tải…" : "Chưa có môn học"}</option>}
          {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section aria-label="Danh sách tài liệu" className="h-fit rounded-lg border border-slate-200 bg-white p-4">
          <label className="relative block"><FaSearch className="absolute left-3 top-3.5 text-slate-400" aria-hidden="true" />
            <input type="search" aria-label="Tìm tài liệu" placeholder="Tìm tài liệu…" value={query} onChange={(event) => setQuery(event.target.value)} className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 text-sm" /></label>
          {loading && <p role="status" className="mt-4 text-sm text-slate-500">Đang tải tài liệu…</p>}
          {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          {!loading && !error && !visible.length && <p className="mt-4 text-sm text-slate-500">{documents?.length ? "Không có tài liệu phù hợp." : "Môn học này chưa có tài liệu."}</p>}
          <ul className="mt-3 max-h-[28rem] space-y-1 overflow-y-auto">
            {visible.map((document) => <li key={document.id}>
              <button type="button" onClick={() => setSelectedId(document.id)} aria-current={document.id === selectedId ? "true" : undefined}
                className={`flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm ${document.id === selectedId ? "bg-red-50 font-semibold text-red-700" : "text-slate-700 hover:bg-slate-50"}`}>
                <FaFileAlt className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" /><span className="min-w-0 break-words">{documentName(document)}</span>
              </button>
            </li>)}
          </ul>
        </section>
        <section aria-label="Học liệu của tài liệu" className="min-w-0">
          {!selected ? <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-12 text-center text-slate-500">Chọn một tài liệu để xem tóm tắt và bản đồ tư duy.</div> : <>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <h2 className="min-w-0 break-words text-xl font-bold text-slate-900">{documentName(selected)}</h2>
              <a href={buildDocumentPreviewUrl(selected.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold text-red-700 hover:underline">Mở tài liệu <FaExternalLinkAlt size={12} /></a>
            </div>
            <div role="tablist" aria-label="Loại học liệu" className="mb-4 flex gap-2">
              {[["summary", "Tóm tắt", FaFileAlt], ["mindmap", "Bản đồ tư duy", FaProjectDiagram]].map(([key, label, Icon]) =>
                <button type="button" role="tab" key={key} aria-selected={tab === key} onClick={() => setTab(key)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold ${tab === key ? "border-red-600 bg-red-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-red-300"}`}>
                  <Icon aria-hidden="true" /> {label}
                </button>)}
            </div>
            {tab === "summary" ? <StudySummary key={selected.id} documentId={selected.id} /> : <Mindmap documentId={selected.id} />}
          </>}
        </section>
      </div>
    </main><Footer /></div>
  );
}
