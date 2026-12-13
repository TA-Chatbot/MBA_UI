import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaClipboardCheck, FaPlus, FaTrash } from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import DocumentSelector from "../components/DocumentSelector";
import SourceReferences from "../components/SourceReferences";
import { AgentJobProgress, ArtifactActions, ArtifactFailureState } from "../components/AgentJobUi";
import { friendlyArtifactMessage, logArtifactFailure } from "../utils/artifactErrors";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import { getArtifact, submitProfileJob, waitForJob } from "../services/agentModulesApi";

const INITIAL_CRITERIA = [
  { name: "Độ chính xác", description: "Nội dung đúng kiến thức và bám sát yêu cầu.", max_score: 10 },
  { name: "Lập luận", description: "Lập luận logic, nhất quán và có căn cứ.", max_score: 10 },
  { name: "Khả năng vận dụng", description: "Biết liên hệ và áp dụng kiến thức vào tình huống.", max_score: 10 },
];

function idempotencyKey() {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return `rubric-evaluation-${suffix}`;
}

export default function RubricEvaluationPage() {
  const navigate = useNavigate();
  const abortRef = useRef(null);
  const { workspaces, loading: workspaceLoading, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [submission, setSubmission] = useState("");
  const [criteria, setCriteria] = useState(INITIAL_CRITERIA);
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
      setSubjectName(workspaces[0].name);
    }
  }, [workspaceId, workspaces]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function updateCriterion(index, field, value) {
    setCriteria((current) => current.map((criterion, position) => (
      position === index ? { ...criterion, [field]: value } : criterion
    )));
  }

  function addCriterion() {
    if (criteria.length >= 12) return;
    setCriteria((current) => [...current, { name: "", description: "", max_score: 10 }]);
  }

  function removeCriterion(index) {
    if (criteria.length === 1) return;
    setCriteria((current) => current.filter((_, position) => position !== index));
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
      const created = await submitProfileJob("ami_review", "rubric_evaluation", {
        workspace_id: workspaceId,
        idempotency_key: idempotencyKey(),
        input_payload: {
          subject_name: subjectName,
          submission,
          criteria: criteria.map((criterion) => ({
            name: criterion.name.trim(),
            description: criterion.description.trim(),
            max_score: Number(criterion.max_score),
          })),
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
  const rubricMaxScore = criteria.reduce((sum, criterion) => sum + (Number(criterion.max_score) || 0), 0);
  const scorePercent = output?.max_total_score
    ? Math.round((Number(output.total_score) / Number(output.max_total_score)) * 100)
    : 0;

  return (
    <div className="min-h-screen bg-slate-50 pt-24">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 py-8">
        <header className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900"><FaClipboardCheck className="text-red-600" /> Chấm theo rubric</h1>
          <p className="mt-2 text-slate-600">Đánh giá bài làm minh bạch theo từng tiêu chí và đưa ra hướng cải thiện có căn cứ.</p>
        </header>

        {(error || workspaceError) && <div className="mb-5"><ArtifactFailureState message={error || "Không thể tải danh sách môn học lúc này."} /></div>}

        <div className="grid gap-6 lg:grid-cols-[420px_minmax(0,1fr)]">
          <form onSubmit={handleSubmit} className="h-fit space-y-5 rounded-lg bg-white p-5 shadow-sm">
            <label className="block text-sm font-medium text-slate-700">
              Môn học
              <select value={workspaceId} disabled={workspaceLoading || busy} onChange={(event) => {
                const id = event.target.value;
                const selected = workspaces.find((item) => item.id === id);
                setWorkspaceId(id);
                setSelectedDocumentIds([]);
                if (selected) setSubjectName(selected.name);
              }} className="mt-1 w-full rounded-lg border border-slate-300 p-3">
                {!workspaces.length && <option value="">Chưa có môn học</option>}
                {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Bài làm cần đánh giá
              <textarea required minLength={20} maxLength={20000} rows={9} value={submission} onChange={(event) => setSubmission(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Nhập nội dung bài làm..." />
              <span className="mt-1 block text-right text-xs text-slate-500">{submission.length}/20000</span>
            </label>

            <fieldset>
              <div className="mb-3 flex items-center justify-between gap-3">
                <legend className="text-sm font-semibold text-slate-900">Tiêu chí chấm ({criteria.length}/12)</legend>
                <button type="button" onClick={addCriterion} disabled={criteria.length >= 12 || busy} title="Thêm tiêu chí" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40"><FaPlus /></button>
              </div>
              <div className="space-y-3">
                {criteria.map((criterion, index) => (
                  <div key={index} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex gap-2">
                      <label className="min-w-0 flex-1 text-xs font-medium text-slate-600">Tên tiêu chí<input required maxLength={200} value={criterion.name} onChange={(event) => updateCriterion(index, "name", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900" /></label>
                      <label className="w-20 text-xs font-medium text-slate-600">Điểm tối đa<input required type="number" min="1" max="100" value={criterion.max_score} onChange={(event) => updateCriterion(index, "max_score", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900" /></label>
                      <button type="button" onClick={() => removeCriterion(index)} disabled={criteria.length === 1 || busy} title="Xóa tiêu chí" className="mt-5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"><FaTrash /></button>
                    </div>
                    <label className="mt-2 block text-xs font-medium text-slate-600">Mô tả<textarea required maxLength={1000} rows={2} value={criterion.description} onChange={(event) => updateCriterion(index, "description", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900" /></label>
                  </div>
                ))}
              </div>
              <div className="mt-3 text-right text-sm font-medium text-slate-700">Tổng điểm rubric: {rubricMaxScore}</div>
            </fieldset>

            <DocumentSelector workspaceId={workspaceId} value={selectedDocumentIds} onChange={setSelectedDocumentIds} disabled={busy} />
            <button disabled={busy || !workspaceId} className="w-full rounded-lg bg-red-600 p-3 font-semibold text-white disabled:opacity-50">{busy ? "Đang đánh giá..." : "Chấm bài"}</button>
            <AgentJobProgress job={job} />
          </form>

          <section className="min-w-0 space-y-5">
            {!output && <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-16 text-center text-slate-500">Điểm và nhận xét theo từng tiêu chí sẽ xuất hiện tại đây.</div>}
            {output && (
              <>
                <section className="rounded-lg bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-slate-500">Tổng điểm</div>
                      <div className="mt-1 text-4xl font-bold text-slate-900">{output.total_score}<span className="text-xl font-medium text-slate-500">/{output.max_total_score}</span></div>
                      <div className="mt-2 text-sm font-semibold text-red-700">{scorePercent}%</div>
                    </div>
                    <ArtifactActions artifact={artifact} output={output} filenamePrefix="cham-rubric" onError={setError} />
                  </div>
                  <div className="mt-5 h-3 overflow-hidden rounded bg-slate-200"><div className="h-full bg-red-500" style={{ width: `${Math.max(0, Math.min(scorePercent, 100))}%` }} /></div>
                  <p className="mt-5 whitespace-pre-wrap leading-7 text-slate-700">{output.overall_feedback}</p>
                </section>

                <div className="space-y-4">
                  {output.evaluations?.map((evaluation, index) => {
                    const percent = evaluation.max_score ? Math.round((evaluation.score / evaluation.max_score) * 100) : 0;
                    return (
                      <article key={`${evaluation.criterion_name}-${index}`} className="rounded-lg bg-white p-5 shadow-sm">
                        <div className="flex items-start justify-between gap-4">
                          <h3 className="font-semibold text-slate-900">{index + 1}. {evaluation.criterion_name}</h3>
                          <span className="shrink-0 rounded bg-slate-100 px-3 py-1 font-semibold text-slate-800">{evaluation.score}/{evaluation.max_score}</span>
                        </div>
                        <div className="mt-3 h-2 overflow-hidden rounded bg-slate-200"><div className="h-full bg-emerald-500" style={{ width: `${Math.max(0, Math.min(percent, 100))}%` }} /></div>
                        <div className="mt-4 grid gap-3 md:grid-cols-2">
                          <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700"><div className="mb-1 font-semibold text-slate-900">Căn cứ chấm</div>{evaluation.justification}</div>
                          <div className="rounded-lg bg-blue-50 p-4 text-sm text-blue-950"><div className="mb-1 font-semibold">Hướng cải thiện</div>{evaluation.improvement}</div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <section className="rounded-lg bg-white p-6 shadow-sm"><SourceReferences sources={output.evidence || artifact.evidence || []} /></section>
              </>
            )}
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
