import { useCallback, useEffect, useState } from "react";
import { FaBookOpen, FaExternalLinkAlt, FaFileAlt, FaProjectDiagram, FaSyncAlt } from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import MindmapTreeView from "../components/MindmapTreeView";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import { buildCourseMaterials, buildDocumentPreviewUrl, fetchCourseMaterials, listDocuments } from "../services/documentApi";

const POLL_MS = 4000;
const OVERVIEW_BLOCKS = [
  ["objectives", "Mục tiêu học tập"], ["keyConcepts", "Khái niệm cần nhớ"],
  ["importantPoints", "Luận điểm quan trọng"], ["reviewQuestions", "Câu hỏi tự kiểm tra"],
];
const withoutExtension = (title) => title.replace(/\.[A-Za-z0-9]{2,5}$/, "");
const documentName = (document) => document.original_filename || document.filename || `Tài liệu ${document.id}`;
// The API sends UTC without a zone suffix.
const formatDate = (value) => value ? new Date(/Z|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`).toLocaleString("vi-VN") : "";
const Note = ({ children, tone = "slate" }) => <p role={tone === "red" ? "alert" : "status"} className={tone === "red" ? "rounded-lg bg-red-50 p-3 text-sm text-red-800" : "rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500"}>{children}</p>;

function List({ items }) {
  return <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
}

function Textbook({ summary }) {
  const chapters = summary.chapters || [];
  return <article className="space-y-6">
    {summary.overview && <p className="text-base leading-relaxed text-slate-800">{summary.overview}</p>}
    <div className="grid gap-4 md:grid-cols-2">
      {OVERVIEW_BLOCKS.filter(([key]) => summary[key]?.length).map(([key, label]) =>
        <section key={key} className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="mb-2 font-semibold text-slate-900">{label}</h3><List items={summary[key]} />
        </section>)}
    </div>
    {chapters.length > 0 && <section aria-label="Nội dung theo tài liệu">
      <h3 className="mb-3 text-lg font-bold text-slate-900">Nội dung theo tài liệu</h3>
      <ol className="space-y-3">
        {chapters.map((chapter, index) => <li key={index}>
          <details className="rounded-lg border border-slate-200 bg-white p-4" open={chapters.length === 1}>
            <summary className="cursor-pointer font-semibold text-slate-900">
              <span className="mr-2 text-red-700">{index + 1}.</span>{withoutExtension(chapter.title)}
            </summary>
            <div className="mt-3 space-y-3">
              {chapter.overview && <p className="text-sm leading-relaxed text-slate-700">{chapter.overview}</p>}
              {chapter.keyConcepts?.length > 0 && <div><h4 className="mb-1 text-sm font-semibold text-slate-900">Khái niệm chính</h4><List items={chapter.keyConcepts} /></div>}
              {chapter.importantPoints?.length > 0 && <div><h4 className="mb-1 text-sm font-semibold text-slate-900">Luận điểm quan trọng</h4><List items={chapter.importantPoints} /></div>}
            </div>
          </details>
        </li>)}
      </ol>
    </section>}
  </article>;
}

function Materials({ workspaceId, canBuild }) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  const [tab, setTab] = useState("summary");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");

  const load = useCallback((signal) => fetchCourseMaterials(workspaceId, signal)
    .then((data) => setState({ loading: false, data, error: "" }))
    .catch((error) => { if (error.name !== "AbortError") setState({ loading: false, data: null, error: error.message }); }), [workspaceId]);

  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, data: null, error: "" });
    setTab("summary");
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const status = state.data?.status;
  useEffect(() => {
    if (status !== "building") return undefined;
    const controller = new AbortController();
    const timer = setInterval(() => load(controller.signal), POLL_MS);
    return () => { clearInterval(timer); controller.abort(); };
  }, [status, load]);

  async function start() {
    setStarting(true);
    setStartError("");
    try { setState({ loading: false, data: await buildCourseMaterials(workspaceId), error: "" }); }
    catch (error) { setStartError(error.message); }
    finally { setStarting(false); }
  }

  if (state.loading) return <p role="status" className="text-slate-500">Đang tải học liệu…</p>;
  if (state.error) return <Note tone="red">{state.error}</Note>;
  const { data } = state;
  const buildButton = (label) => canBuild && <button type="button" onClick={start} disabled={starting} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
    <FaSyncAlt aria-hidden="true" /> {starting ? "Đang bắt đầu…" : label}
  </button>;

  if (status === "building") {
    const { done, total } = data.progress || {};
    return <div className="rounded-lg border border-slate-200 bg-white p-6" role="status">
      <p className="font-semibold text-slate-900">Đang tạo học liệu cho môn học…</p>
      <p className="mt-1 text-sm text-slate-600">{total ? `Đã xử lý ${done}/${total} tài liệu.` : "Đang chuẩn bị danh sách tài liệu."} Quá trình mất vài phút, bạn có thể rời trang và quay lại sau.</p>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-red-600 transition-all" style={{ width: `${total ? done * 100 / total : 5}%` }} /></div>
    </div>;
  }
  if (status !== "ready") {
    return <div className="space-y-4">
      {status === "failed" && <Note tone="red">{data.error || "Lần tạo học liệu trước không thành công."}</Note>}
      {startError && <Note tone="red">{startError}</Note>}
      {status !== "failed" && <Note>{canBuild ? "Môn học này chưa có học liệu. Bấm nút bên dưới để AI đọc tài liệu của môn và tạo giáo trình tóm tắt cùng bản đồ tư duy." : "Giảng viên chưa tạo học liệu cho môn học này."}</Note>}
      {buildButton(status === "failed" ? "Thử tạo lại" : "Tạo học liệu cho môn")}
    </div>;
  }
  return <>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div role="tablist" aria-label="Loại học liệu" className="flex gap-2">
        {[["summary", "Giáo trình tóm tắt", FaFileAlt], ["mindmap", "Bản đồ tư duy", FaProjectDiagram]].map(([key, label, Icon]) =>
          <button type="button" role="tab" key={key} aria-selected={tab === key} onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold ${tab === key ? "border-red-600 bg-red-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-red-300"}`}>
            <Icon aria-hidden="true" /> {label}
          </button>)}
      </div>
      {buildButton("Cập nhật học liệu")}
    </div>
    {startError && <div className="mb-4"><Note tone="red">{startError}</Note></div>}
    <p className="mb-4 text-sm text-slate-500">Tổng hợp từ {data.documents - (data.failed || 0)}/{data.documents} tài liệu của môn, cập nhật {formatDate(data.built_at)}.</p>
    {tab === "summary" ? <Textbook summary={data.summary} /> : data.mindmap
      ? <MindmapTreeView output={data.mindmap} title="Bản đồ tư duy của môn học" />
      : <Note>Chưa dựng được bản đồ tư duy cho môn này. {canBuild ? "Hãy cập nhật học liệu để thử lại." : ""}</Note>}
  </>;
}

