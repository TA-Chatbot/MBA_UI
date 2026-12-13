import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaCheckCircle, FaGamepad, FaProjectDiagram, FaSearch, FaSitemap } from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import DocumentSelector from "../components/DocumentSelector";
import MindmapTreeView from "../components/MindmapTreeView";
import SourceReferences from "../components/SourceReferences";
import { AgentJobProgress, ArtifactActions, ArtifactFailureState, PublishActivityButton } from "../components/AgentJobUi";
import { friendlyArtifactMessage, logArtifactFailure } from "../utils/artifactErrors";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import { getArtifact, submitProfileJob, waitForJob } from "../services/agentModulesApi";

const TOOLS = {
  interactive_case_generator: {
    profile: "ami_creator", title: "Tình huống tương tác", icon: FaSitemap,
    description: "Tạo case phân nhánh với lựa chọn, hệ quả và hướng dẫn điều phối.",
    initial: { learning_goal: "", case_topic: "", difficulty: "medium", decision_count: 3, duration_minutes: 45, audience_level: "MBA" },
  },
  mindmap_generator: {
    profile: "ami_creator", title: "Bản đồ tư duy", icon: FaProjectDiagram,
    description: "Tổ chức kiến thức thành cây phân cấp có dẫn chứng.",
    initial: { central_topic: "", learning_goal: "", max_depth: 3, audience_level: "MBA" },
  },
  minigame_generator: {
    profile: "ami_creator", title: "Minigame lớp học", icon: FaGamepad,
    description: "Tạo trò chơi học tập có luật, đáp án gợi ý và phần tổng kết.",
    initial: { learning_goal: "", game_format: "mixed", difficulty: "medium", challenge_count: 5, duration_minutes: 30, audience_level: "MBA" },
  },
  evidence_audit: {
    profile: "ami_review", title: "Kiểm chứng dẫn chứng", icon: FaSearch,
    description: "Đối chiếu từng tuyên bố với tài liệu và chỉ ra khoảng trống bằng chứng.",
    initial: { content: "" },
  },
};

const DIFFICULTIES = [{ value: "easy", label: "Dễ" }, { value: "medium", label: "Vừa" }, { value: "hard", label: "Khó" }];
const VERDICTS = {
  supported: ["Được hỗ trợ", "bg-emerald-100 text-emerald-800"],
  partially_supported: ["Hỗ trợ một phần", "bg-amber-100 text-amber-800"],
  unsupported: ["Thiếu bằng chứng", "bg-slate-200 text-slate-800"],
  contradicted: ["Bị mâu thuẫn", "bg-red-100 text-red-800"],
};

function keyFor(moduleKey) {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return `${moduleKey}-${suffix}`;
}

function NumberField({ label, value, min, max, onChange }) {
  return <label className="text-sm font-medium text-slate-700">{label}<input required type="number" min={min} max={max} value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>;
}

