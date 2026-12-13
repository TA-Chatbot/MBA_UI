import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaBalanceScale, FaCheck, FaEdit, FaExclamationTriangle, FaExchangeAlt } from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import DocumentSelector from "../components/DocumentSelector";
import SourceReferences from "../components/SourceReferences";
import { AgentJobProgress, ArtifactActions, ArtifactFailureState } from "../components/AgentJobUi";
import { friendlyArtifactMessage, logArtifactFailure } from "../utils/artifactErrors";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import { getArtifact, submitProfileJob, waitForJob } from "../services/agentModulesApi";

const DEPTH_OPTIONS = [
  { value: "quick", label: "Nhanh" },
  { value: "standard", label: "Tiêu chuẩn" },
  { value: "deep", label: "Chuyên sâu" },
];

const ISSUE_LABELS = {
  logic: "Logic",
  assumption: "Giả định",
  relevance: "Mức liên quan",
  clarity: "Độ rõ ràng",
  counterargument: "Phản biện đối lập",
};

const SEVERITY_STYLES = {
  low: { label: "Thấp", className: "bg-slate-100 text-slate-700" },
  medium: { label: "Trung bình", className: "bg-amber-100 text-amber-800" },
  high: { label: "Cao", className: "bg-red-100 text-red-800" },
};

function idempotencyKey() {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return `argument-review-${suffix}`;
}