function SourceDocuments({ workspaceId }) {
  const [documents, setDocuments] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    setDocuments(null);
    if (workspaceId) listDocuments(workspaceId, controller.signal).then(setDocuments).catch(() => setDocuments([]));
    return () => controller.abort();
  }, [workspaceId]);
  if (!documents?.length) return null;
  return <details className="mt-8 rounded-lg border border-slate-200 bg-white p-4">
    <summary className="cursor-pointer font-semibold text-slate-800">Tài liệu của môn ({documents.length})</summary>
    <ul className="mt-3 grid gap-1 sm:grid-cols-2">
      {[...documents].sort((a, b) => documentName(a).localeCompare(documentName(b), "vi", { numeric: true, sensitivity: "base" })).map((document) =>
        <li key={document.id}><a href={buildDocumentPreviewUrl(document.id)} target="_blank" rel="noreferrer" className="flex items-start gap-2 rounded px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50 hover:text-red-700">
          <FaFileAlt className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" /><span className="min-w-0 break-words">{documentName(document)}</span><FaExternalLinkAlt className="mt-1 shrink-0 text-slate-300" size={10} aria-hidden="true" />
        </a></li>)}
    </ul>
  </details>;
}

export default function MaterialsPage() {
  const { workspaces, loading: loadingWorkspaces, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const canBuild = ["teacher", "admin"].includes(localStorage.getItem("user_role"));

  useEffect(() => {
    if (!workspaceId && workspaces.length) setWorkspaceId(workspaces[0].id);
  }, [workspaces, workspaceId]);

  return (
    <div className="min-h-screen shrink-0 bg-slate-50 pt-24"><Navbar /><main className="container mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6">
        <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900"><FaBookOpen className="text-red-600" /> Học liệu</h1>
        <p className="mt-2 text-slate-600">Giáo trình tóm tắt và bản đồ tư duy của cả môn học.</p>
      </header>
      {workspaceError && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{workspaceError}</p>}
      <label className="mb-6 block max-w-md text-sm font-medium text-slate-700">Môn học
        <select value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)} disabled={loadingWorkspaces} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
          {!workspaces.length && <option value="">{loadingWorkspaces ? "Đang tải…" : "Chưa có môn học"}</option>}
          {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {workspaceId && <section aria-label="Học liệu của môn"><Materials key={workspaceId} workspaceId={workspaceId} canBuild={canBuild} /></section>}
      <SourceDocuments workspaceId={workspaceId} />
    </main><Footer /></div>
  );
}
