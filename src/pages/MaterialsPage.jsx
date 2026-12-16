import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FaArrowRight, FaBookOpen, FaChartBar, FaCheckCircle, FaExternalLinkAlt, FaFileAlt, FaProjectDiagram, FaSyncAlt } from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import MindmapTreeView from "../components/MindmapTreeView";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import {
  buildCourseMaterials, buildDocumentPreviewUrl, expandCourseMindmapNode, fetchCourseMaterials, fetchMaterialReading,
  fetchMaterialReadingStats, listDocuments, reportMaterialReading,
} from "../services/documentApi";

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

const OVERVIEW = "overview";
const TICK_SECONDS = 5;
const REPORT_EVERY_SECONDS = 30;
const wordCount = (parts) => parts.flat().filter(Boolean).join(" ").split(/\s+/).length;
// A section counts as read once its end was on screen and the reader spent this long on it: about 480 words a minute, 5 s to 2 min.
const minReadSeconds = (words) => Math.min(120, Math.max(5, Math.round(words / 8)));

function textbookSections(summary) {
  return [
    { id: OVERVIEW, title: "Tổng quan môn học", words: wordCount([summary.overview, ...OVERVIEW_BLOCKS.map(([key]) => summary[key] || [])]) },
    ...(summary.chapters || []).map((chapter) => ({
      id: chapter.title, title: withoutExtension(chapter.title), chapter,
      words: wordCount([chapter.overview, chapter.keyConcepts || [], chapter.importantPoints || []]),
    })),
  ];
}

// Counts the seconds the page is visible on one section, reports them every 30 s and when the reader leaves,
// and reports the section as finished once its end has been on screen long enough.
function useReadingTracker(workspaceId, section, endRef, minSeconds, onProgress) {
  useEffect(() => {
    if (!workspaceId || !section) return undefined;
    let active = 0;
    let unsent = 0;
    let seenEnd = false;
    let finished = false;
    const send = (completed = false) => {
      if (!unsent && !completed) return;
      const seconds = unsent;
      unsent = 0;
      reportMaterialReading(workspaceId, { section, seconds, completed }).then(onProgress).catch(() => {});
    };
    const check = () => {
      if (seenEnd && !finished && active >= minSeconds) {
        finished = true;
        send(true);
      }
    };
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      active += TICK_SECONDS;
      unsent += TICK_SECONDS;
      check();
      if (unsent >= REPORT_EVERY_SECONDS) send();
    }, TICK_SECONDS * 1000);
    const observer = typeof IntersectionObserver === "function" && endRef.current
      ? new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { seenEnd = true; check(); } })
      : null;
    if (observer) observer.observe(endRef.current);
    const flush = () => { if (document.visibilityState === "hidden") send(); };
    document.addEventListener("visibilitychange", flush);
    return () => {
      clearInterval(timer);
      if (observer) observer.disconnect();
      document.removeEventListener("visibilitychange", flush);
      send();
    };
  }, [workspaceId, section, endRef, minSeconds, onProgress]);
}

function OverviewSection({ summary }) {
  return <>
    {summary.overview && <p className="text-base leading-relaxed text-slate-800">{summary.overview}</p>}
    <div className="grid gap-4 md:grid-cols-2">
      {OVERVIEW_BLOCKS.filter(([key]) => summary[key]?.length).map(([key, label]) =>
        <section key={key} className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="mb-2 font-semibold text-slate-900">{label}</h3><List items={summary[key]} />
        </section>)}
    </div>
  </>;
}

function ChapterSection({ chapter }) {
  return <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
    {chapter.overview && <p className="leading-relaxed text-slate-700">{chapter.overview}</p>}
    {chapter.keyConcepts?.length > 0 && <div><h4 className="mb-1 font-semibold text-slate-900">Khái niệm chính</h4><List items={chapter.keyConcepts} /></div>}
    {chapter.importantPoints?.length > 0 && <div><h4 className="mb-1 font-semibold text-slate-900">Luận điểm quan trọng</h4><List items={chapter.importantPoints} /></div>}
  </div>;
}