export default function ArgumentReviewPage() {
  const navigate = useNavigate();
  const abortRef = useRef(null);
  const { workspaces, loading: workspaceLoading, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const [form, setForm] = useState({ subject_name: "", argument: "", review_depth: "standard" });
  const [selectedDocumentIds, setSelectedDocumentIds] = useState([]);
  const [job, setJob] = useState(null);
  const [artifact, setArtifact] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!new Set(["teacher", "admin"]).has(localStorage.getItem("user_role"))) navigate("/");
  }, [navigate]);

  useEffect(() => {
    if (!workspaceId && workspaces.length) {
      setWorkspaceId(workspaces[0].id);
      setForm((current) => ({ ...current, subject_name: workspaces[0].name }));
    }
  }, [workspaceId, workspaces]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function update(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError("");
    setArtifact(null);
    try {
      const created = await submitProfileJob("ami_review", "argument_review", {
        workspace_id: workspaceId,
        idempotency_key: idempotencyKey(),
        input_payload: {
          ...form,
          document_ids: selectedDocumentIds.length ? selectedDocumentIds : null,
        },
      });
      setJob(created);
      const finished = await waitForJob(created.id, { signal: controller.signal, onUpdate: setJob });
      if (finished.status !== "completed") {
        setError(friendlyArtifactMessage(finished));
        return;
      }
      const artifactId = finished.result_payload?.artifact_id;
      if (!artifactId) {
        setError(friendlyArtifactMessage({ code: "module_output_validation_failed" }));
        return;
      }
      setArtifact(await getArtifact(artifactId));
    } catch (err) {
      if (err.name !== "AbortError") {
        logArtifactFailure(err);
        setError(friendlyArtifactMessage(err));
      }
    } finally {
      if (abortRef.current === controller) setBusy(false);
    }
  }

  const output = artifact?.payload;

  return (
    <div className="min-h-screen bg-slate-50 pt-24">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 py-8">
        <header className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900">
            <FaBalanceScale className="text-red-600" /> Phản biện lập luận
          </h1>
          <p className="mt-2 text-slate-600">Kiểm tra cấu trúc, logic và dẫn chứng; sau đó đề xuất một phiên bản chặt chẽ hơn.</p>
        </header>

        {(error || workspaceError) && <div className="mb-5"><ArtifactFailureState message={error || "Không thể tải danh sách môn học lúc này."} /></div>}

        <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
          <form onSubmit={handleSubmit} className="h-fit space-y-4 rounded-lg bg-white p-5 shadow-sm">
            <label className="block text-sm font-medium text-slate-700">
              Môn học
              <select
                value={workspaceId}
                disabled={workspaceLoading || busy}
                onChange={(event) => {
                  const id = event.target.value;
                  const selected = workspaces.find((item) => item.id === id);
                  setWorkspaceId(id);
                  setSelectedDocumentIds([]);
                  if (selected) update("subject_name", selected.name);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 p-3"
              >
                {!workspaces.length && <option value="">Chưa có môn học</option>}
                {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Lập luận cần phản biện
              <textarea required minLength={20} maxLength={12000} rows={10} value={form.argument} onChange={(event) => update("argument", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Nhập luận điểm và phần lập luận cần đánh giá..." />
              <span className="mt-1 block text-right text-xs text-slate-500">{form.argument.length}/12000</span>
            </label>

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">Mức độ phân tích</legend>
              <div className="grid grid-cols-3 gap-2">
                {DEPTH_OPTIONS.map((option) => (
                  <label key={option.value} className={`cursor-pointer rounded-lg border px-2 py-2 text-center text-sm ${form.review_depth === option.value ? "border-red-500 bg-red-50 font-medium text-red-700" : "border-slate-300 text-slate-600"}`}>
                    <input type="radio" name="review_depth" value={option.value} checked={form.review_depth === option.value} onChange={(event) => update("review_depth", event.target.value)} className="sr-only" />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <DocumentSelector workspaceId={workspaceId} value={selectedDocumentIds} onChange={setSelectedDocumentIds} disabled={busy} />
            <button disabled={busy || !workspaceId} className="w-full rounded-lg bg-red-600 p-3 font-semibold text-white disabled:opacity-50">
              {busy ? "Đang phân tích..." : "Phản biện lập luận"}
            </button>
            <AgentJobProgress job={job} />
          </form>

          <section className="min-w-0 space-y-5">
            {!output && <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-16 text-center text-slate-500">Kết quả phản biện sẽ xuất hiện tại đây.</div>}
            {output && (
              <>
                <section className="rounded-lg bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="text-2xl font-bold text-slate-900">Đánh giá tổng quan</h2>
                      <p className="mt-3 text-slate-700">{output.summary}</p>
                    </div>
                    <ArtifactActions artifact={artifact} output={output} filenamePrefix="phan-bien-lap-luan" onError={setError} />
                  </div>
                  <div className="mt-5 rounded-lg border-l-4 border-blue-500 bg-blue-50 p-4">
                    <div className="font-semibold text-blue-950">Luận đề được nhận diện</div>
                    <p className="mt-1 text-blue-900">{output.thesis}</p>
                  </div>
                </section>

                <section className="rounded-lg bg-white p-6 shadow-sm">
                  <h3 className="flex items-center gap-2 text-xl font-semibold text-slate-900"><FaCheck className="text-emerald-600" /> Điểm mạnh</h3>
                  <ul className="mt-4 space-y-2">
                    {output.strengths?.map((item, index) => <li key={`${item}-${index}`} className="rounded-lg bg-emerald-50 p-3 text-emerald-950">{item}</li>)}
                  </ul>
                </section>

                <section className="rounded-lg bg-white p-6 shadow-sm">
                  <h3 className="flex items-center gap-2 text-xl font-semibold text-slate-900"><FaExclamationTriangle className="text-amber-500" /> Điểm cần cải thiện</h3>
                  {!output.issues?.length && <p className="mt-4 text-slate-500">Không phát hiện vấn đề đáng kể.</p>}
                  <div className="mt-4 space-y-4">
                    {output.issues?.map((issue, index) => {
                      const severity = SEVERITY_STYLES[issue.severity] || SEVERITY_STYLES.low;
                      return (
                        <article key={`${issue.issue_type}-${index}`} className="rounded-lg border border-slate-200 p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900">{ISSUE_LABELS[issue.issue_type] || issue.issue_type}</span>
                            <span className={`rounded px-2 py-1 text-xs ${severity.className}`}>{severity.label}</span>
                          </div>
                          <blockquote className="mt-3 border-l-2 border-slate-300 pl-3 text-sm italic text-slate-600">{issue.excerpt}</blockquote>
                          <p className="mt-3 text-slate-700">{issue.analysis}</p>
                          <div className="mt-3 rounded bg-blue-50 p-3 text-sm text-blue-950"><strong>Khuyến nghị:</strong> {issue.recommendation}</div>
                        </article>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-lg bg-white p-6 shadow-sm">
                  <h3 className="flex items-center gap-2 text-xl font-semibold text-slate-900"><FaExchangeAlt /> Góc nhìn phản biện</h3>
                  <ol className="mt-4 space-y-2">
                    {output.counterarguments?.map((item, index) => <li key={`${item}-${index}`} className="rounded-lg bg-slate-50 p-3"><strong>{index + 1}.</strong> {item}</li>)}
                  </ol>
                </section>

                <section className="rounded-lg bg-white p-6 shadow-sm">
                  <h3 className="flex items-center gap-2 text-xl font-semibold text-slate-900"><FaEdit className="text-blue-600" /> Phiên bản đề xuất</h3>
                  <p className="mt-4 whitespace-pre-wrap rounded-lg bg-blue-50 p-4 leading-7 text-blue-950">{output.revised_argument}</p>
                  <div className="mt-4 border-t border-slate-200 pt-4">
                    <div className="font-semibold text-slate-900">Kết luận</div>
                    <p className="mt-2 text-slate-700">{output.overall_assessment}</p>
                  </div>
                </section>

                <section className="rounded-lg bg-white p-6 shadow-sm">
                  <SourceReferences sources={output.evidence || artifact.evidence || []} />
                </section>
              </>
            )}
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
