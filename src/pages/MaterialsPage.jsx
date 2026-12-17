import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FaArrowRight, FaCheckCircle, FaSyncAlt } from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import MindmapTreeView from "../components/MindmapTreeView";
import ReadingStats from "../components/ReadingStats";
import "./Materials.css";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import {
  buildCourseMaterials, expandCourseMindmapNode, fetchCourseMaterials, fetchMaterialReading,
  reportMaterialReading,
} from "../services/documentApi";

const POLL_MS = 4000;
const OVERVIEW_BLOCKS = ["objectives", "keyConcepts", "importantPoints", "reviewQuestions"];
const withoutExtension = (title) => title.replace(/\.[A-Za-z0-9]{2,5}$/, "");
// The API sends UTC without a zone suffix.
const formatDate = (value) => value ? new Date(/Z|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`).toLocaleString("vi-VN") : "";
const Note = ({ children, tone = "slate" }) => tone === "red"
  ? <p role="alert" className="border-l-2 border-red-700 bg-white px-4 py-3 text-sm text-red-800">{children}</p>
  : <p role="status" className="border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-slate-500">{children}</p>;

// "Quản trị: điều hành tổ chức" -> the term and its meaning; a line without a colon is just a statement.
const upperFirst = (text) => text.charAt(0).toLocaleUpperCase("vi") + text.slice(1);
const splitTerm = (text) => {
  const at = text.indexOf(":");
  return at > 0 && at < 70 ? [text.slice(0, at).trim(), upperFirst(text.slice(at + 1).trim())] : [null, text];
};

function Terms({ items }) {
  return <dl className="terms">{items.map((item, index) => {
    const [term, meaning] = splitTerm(item);
    return <div key={index}>{term ? <><dt>{term}</dt><dd>{meaning}</dd></> : <dd className="sm:col-span-2">{meaning}</dd>}</div>;
  })}</dl>;
}
const Points = ({ items }) => <ol className="points">{items.map((item, index) => <li key={index}>{item}</li>)}</ol>;
const Ticks = ({ items }) => <ul className="ticks">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
const Asks = ({ items }) => <ol className="asks">{items.map((item, index) => <li key={index}><span>Câu {index + 1}</span>{item}</li>)}</ol>;
const readingMinutes = (words) => Math.max(1, Math.round(words / 200));

const OVERVIEW = "overview";
const TICK_SECONDS = 5;
const REPORT_EVERY_SECONDS = 30;
const wordCount = (parts) => parts.flat().filter(Boolean).join(" ").split(/\s+/).length;
// A section counts as read once its end was on screen and the reader spent this long on it: about 480 words a minute, 5 s to 2 min.
const minReadSeconds = (words) => Math.min(120, Math.max(5, Math.round(words / 8)));

function textbookSections(summary) {
  return [
    { id: OVERVIEW, title: "Tổng quan môn học", words: wordCount([summary.overview, ...OVERVIEW_BLOCKS.map((key) => summary[key] || [])]) },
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
    {summary.overview && <p className="lead">{summary.overview}</p>}
    {summary.objectives?.length > 0 && <section><h3>Mục tiêu học tập</h3><Ticks items={summary.objectives} /></section>}
    {summary.keyConcepts?.length > 0 && <section><h3>Khái niệm cần nhớ</h3><Terms items={summary.keyConcepts} /></section>}
    {summary.importantPoints?.length > 0 && <section><h3>Luận điểm quan trọng</h3><Points items={summary.importantPoints} /></section>}
    {summary.reviewQuestions?.length > 0 && <section><h3>Câu hỏi tự kiểm tra</h3><Asks items={summary.reviewQuestions} /></section>}
  </>;
}

function ChapterSection({ chapter }) {
  return <>
    {chapter.overview && <p className="lead">{chapter.overview}</p>}
    {chapter.keyConcepts?.length > 0 && <section><h3>Khái niệm chính</h3><Terms items={chapter.keyConcepts} /></section>}
    {chapter.importantPoints?.length > 0 && <section><h3>Luận điểm quan trọng</h3><Points items={chapter.importantPoints} /></section>}
  </>;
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
  const readCount = sections.filter((section) => isRead(section.id)).length;

  return <div className="gap-12 md:grid md:grid-cols-[16rem_minmax(0,1fr)]">
    <nav aria-label="Mục lục" className="mb-8 md:sticky md:top-28 md:mb-0 md:self-start">
      <p className="mb-1 text-sm font-semibold">Mục lục</p>
      <p className="mb-3 text-xs text-slate-500">Đã đọc {readCount}/{sections.length}</p>
      <div className="mb-4 h-0.5 bg-slate-200" aria-hidden="true"><div className="h-full bg-red-700 transition-all" style={{ width: `${readCount * 100 / sections.length}%` }} /></div>
      <ol className="max-h-[60vh] overflow-y-auto">
        {sections.map((section, position) => <li key={section.id}>
          <button type="button" onClick={() => open(section.id)} aria-current={section === current ? "true" : undefined} className="toc-item">
            <span>{position || "•"}</span>
            <span className="min-w-0 break-words">{section.title}</span>
            {isRead(section.id) && <FaCheckCircle role="img" aria-label="Đã đọc hết" className="mt-0.5 text-green-700" />}
          </button>
        </li>)}
      </ol>
    </nav>
    <article ref={articleRef} aria-label={current.title} className="reading min-w-0 scroll-mt-28">
      <header>
        <h2>{index > 0 && <span className="mr-3 text-red-700">{index}.</span>}{current.title}</h2>
        <p className="mt-2 text-sm text-slate-500">Phần {index + 1} trên {sections.length}, khoảng {readingMinutes(current.words)} phút đọc.</p>
      </header>
      {current.chapter ? <ChapterSection chapter={current.chapter} /> : <OverviewSection summary={summary} />}
      <footer ref={endRef} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-300 pt-5">
        <span className={`text-sm ${isRead(current.id) ? "font-medium text-green-700" : "text-slate-500"}`}>
          {isRead(current.id) ? "Bạn đã đọc hết phần này." : "Đọc đến cuối phần này để được tính là đã đọc."}
        </span>
        {next && <button type="button" onClick={() => open(next.id)} className="inline-flex items-center gap-2 border border-slate-800 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-900 hover:text-white">
          Phần tiếp: {next.title} <FaArrowRight aria-hidden="true" />
        </button>}
      </footer>
    </article>
  </div>;
}

const sectionTitle = (id) => (id === OVERVIEW ? "Tổng quan môn học" : withoutExtension(id));

function Materials({ workspaceId, canBuild, canViewStats }) {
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
    return data.reused ? null : data.added;
  }, [workspaceId]);

  if (state.loading) return <p role="status" className="text-slate-500">Đang tải học liệu…</p>;
  if (state.error) return <Note tone="red">{state.error}</Note>;
  const { data } = state;
  const buildButton = (label) => canBuild && <button type="button" onClick={start} disabled={starting} className="inline-flex items-center gap-2 rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">
    <FaSyncAlt aria-hidden="true" /> {starting ? "Đang bắt đầu…" : label}
  </button>;

  if (status === "building") {
    const { done, total } = data.progress || {};
    return <div className="max-w-xl border border-slate-300 bg-white p-6" role="status">
      <p className="font-semibold text-slate-900">Đang tạo học liệu cho môn học…</p>
      <p className="mt-1 text-sm leading-6 text-slate-600">{total ? `Đã xử lý ${done}/${total} tài liệu.` : "Đang chuẩn bị danh sách tài liệu."} Quá trình mất vài phút, bạn có thể rời trang và quay lại sau.</p>
      <div className="mt-4 h-1 bg-slate-200"><div className="h-full bg-red-700 transition-all" style={{ width: `${total ? done * 100 / total : 5}%` }} /></div>
    </div>;
  }
  if (status !== "ready") {
    return <div className="space-y-4">
      {status === "failed" && <Note tone="red">{data.error || "Lần tạo học liệu trước không thành công."}</Note>}
      {startError && <Note tone="red">{startError}</Note>}
      {status !== "failed" && <Note>{canBuild ? "Môn học này chưa có học liệu. Bấm nút bên dưới để AI đọc tài liệu của môn và tạo giáo trình tóm tắt cùng bản đồ tư duy." : "Quản trị viên chưa tạo học liệu cho môn học này."}</Note>}
      {buildButton(status === "failed" ? "Thử tạo lại" : "Tạo học liệu cho môn")}
    </div>;
  }
  const tabs = [["summary", "Giáo trình tóm tắt"], ["mindmap", "Bản đồ tư duy"], ...(canViewStats ? [["stats", "Thống kê đọc"]] : [])];
  return <>
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-slate-300">
      <div role="tablist" aria-label="Loại học liệu" className="flex gap-8">
        {tabs.map(([key, label]) =>
          <button type="button" role="tab" key={key} aria-selected={tab === key} onClick={() => setTab(key)}
            className={`-mb-px border-b-2 pb-3 text-[15px] ${tab === key ? "border-red-700 font-semibold text-slate-900" : "border-transparent font-medium text-slate-500 hover:text-slate-900"}`}>
            {label}
          </button>)}
      </div>
      <div className="pb-2">{buildButton("Cập nhật học liệu")}</div>
    </div>
    {startError && <div className="mb-4"><Note tone="red">{startError}</Note></div>}
    <p className="mb-8 text-sm text-slate-500">Tổng hợp từ {data.documents - (data.failed || 0)}/{data.documents} tài liệu của môn, cập nhật {formatDate(data.built_at)}.</p>
    {tab === "summary" && <Textbook summary={data.summary} workspaceId={workspaceId} progress={progress} onProgress={setProgress} />}
    {tab === "mindmap" && (data.mindmap
      ? <MindmapTreeView output={data.mindmap} title="Bản đồ tư duy của môn học" onExpandNode={canBuild ? expandNode : undefined} />
      : <Note>Chưa dựng được bản đồ tư duy cho môn này. {canBuild ? "Hãy cập nhật học liệu để thử lại." : ""}</Note>)}
    {tab === "stats" && <ReadingStats workspaceId={workspaceId} title={sectionTitle} />}
  </>;
}

export default function MaterialsPage() {
  const { workspaces, loading: loadingWorkspaces, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const role = localStorage.getItem("user_role");
  const canBuild = role === "admin";   // creating materials calls the AI: admins only
  const canViewStats = ["teacher", "admin"].includes(role);

  useEffect(() => {
    if (!workspaceId && workspaces.length) setWorkspaceId(workspaces[0].id);
  }, [workspaces, workspaceId]);

  return (
    <div className="materials"><Navbar /><main className="mx-auto max-w-6xl px-6 pb-20 pt-28">
      <header className="mb-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight">Học liệu</h1>
          <p className="mt-1 text-slate-600">Giáo trình tóm tắt và bản đồ tư duy của cả môn học.</p>
        </div>
        <label className="block w-full text-sm font-medium text-slate-700 sm:w-80">Môn học
          <select value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)} disabled={loadingWorkspaces} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-[15px] font-normal text-slate-900">
            {!workspaces.length && <option value="">{loadingWorkspaces ? "Đang tải…" : "Chưa có môn học"}</option>}
            {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      </header>
      {workspaceError && <div className="mb-6"><Note tone="red">{workspaceError}</Note></div>}
      {workspaceId && <section aria-label="Học liệu của môn"><Materials key={workspaceId} workspaceId={workspaceId} canBuild={canBuild} canViewStats={canViewStats} /></section>}
    </main><Footer /></div>
  );
}
