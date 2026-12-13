import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleStop,
  ExternalLink,
  FileText,
  Globe2,
  Goal,
  LoaderCircle,
  MessageSquareText,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Users,
  Volume2,
} from "lucide-react";
import Navbar from "./Navbar";
import Footer from "./Footer";
import DocumentSelector from "../components/DocumentSelector";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import { linkifyInlineCitations, preprocessTextForTTS, sourceForCitation } from "../utils/citations";
import { textToSpeech } from "../services/amiApi";
import {
  endModuleSession,
  getModuleSession,
  sendModuleTurn,
  startProfileSession,
} from "../services/agentModulesApi";

const ROLE_META = {
  ami: { label: "Ami Seminar", initials: "AI", colors: "border-red-200 bg-red-50 text-red-700" },
  student: { label: "Bạn", initials: "B", colors: "border-slate-900 bg-slate-900 text-white" },
  moderator: { label: "Điều phối viên", initials: "ĐP", colors: "border-violet-200 bg-violet-50 text-violet-700" },
  expert: { label: "Chuyên gia", initials: "CG", colors: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  devils_advocate: { label: "Người phản biện", initials: "PB", colors: "border-amber-200 bg-amber-50 text-amber-700" },
  socratic: { label: "Người gợi mở", initials: "GS", colors: "border-cyan-200 bg-cyan-50 text-cyan-700" },
};

function roleMeta(role) {
  return ROLE_META[role] || { label: role, initials: "AI", colors: "border-slate-200 bg-slate-50 text-slate-700" };
}

function sourceProviderLabel(provider) {
  if (provider === "internal") return "Tài liệu nội bộ";
  if (provider === "arxiv") return "arXiv";
  if (provider === "semantic_scholar") return "Semantic Scholar";
  if (provider === "google") return "Google";
  return provider || "Nguồn";
}

function SourceCard({ source }) {
  const isExternal = source.provider && source.provider !== "internal";
  return (
    <div id={`seminar-source-${source.citation_id}`} className={`scroll-mt-28 border bg-white p-3 text-sm ${isExternal ? "border-blue-200" : "border-slate-200"}`}>
      <div className="flex gap-2">
        <span className="font-bold text-blue-700">[{source.citation_id}]</span>
        <strong className="line-clamp-2 min-w-0 leading-5 text-slate-700">{source.title}</strong>
      </div>
      <p className="mt-1 flex flex-wrap gap-1.5 pl-6 text-xs text-slate-500">
        <span className={`rounded px-1.5 py-0.5 font-semibold ${isExternal ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600"}`}>{sourceProviderLabel(source.provider)}</span>
        {source.page ? <span>Trang {source.page}</span> : null}
        {source.published_date ? <span>{source.published_date}</span> : null}
        {source.citation_count ? <span>{source.citation_count} trích dẫn</span> : null}
      </p>
      <div className="mt-2 flex flex-wrap gap-3 pl-6">
        {source.document_id && <Link target="_blank" to={`/document-viewer/${source.document_id}?page=${source.page || 1}`} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">Xem tài liệu <ExternalLink size={12} /></Link>}
        {source.url && <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">Mở nguồn <ExternalLink size={12} /></a>}
        {source.pdf_url && <a href={source.pdf_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">PDF <ExternalLink size={12} /></a>}
      </div>
    </div>
  );
}

function SeminarMessage({ message, index, onSpeak, onStopSpeaking, sources, speakingKey }) {
  const meta = roleMeta(message.role);
  const isStudent = message.role === "student";
  const messageKey = `${message.role}-${index}`;
  const speaking = speakingKey === messageKey;
  const citationComponents = {
    a({ href, children, ...props }) {
      const match = /^#source-(\d+)$/.exec(href || "");
      if (!match) return <a href={href} target="_blank" rel="noreferrer" className="text-blue-700 underline" {...props}>{children}</a>;
      const source = sourceForCitation(sources, Number(match[1]));
      return <a href={`#seminar-source-${match[1]}`} title={source?.title || `Nguồn ${match[1]}`} className="mx-0.5 inline-flex min-w-5 items-center justify-center rounded bg-blue-100 px-1 text-xs font-bold text-blue-800 hover:bg-blue-200">{children}</a>;
    },
  };

  return (
    <article className={`flex gap-3 ${isStudent ? "flex-row-reverse" : ""}`}>
      <div className={`flex size-9 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${meta.colors}`}>{meta.initials}</div>
      <div className={`min-w-0 max-w-[88%] ${isStudent ? "text-right" : ""}`}>
        <div className={`mb-1.5 flex items-center gap-2 ${isStudent ? "justify-end" : ""}`}>
          <span className="text-sm font-semibold text-slate-800">{meta.label}</span>
          <span className="text-xs text-slate-400">#{index + 1}</span>
          {!isStudent && (
            <button
              type="button"
              title={speaking ? "Dừng đọc" : "Đọc nội dung"}
              onClick={() => speaking ? onStopSpeaking() : onSpeak(message.content, messageKey)}
              className={`inline-flex size-7 items-center justify-center rounded border text-xs transition ${speaking ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:text-red-700"}`}
            >
              {speaking ? <Square size={13} /> : <Volume2 size={14} />}
            </button>
          )}
        </div>
        <div className={`rounded-lg border px-4 py-3 text-left shadow-sm ${isStudent ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
          <div className="seminar-markdown break-words text-[15px] leading-7">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={citationComponents}>
              {linkifyInlineCitations(message.content, sources)}
            </ReactMarkdown>
          </div>
        </div>
      </div>
    </article>
  );
}

function SetupView({
  busy,
  includeExternalResearch,
  learningGoal,
  selectedDocumentIds,
  setIncludeExternalResearch,
  setLearningGoal,
  setSelectedDocumentIds,
  setTopic,
  setWorkspaceId,
  startSeminar,
  topic,
  workspaceId,
  workspaceLoading,
  workspaces,
}) {
  const selectedWorkspace = workspaces.find((item) => String(item.id) === String(workspaceId));
  return (
    <form onSubmit={startSeminar} className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="h-fit space-y-4 rounded-lg bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600"><MessageSquareText size={21} /></div>
          <div><h2 className="text-lg font-bold text-slate-900">Thiết lập seminar</h2><p className="mt-1 text-sm text-slate-500">Chọn môn học, tài liệu và chủ đề thảo luận.</p></div>
        </div>

        <div className="space-y-4">
          <label className="block">
            <span className="block text-sm font-medium text-slate-700">Môn học</span>
            <div className="relative"><BookOpen className="pointer-events-none absolute left-3.5 top-3.5 text-slate-400" size={18} /><select value={workspaceId} onChange={(event) => { setWorkspaceId(event.target.value); setSelectedDocumentIds([]); }} disabled={workspaceLoading} className="h-12 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-11 pr-10 text-sm font-medium text-slate-800 outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-100"><option value="">Chọn môn học</option>{workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3.5 top-3.5 text-slate-400" size={18} /></div>
          </label>
          <label className="block">
            <span className="flex items-center justify-between gap-4 text-sm font-medium text-slate-700"><span>Chủ đề seminar <span className="text-red-600">*</span></span><span className="font-normal text-slate-400">{topic.length}/500</span></span>
            <textarea required minLength={5} maxLength={500} rows={5} value={topic} onChange={(event) => setTopic(event.target.value)} className="mt-1 w-full resize-none rounded-lg border border-slate-300 p-3 text-sm leading-6 outline-none transition placeholder:text-slate-400 focus:border-red-500 focus:ring-2 focus:ring-red-100" placeholder="Ví dụ: AI tạo sinh thay đổi lợi thế cạnh tranh của doanh nghiệp như thế nào?" />
          </label>
          <label className="block">
            <span className="flex items-center gap-2 text-sm font-medium text-slate-700"><Goal size={16} className="text-slate-500" /> Mục tiêu thảo luận <span className="font-normal text-slate-400">(không bắt buộc)</span></span>
            <textarea rows={3} maxLength={1000} value={learningGoal} onChange={(event) => setLearningGoal(event.target.value)} className="mt-1 w-full resize-none rounded-lg border border-slate-300 p-3 text-sm leading-6 outline-none transition placeholder:text-slate-400 focus:border-red-500 focus:ring-2 focus:ring-red-100" placeholder="Kết quả hoặc góc nhìn bạn muốn đạt được sau buổi seminar" />
          </label>
          <DocumentSelector workspaceId={workspaceId} value={selectedDocumentIds} onChange={setSelectedDocumentIds} disabled={busy} />
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <input type="checkbox" checked={includeExternalResearch} onChange={(event) => setIncludeExternalResearch(event.target.checked)} className="mt-1 size-4 accent-red-600" />
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Globe2 size={16} className="text-slate-500" /> Tìm thêm nguồn học thuật bên ngoài</span>
              {/* <span className="mt-1 block text-xs leading-5 text-slate-500">Bổ sung arXiv/Semantic Scholar nếu connector đang bật trong backend.</span> */}
            </span>
          </label>
        </div>
        <button disabled={busy || !workspaceId || topic.trim().length < 5} className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 p-3 font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <><LoaderCircle size={18} className="animate-spin" /> Đang chuẩn bị...</> : <>Bắt đầu seminar <ArrowRight size={18} /></>}</button>
      </div>

      <aside className="h-fit rounded-lg bg-white p-6 shadow-sm">
        <div>
          <span className="text-xs font-bold uppercase text-red-600">Tổng quan phiên</span>
          <h3 className="mt-3 break-words text-2xl font-bold text-slate-900">{topic.trim() || "Buổi seminar mới"}</h3>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Ami sẽ đọc nguồn, xây dựng chương trình và điều phối các vai trò phản biện trong một phiên thảo luận có dẫn chứng.</p>
          <div className="mt-6 grid gap-3 text-sm md:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-4"><BookOpen size={18} className="mb-2 text-slate-400" /><p className="font-semibold text-slate-700">Môn học</p><p className="mt-1 text-slate-500">{selectedWorkspace?.name || "Chưa chọn"}</p></div>
            <div className="rounded-lg bg-slate-50 p-4"><FileText size={18} className="mb-2 text-slate-400" /><p className="font-semibold text-slate-700">Phạm vi tài liệu</p><p className="mt-1 text-slate-500">{selectedDocumentIds.length ? `${selectedDocumentIds.length} tài liệu đã chọn` : "Toàn bộ tài liệu môn học"}</p></div>
            <div className="rounded-lg bg-slate-50 p-4"><Globe2 size={18} className="mb-2 text-slate-400" /><p className="font-semibold text-slate-700">Nguồn bên ngoài</p><p className="mt-1 text-slate-500">{includeExternalResearch ? "Có tìm thêm học thuật" : "Chỉ dùng nguồn nội bộ"}</p></div>
          </div>
        </div>
      </aside>
    </form>
  );
}

export default function SeminarPage() {
  const { workspaces, loading: workspaceLoading, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const [topic, setTopic] = useState("");
  const [learningGoal, setLearningGoal] = useState("");
  const [selectedDocumentIds, setSelectedDocumentIds] = useState([]);
  const [includeExternalResearch, setIncludeExternalResearch] = useState(false);
  const [session, setSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [speakingKey, setSpeakingKey] = useState(null);
  const messageEndRef = useRef(null);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);

  useEffect(() => { if (!workspaceId && workspaces.length) setWorkspaceId(workspaces[0].id); }, [workspaceId, workspaces]);
  useEffect(() => { messageEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, busy]);
  useEffect(() => () => stopSpeaking(), []);

  const state = session?.state;
  const isFinished = state?.status === "completed";
  const canSend = state?.status === "active";
  const sources = useMemo(() => [...new Map((state?.evidence || []).map((source) => [source.citation_id, source])).values()], [state?.evidence]);
  const externalSources = useMemo(() => sources.filter((source) => source.provider && source.provider !== "internal"), [sources]);
  const internalSources = useMemo(() => sources.filter((source) => !source.provider || source.provider === "internal"), [sources]);

  function messagesFromSession(currentSession) {
    const currentState = currentSession?.state || {};
    return [...(currentState.opening ? [{ role: "ami", content: currentState.opening }] : []), ...(currentState.transcript || [])];
  }

  async function refreshSession(sessionId) {
    const latest = await getModuleSession(sessionId);
    setSession(latest);
    setMessages(messagesFromSession(latest));
    return latest;
  }

  function stopSpeaking() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeakingKey(null);
  }

  async function speakText(content, key) {
    const ttsText = preprocessTextForTTS(content);
    if (!ttsText) return;
    try {
      stopSpeaking();
      setSpeakingKey(key);
      const audioBlob = await textToSpeech(ttsText);
      const audioUrl = URL.createObjectURL(audioBlob);
      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      audioUrlRef.current = audioUrl;
      audio.onended = stopSpeaking;
      audio.onerror = stopSpeaking;
      await audio.play();
    } catch (err) {
      stopSpeaking();
      setError(`Không thể phát giọng đọc: ${err.message}`);
    }
  }

  async function startSeminar(event) {
    event.preventDefault();
    try {
      setBusy(true); setError(""); setMessages([]);
      const created = await startProfileSession("ami_seminar", "research_discussion", { workspace_id: workspaceId, input_payload: { topic, learning_goal: learningGoal || null, document_ids: selectedDocumentIds.length ? selectedDocumentIds : null, include_external_research: includeExternalResearch } });
      setSession(created); setMessages([{ role: "ami", content: created.state.opening }]);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function sendTurn(event) {
    event.preventDefault();
    const text = input.trim();
    if (busy || !text || !session || !canSend) return;
    try {
      setBusy(true); setError(""); setInput("");
      const result = await sendModuleTurn(session.id, { message: text, expected_state_version: session.state_version });
      const assistantEvent = result.events.find((item) => item.event === "assistant_message");
      const roleMessages = assistantEvent?.data?.messages || [{ role: "ami", content: assistantEvent?.data?.content || "" }];
      setMessages((current) => [...current, { role: "student", content: text }, ...roleMessages]);
      setSession(result.session);
    } catch (err) {
      setInput(text);
      if (err.code === "session_state_conflict") {
        try { await refreshSession(session.id); setError("Phiên đã thay đổi ở một cửa sổ khác. Trạng thái mới nhất đã được đồng bộ; bạn có thể gửi lại nội dung."); }
        catch (refreshError) { setError(`${err.message} Không thể đồng bộ: ${refreshError.message}`); }
      } else if (err.code === "module_output_validation_failed") {
        setError(`Ami đã tạo phản hồi nhưng chưa đạt kiểm tra citation/vai trò: ${err.message}. Hãy gửi lại hoặc rút gọn yêu cầu.`);
      } else setError(err.message);
    } finally { setBusy(false); }
  }

  async function finishSeminar() {
    if (busy || !session) return;
    try {
      setBusy(true); setError("");
      setSession(await endModuleSession(session.id, { expected_state_version: session.state_version }));
    } catch (err) {
      if (err.code === "session_state_conflict") {
        try { await refreshSession(session.id); setError("Phiên đã thay đổi. Trạng thái mới nhất đã được đồng bộ, hãy kết thúc lại nếu cần."); }
        catch (refreshError) { setError(`${err.message} Không thể đồng bộ: ${refreshError.message}`); }
      } else if (err.code === "module_output_validation_failed") {
        setError(`Ami đã tạo tổng kết nhưng chưa đạt kiểm tra citation: ${err.message}. Hãy thử kết thúc lại sau khi gửi thêm một lượt làm rõ.`);
      } else setError(err.message);
    } finally { setBusy(false); }
  }

  function reset() { stopSpeaking(); setSession(null); setMessages([]); setInput(""); setError(""); setDetailsOpen(false); }

  return (
    <div className="min-h-screen bg-slate-50 pt-24 text-slate-900">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 py-8">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900"><MessageSquareText className="text-red-600" /> Seminar nghiên cứu</h1><p className="mt-2 text-slate-600">Phân tích tài liệu, trao đổi đa góc nhìn và xây dựng kết luận có dẫn chứng.</p></div>
          {session && <button type="button" onClick={reset} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Plus size={17} /> Phiên mới</button>}
        </header>

        {(error || workspaceError) && <div role="alert" className="mb-5 rounded-lg bg-red-100 p-4 text-red-800">{error || workspaceError}</div>}

        {!session ? <SetupView {...{ busy, includeExternalResearch, learningGoal, selectedDocumentIds, setIncludeExternalResearch, setLearningGoal, setSelectedDocumentIds, setTopic, setWorkspaceId, startSeminar, topic, workspaceId, workspaceLoading, workspaces }} /> : (
          <div className="overflow-hidden rounded-lg bg-white shadow-sm">
            <div className="border-b border-slate-200 px-4 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0"><div className="flex items-center gap-2"><span className={`size-2 rounded-full ${isFinished ? "bg-slate-400" : "bg-emerald-500"}`} /><span className="text-xs font-bold uppercase text-slate-500">{isFinished ? "Đã hoàn thành" : "Đang thảo luận"}</span></div><h2 className="mt-1 truncate text-lg font-bold sm:text-xl">{state.title}</h2></div>
                <div className="flex items-center gap-2 text-sm"><span className="rounded bg-slate-100 px-3 py-2 font-semibold text-slate-700">Lượt {state.turn_count}/{state.max_turns ?? "∞"}</span><button type="button" onClick={() => setDetailsOpen((open) => !open)} className="inline-flex items-center gap-2 rounded border border-slate-300 px-3 py-2 font-semibold text-slate-700 lg:hidden">Chi tiết <ChevronDown size={16} className={detailsOpen ? "rotate-180" : ""} /></button></div>
              </div>
            </div>

            <div className="grid lg:grid-cols-[300px_minmax(0,1fr)]">
              <aside className={`${detailsOpen ? "block" : "hidden"} border-b border-slate-200 bg-slate-50 lg:block lg:border-b-0 lg:border-r`}>
                <div className="space-y-7 p-5">
                  <section><h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800"><Users size={17} /> Thành phần</h3><div className="space-y-2">{state.active_roles?.map((role) => { const meta = roleMeta(role); return <div key={role} className="flex items-center gap-3"><span className={`flex size-7 items-center justify-center rounded-full border text-[9px] font-bold ${meta.colors}`}>{meta.initials}</span><span className="text-sm text-slate-700">{meta.label}</span></div>; })}</div></section>
                  <section><h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800"><Check size={17} /> Chương trình</h3><ol className="space-y-3">{state.agenda?.map((item, index) => <li key={`${item}-${index}`} className="flex gap-3 text-sm leading-5 text-slate-600"><span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-[10px] font-bold text-slate-600">{index + 1}</span><span>{item}</span></li>)}</ol></section>
                  <section>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800"><FileText size={17} /> Nguồn nghiên cứu <span className="ml-auto text-xs font-normal text-slate-400">{sources.length}</span></h3>
                    <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded bg-blue-50 px-2 py-1.5 font-semibold text-blue-700">Ngoài: {externalSources.length}</div>
                      <div className="rounded bg-slate-100 px-2 py-1.5 font-semibold text-slate-600">Nội bộ: {internalSources.length}</div>
                    </div>
                    {sources.length ? (
                      <div className="space-y-4">
                        <div>
                          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase text-blue-700"><Globe2 size={13} /> Nguồn học thuật bên ngoài</div>
                          {externalSources.length ? <div className="space-y-2">{externalSources.map((source) => <SourceCard key={`${source.provider}-${source.external_id || source.citation_id}`} source={source} />)}</div> : <p className="text-xs text-slate-500">Chưa tìm thấy hoặc chưa chọn được nguồn bên ngoài phù hợp.</p>}
                        </div>
                        <div>
                          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase text-slate-600"><BookOpen size={13} /> Tài liệu nội bộ</div>
                          {internalSources.length ? <div className="space-y-2">{internalSources.map((source) => <SourceCard key={`${source.provider}-${source.external_id || source.citation_id}`} source={source} />)}</div> : <p className="text-xs text-slate-500">Không có nguồn nội bộ được trích dẫn.</p>}
                        </div>
                      </div>
                    ) : <p className="text-sm text-slate-500">Chưa có nguồn được trích dẫn.</p>}
                  </section>
                </div>
              </aside>

              <section className="flex min-h-[680px] min-w-0 flex-col">
                <div className="max-h-[calc(100vh-310px)] min-h-[460px] flex-1 space-y-6 overflow-y-auto bg-slate-50/40 p-4 sm:p-6 lg:p-8">
                  {messages.map((message, index) => <SeminarMessage key={`${message.role}-${index}`} message={message} index={index} onSpeak={speakText} onStopSpeaking={stopSpeaking} sources={sources} speakingKey={speakingKey} />)}
                  {busy && <div className="flex items-center gap-3 text-sm text-slate-500"><LoaderCircle size={18} className="animate-spin text-red-600" /><span>Các vai trò đang phân tích và xây dựng lập luận...</span></div>}
                  {isFinished && state.final_output && <article className="border border-emerald-300 bg-emerald-50 p-5 sm:p-6"><div className="flex items-center gap-2 text-emerald-800"><Check size={20} /><h3 className="text-lg font-bold">Tổng kết seminar</h3><button type="button" title={speakingKey === "final-summary" ? "Dừng đọc" : "Đọc tổng kết"} onClick={() => speakingKey === "final-summary" ? stopSpeaking() : speakText(state.final_output.summary, "final-summary")} className="ml-auto inline-flex size-8 items-center justify-center rounded border border-emerald-200 bg-white/70 text-emerald-700 hover:bg-white">{speakingKey === "final-summary" ? <Square size={14} /> : <Volume2 size={15} />}</button></div><div className="seminar-markdown mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-700">{state.final_output.summary}</div>{state.final_output.recommendations?.length > 0 && <><h4 className="mt-5 text-sm font-bold text-slate-800">Khuyến nghị</h4><ul className="mt-2 space-y-2">{state.final_output.recommendations.map((item) => <li key={item} className="flex gap-2 text-sm leading-6 text-slate-700"><Check size={15} className="mt-1 shrink-0 text-emerald-600" />{item}</li>)}</ul></>}</article>}
                  <div ref={messageEndRef} />
                </div>

                <div className="border-t border-slate-200 bg-white p-4 sm:p-5">
                  {canSend ? <><form onSubmit={sendTurn} className="flex items-end gap-3"><label className="min-w-0 flex-1"><span className="sr-only">Quan điểm của bạn</span><textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} rows={2} maxLength={10000} placeholder="Trình bày quan điểm hoặc đặt câu hỏi cho các vai trò..." className="max-h-40 min-h-[52px] w-full resize-none rounded-lg border border-slate-300 px-4 py-3 text-sm leading-6 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100" /></label><button type="submit" title="Gửi nội dung" disabled={busy || !input.trim()} className="flex size-[52px] shrink-0 items-center justify-center rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"><Send size={19} /></button></form>{state.turn_count > 0 && <button type="button" onClick={finishSeminar} disabled={busy} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-red-700 disabled:opacity-50"><CircleStop size={14} /> Kết thúc và tạo tổng kết</button>}</> : !isFinished ? <button type="button" onClick={finishSeminar} disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 font-semibold text-white disabled:opacity-50"><CircleStop size={18} /> Tổng kết seminar</button> : <button type="button" onClick={reset} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50"><RotateCcw size={18} /> Bắt đầu phiên mới</button>}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