function Textbook({ summary, workspaceId, progress, onProgress }) {
  const sections = useMemo(() => textbookSections(summary), [summary]);
  const [currentId, setCurrentId] = useState(OVERVIEW);
  const articleRef = useRef(null);
  const endRef = useRef(null);
  const index = Math.max(0, sections.findIndex((section) => section.id === currentId));
  const current = sections[index];
  const next = sections[index + 1];
  useReadingTracker(workspaceId, current.id, endRef, minReadSeconds(current.words), onProgress);
  const open = (id) => {
    setCurrentId(id);
    articleRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };
  const isRead = (id) => Boolean(progress[id]?.completed_at);

  return <div className="gap-6 md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
    <nav aria-label="Mục lục" className="mb-6 md:sticky md:top-28 md:mb-0 md:self-start">
      <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Mục lục · đã đọc {sections.filter((section) => isRead(section.id)).length}/{sections.length}</p>
      <ol className="space-y-1">
        {sections.map((section, position) => <li key={section.id}>
          <button type="button" onClick={() => open(section.id)} aria-current={section === current ? "true" : undefined}
            className={`flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm ${section === current ? "bg-red-50 font-semibold text-red-800" : "text-slate-700 hover:bg-slate-100"}`}>
            <span className="w-5 shrink-0 text-slate-400">{position || "•"}</span>
            <span className="min-w-0 flex-1 break-words">{section.title}</span>
            {isRead(section.id) && <FaCheckCircle role="img" aria-label="Đã đọc hết" className="mt-0.5 shrink-0 text-green-600" />}
          </button>
        </li>)}
      </ol>
    </nav>
    <article ref={articleRef} aria-label={current.title} className="min-w-0 scroll-mt-28 space-y-4">
      <h3 className="text-lg font-bold text-slate-900">{index > 0 && <span className="mr-2 text-red-700">{index}.</span>}{current.title}</h3>
      {current.chapter ? <ChapterSection chapter={current.chapter} /> : <OverviewSection summary={summary} />}
      <div ref={endRef} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <span className={`text-sm ${isRead(current.id) ? "font-medium text-green-700" : "text-slate-500"}`}>
          {isRead(current.id) ? "Bạn đã đọc hết phần này." : "Đọc đến cuối phần này để được tính là đã đọc."}
        </span>
        {next && <button type="button" onClick={() => open(next.id)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-red-300">
          Phần tiếp: {next.title} <FaArrowRight aria-hidden="true" />
        </button>}
      </div>
    </article>
  </div>;
}

const formatDuration = (seconds) => {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return seconds ? "< 1 phút" : "0 phút";
  return minutes < 60 ? `${minutes} phút` : `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;
};

function ReadingStats({ workspaceId }) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  useEffect(() => {
    const controller = new AbortController();
    fetchMaterialReadingStats(workspaceId, controller.signal)
      .then((data) => setState({ loading: false, data, error: "" }))
      .catch((error) => { if (error.name !== "AbortError") setState({ loading: false, data: null, error: error.message }); });
    return () => controller.abort();
  }, [workspaceId]);
  if (state.loading) return <p role="status" className="text-slate-500">Đang tải thống kê…</p>;
  if (state.error) return <Note tone="red">{state.error}</Note>;
  const { sections, enrolled, per_section: perSection, students } = state.data;
  const title = (id) => id === OVERVIEW ? "Tổng quan môn học" : withoutExtension(id);
  const percent = (count) => enrolled ? `${Math.round(count * 100 / enrolled)}%` : "–";
  const finishedAll = students.filter((student) => student.completed === sections.length).length;
  const cell = "border-b border-slate-100 px-3 py-2";

  return <div className="space-y-6">
    <div className="grid gap-3 sm:grid-cols-3">
      {[["Sinh viên của môn", enrolled], ["Đã mở giáo trình", `${students.length} (${percent(students.length)})`], ["Đọc hết mọi phần", `${finishedAll} (${percent(finishedAll)})`]].map(([label, value]) =>
        <div key={label} className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-sm text-slate-500">{label}</div><div className="mt-1 text-2xl font-bold text-slate-900">{value}</div></div>)}
    </div>
    <section aria-label="Theo từng phần" className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-slate-600"><tr><th className={cell}>Phần</th><th className={cell}>Đã mở</th><th className={cell}>Đọc hết</th><th className={cell}>Tỉ lệ đọc hết</th></tr></thead>
        <tbody>{perSection.map((row) => <tr key={row.section}>
          <td className={cell}>{title(row.section)}</td><td className={cell}>{row.readers}</td><td className={cell}>{row.completed}</td><td className={cell}>{percent(row.completed)}</td>
        </tr>)}</tbody>
      </table>
    </section>
    <section aria-label="Theo từng sinh viên" className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      {students.length === 0 ? <p className="p-6 text-center text-slate-500">Chưa có sinh viên nào mở giáo trình.</p> : <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-slate-600"><tr><th className={cell}>Sinh viên</th><th className={cell}>Đã đọc hết</th><th className={cell}>Thời gian đọc</th><th className={cell}>Lần đọc gần nhất</th></tr></thead>
        <tbody>{students.map((student) => <tr key={student.username}>
          <td className={cell}><div className="font-medium text-slate-900">{student.full_name || student.username}</div>{student.full_name && <div className="text-xs text-slate-500">{student.username}</div>}</td>
          <td className={cell} title={sections.filter((id) => !student.sections[id]?.completed_at).map((id) => `Chưa xong: ${title(id)}`).join("\n")}>
            {student.completed}/{sections.length}
            <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-green-600" style={{ width: `${student.completed * 100 / sections.length}%` }} /></div>
          </td>
          <td className={cell}>{formatDuration(student.seconds)}</td>
          <td className={cell}>{formatDate(student.last_at)}</td>
        </tr>)}</tbody>
      </table>}
    </section>
  </div>;
}

function Materials({ workspaceId, canBuild }) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  const [tab, setTab] = useState("summary");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [progress, setProgress] = useState({});

  const load = useCallback((signal) => fetchCourseMaterials(workspaceId, signal)
    .then((data) => setState({ loading: false, data, error: "" }))
    .catch((error) => { if (error.name !== "AbortError") setState({ loading: false, data: null, error: error.message }); }), [workspaceId]);

  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, data: null, error: "" });
    setTab("summary");
    setProgress({});
    load(controller.signal);
    fetchMaterialReading(workspaceId, controller.signal).then(setProgress).catch(() => {});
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

  const expandNode = useCallback(async (node) => {
    const data = await expandCourseMindmapNode(workspaceId, node.id);
    setState({ loading: false, data, error: "" });
    return data.added;
  }, [workspaceId]);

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
        {[["summary", "Giáo trình tóm tắt", FaFileAlt], ["mindmap", "Bản đồ tư duy", FaProjectDiagram], ...(canBuild ? [["stats", "Thống kê đọc", FaChartBar]] : [])].map(([key, label, Icon]) =>
          <button type="button" role="tab" key={key} aria-selected={tab === key} onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold ${tab === key ? "border-red-600 bg-red-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-red-300"}`}>
            <Icon aria-hidden="true" /> {label}
          </button>)}
      </div>
      {buildButton("Cập nhật học liệu")}
    </div>
    {startError && <div className="mb-4"><Note tone="red">{startError}</Note></div>}
    <p className="mb-4 text-sm text-slate-500">Tổng hợp từ {data.documents - (data.failed || 0)}/{data.documents} tài liệu của môn, cập nhật {formatDate(data.built_at)}.</p>
    {tab === "summary" && <Textbook summary={data.summary} workspaceId={workspaceId} progress={progress} onProgress={setProgress} />}
    {tab === "mindmap" && (data.mindmap
      ? <MindmapTreeView output={data.mindmap} title="Bản đồ tư duy của môn học" onExpandNode={canBuild ? expandNode : undefined} />
      : <Note>Chưa dựng được bản đồ tư duy cho môn này. {canBuild ? "Hãy cập nhật học liệu để thử lại." : ""}</Note>)}
    {tab === "stats" && <ReadingStats workspaceId={workspaceId} />}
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