function ToolFields({ moduleKey, form, update }) {
  if (moduleKey === "evidence_audit") return <label className="block text-sm font-medium text-slate-700">Nội dung cần kiểm chứng<textarea required minLength={20} maxLength={15000} rows={12} value={form.content} onChange={(e) => update("content", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /><span className="mt-1 block text-right text-xs text-slate-500">{form.content.length}/15000</span></label>;
  return <>
    {moduleKey === "interactive_case_generator" && <label className="block text-sm font-medium text-slate-700">Chủ đề tình huống<input required minLength={3} maxLength={500} value={form.case_topic} onChange={(e) => update("case_topic", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>}
    {moduleKey === "mindmap_generator" && <label className="block text-sm font-medium text-slate-700">Chủ đề trung tâm <span className="font-normal text-slate-400">(tuỳ chọn)</span><input minLength={3} maxLength={500} value={form.central_topic} onChange={(e) => update("central_topic", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Để trống để Ami tự chọn node gốc" /></label>}
    <label className="block text-sm font-medium text-slate-700">Mục tiêu học tập<textarea required minLength={10} maxLength={2000} rows={4} value={form.learning_goal} onChange={(e) => update("learning_goal", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>
    {moduleKey !== "mindmap_generator" && <div><div className="mb-2 text-sm font-medium text-slate-700">Độ khó</div><div className="grid grid-cols-3 gap-2">{DIFFICULTIES.map((item) => <button key={item.value} type="button" onClick={() => update("difficulty", item.value)} className={`rounded-lg border p-2 text-sm ${form.difficulty === item.value ? "border-red-500 bg-red-50 text-red-700" : "border-slate-300"}`}>{item.label}</button>)}</div></div>}
    {moduleKey === "minigame_generator" && <label className="block text-sm font-medium text-slate-700">Loại trò chơi<select value={form.game_format} onChange={(e) => update("game_format", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3"><option value="mixed">Kết hợp</option><option value="quiz">Quiz</option><option value="challenge">Thử thách</option><option value="role_play">Nhập vai</option></select></label>}
    <div className="grid grid-cols-2 gap-3">
      {moduleKey === "interactive_case_generator" && <><NumberField label="Điểm quyết định" min="2" max="8" value={form.decision_count} onChange={(v) => update("decision_count", v)} /><NumberField label="Thời lượng" min="15" max="180" value={form.duration_minutes} onChange={(v) => update("duration_minutes", v)} /></>}
      {moduleKey === "mindmap_generator" && <NumberField label="Độ sâu" min="2" max="5" value={form.max_depth} onChange={(v) => update("max_depth", v)} />}
      {moduleKey === "minigame_generator" && <><NumberField label="Số thử thách" min="2" max="20" value={form.challenge_count} onChange={(v) => update("challenge_count", v)} /><NumberField label="Thời lượng" min="10" max="120" value={form.duration_minutes} onChange={(v) => update("duration_minutes", v)} /></>}
    </div>
    <label className="block text-sm font-medium text-slate-700">Đối tượng<input required maxLength={200} value={form.audience_level} onChange={(e) => update("audience_level", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>
  </>;
}

function CaseResult({ output }) {
  return <><div className="rounded-lg bg-white p-6 shadow-sm"><p className="text-slate-700">{output.context}</p><div className="mt-4 flex flex-wrap gap-2">{output.roles?.map((role) => <span key={role} className="rounded bg-slate-100 px-3 py-1 text-sm">{role}</span>)}</div></div>{output.decisions?.map((decision, index) => <article key={decision.id} className="rounded-lg bg-white p-5 shadow-sm"><div className="flex justify-between gap-3"><h3 className="font-semibold">{index + 1}. {decision.question}</h3><span className="shrink-0 text-sm text-slate-500">{decision.estimated_minutes} phút</span></div><p className="mt-2 text-slate-600">{decision.situation}</p><div className="mt-4 grid gap-3 md:grid-cols-2">{decision.options.map((option, optionIndex) => <div key={optionIndex} className={`rounded-lg border p-4 ${optionIndex === decision.recommended_option ? "border-emerald-400 bg-emerald-50" : "border-slate-200"}`}><div className="font-medium">{option.label}</div><p className="mt-2 text-sm text-slate-600">{option.consequence}</p><p className="mt-2 text-sm">{option.feedback}</p></div>)}</div><div className="mt-4 rounded bg-blue-50 p-3 text-sm text-blue-950"><strong>Lý giải:</strong> {decision.rationale}</div></article>)}</>;
}

function MindmapResult({ output }) {
  return <><div className="rounded-lg bg-blue-50 p-4 text-blue-950"><strong>Hoạt động gợi ý:</strong> {output.suggested_activity}</div><MindmapTreeView output={output} className="mt-4" /></>;
}

function MinigameResult({ output }) {
  const [revealed, setRevealed] = useState({});
  return <><div className="rounded-lg bg-white p-6 shadow-sm"><p>{output.objective}</p><p className="mt-3 text-sm text-slate-600"><strong>Tổ chức:</strong> {output.team_setup}</p></div>{output.challenges?.map((challenge, index) => <article key={index} className="rounded-lg bg-white p-5 shadow-sm"><h3 className="font-semibold">{index + 1}. {challenge.title}</h3><p className="mt-3">{challenge.prompt}</p>{challenge.options?.length > 0 && <ol className="mt-3 grid gap-2 md:grid-cols-2">{challenge.options.map((option, i) => <li key={i} className="rounded border p-2 text-sm">{String.fromCharCode(65 + i)}. {option}</li>)}</ol>}<button type="button" onClick={() => setRevealed((v) => ({ ...v, [index]: !v[index] }))} className="mt-4 rounded-lg border border-slate-300 px-3 py-2 text-sm">{revealed[index] ? "Ẩn đáp án" : "Xem đáp án"}</button>{revealed[index] && <div className="mt-3 rounded bg-emerald-50 p-4 text-sm text-emerald-950"><strong>Gợi ý đáp án:</strong> {challenge.correct_answer}<p className="mt-2">{challenge.explanation}</p></div>}</article>)}</>;
}

function AuditResult({ output }) {
  return <>{output.claims?.map((claim, index) => { const verdict = VERDICTS[claim.verdict] || VERDICTS.unsupported; return <article key={index} className="rounded-lg bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><h3 className="min-w-0 font-semibold">{claim.claim}</h3><span className={`shrink-0 rounded px-2 py-1 text-xs ${verdict[1]}`}>{verdict[0]}</span></div><div className="mt-3 h-2 overflow-hidden rounded bg-slate-200"><div className="h-full bg-blue-500" style={{ width: `${claim.confidence}%` }} /></div><div className="mt-1 text-right text-xs text-slate-500">Tin cậy {claim.confidence}%</div><p className="mt-3 text-slate-700">{claim.evidence_analysis}</p>{claim.correction && <div className="mt-3 rounded bg-blue-50 p-3 text-sm text-blue-950"><strong>Đề xuất sửa:</strong> {claim.correction}</div>}</article>; })}{output.source_gaps?.length > 0 && <div className="rounded-lg bg-amber-50 p-5 text-amber-950"><strong>Khoảng trống nguồn:</strong><ul className="mt-2 list-disc pl-5">{output.source_gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul></div>}</>;
}

export default function RemainingAgentToolsPage({ moduleKey }) {
  const tool = TOOLS[moduleKey]; const Icon = tool.icon; const navigate = useNavigate(); const abortRef = useRef(null);
  const { workspaces, loading, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState(""); const [subjectName, setSubjectName] = useState(""); const [form, setForm] = useState(tool.initial);
  const [documentIds, setDocumentIds] = useState([]); const [job, setJob] = useState(null); const [artifact, setArtifact] = useState(null); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  useEffect(() => { if (!new Set(["teacher", "admin"]).has(localStorage.getItem("user_role"))) navigate("/"); }, [navigate]);
  useEffect(() => { if (!workspaceId && workspaces.length) { setWorkspaceId(workspaces[0].id); setSubjectName(workspaces[0].name); } }, [workspaceId, workspaces]);
  useEffect(() => () => abortRef.current?.abort(), []);
  const update = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  async function submit(event) { event.preventDefault(); abortRef.current?.abort(); const controller = new AbortController(); abortRef.current = controller; setBusy(true); setError(""); setArtifact(null); try { const numeric = ["decision_count", "duration_minutes", "max_depth", "challenge_count"]; const payload = { subject_name: subjectName, ...form, document_ids: documentIds.length ? documentIds : null }; numeric.forEach((key) => { if (key in payload) payload[key] = Number(payload[key]); }); if (payload.central_topic !== undefined && !payload.central_topic.trim()) delete payload.central_topic; const created = await submitProfileJob(tool.profile, moduleKey, { workspace_id: workspaceId, idempotency_key: keyFor(moduleKey), input_payload: payload }); setJob(created); const finished = await waitForJob(created.id, { signal: controller.signal, onUpdate: setJob }); if (finished.status !== "completed") { setError(friendlyArtifactMessage(finished)); return; } const artifactId = finished.result_payload?.artifact_id; if (!artifactId) { setError(friendlyArtifactMessage({ code: "module_output_validation_failed" })); return; } setArtifact(await getArtifact(artifactId)); } catch (err) { if (err.name !== "AbortError") { logArtifactFailure(err); setError(friendlyArtifactMessage(err)); } } finally { if (abortRef.current === controller) setBusy(false); } }
  const output = artifact?.payload;
  return <div className="min-h-screen bg-slate-50 pt-24"><Navbar /><main className="container mx-auto max-w-7xl px-4 py-8"><header className="mb-8"><h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900"><Icon className="text-red-600" /> {tool.title}</h1><p className="mt-2 text-slate-600">{tool.description}</p></header>{(error || workspaceError) && <div className="mb-5"><ArtifactFailureState message={error || "Không thể tải danh sách môn học lúc này."} /></div>}<div className="grid gap-6 lg:grid-cols-[390px_minmax(0,1fr)]"><form onSubmit={submit} className="h-fit space-y-4 rounded-lg bg-white p-5 shadow-sm"><label className="block text-sm font-medium text-slate-700">Môn học<select value={workspaceId} disabled={loading || busy} onChange={(e) => { const id = e.target.value; const selected = workspaces.find((item) => item.id === id); setWorkspaceId(id); setDocumentIds([]); if (selected) setSubjectName(selected.name); }} className="mt-1 w-full rounded-lg border border-slate-300 p-3">{!workspaces.length && <option value="">Chưa có môn học</option>}{workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><ToolFields moduleKey={moduleKey} form={form} update={update} /><DocumentSelector workspaceId={workspaceId} value={documentIds} onChange={setDocumentIds} disabled={busy} /><button disabled={busy || !workspaceId} className="w-full rounded-lg bg-red-600 p-3 font-semibold text-white disabled:opacity-50">{busy ? "Đang xử lý..." : `Tạo ${tool.title.toLowerCase()}`}</button><AgentJobProgress job={job} /></form><section className="min-w-0 space-y-4">{!output && <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-16 text-center text-slate-500">Kết quả sẽ xuất hiện tại đây.</div>}{output && <><div className="rounded-lg bg-white p-6 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-2xl font-bold">{output.title || tool.title}</h2><p className="mt-2 text-slate-600">{output.summary || output.learning_goal}</p></div><div className="flex flex-wrap gap-2"><PublishActivityButton artifact={artifact} subjectName={subjectName} onError={setError} /><ArtifactActions artifact={artifact} output={output} filenamePrefix={moduleKey} onError={setError} /></div></div>{moduleKey === "evidence_audit" && <div className="mt-4 inline-flex items-center gap-2 rounded bg-red-50 px-3 py-2 text-sm text-red-800"><FaCheckCircle /> {output.unsupported_claim_count} tuyên bố thiếu hoặc mâu thuẫn bằng chứng</div>}</div>{moduleKey === "interactive_case_generator" && <CaseResult output={output} />}{moduleKey === "mindmap_generator" && <MindmapResult output={output} />}{moduleKey === "minigame_generator" && <MinigameResult output={output} />} {moduleKey === "evidence_audit" && <AuditResult output={output} />}<div className="rounded-lg bg-white p-6 shadow-sm"><SourceReferences sources={output.evidence || artifact.evidence || []} /></div></>}</section></div></main><Footer /></div>;
}
