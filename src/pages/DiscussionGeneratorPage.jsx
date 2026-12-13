import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaComments, FaFlagCheckered, FaLightbulb, FaPlay } from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import DocumentSelector from "../components/DocumentSelector";
import SourceReferences from "../components/SourceReferences";
import { AgentJobProgress, ArtifactActions, ArtifactFailureState, PublishActivityButton } from "../components/AgentJobUi";
import { friendlyArtifactMessage, logArtifactFailure } from "../utils/artifactErrors";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import { getArtifact, submitProfileJob, waitForJob } from "../services/agentModulesApi";

function idempotencyKey() {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return `discussion-generator-${suffix}`;
}

export default function DiscussionGeneratorPage() {
  const navigate = useNavigate();
  const abortRef = useRef(null);
  const { workspaces, loading: workspaceLoading, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const [form, setForm] = useState({
    subject_name: "",
    learning_goal: "",
    question_count: 5,
    audience_level: "MBA",
    duration_minutes: 45,
  });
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
      const created = await submitProfileJob("ami_creator", "discussion_generator", {
        workspace_id: workspaceId,
        idempotency_key: idempotencyKey(),
        input_payload: {
          ...form,
          question_count: Number(form.question_count),
          duration_minutes: Number(form.duration_minutes),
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
  const totalMinutes = output?.questions?.reduce(
    (sum, question) => sum + Number(question.estimated_minutes || 0),
    0,
  ) || 0;

  return (
    <div className="min-h-screen bg-slate-50 pt-24">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 py-8">
        <header className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900">
            <FaComments className="text-red-600" /> Câu hỏi thảo luận
          </h1>
          <p className="mt-2 text-slate-600">Thiết kế tiến trình thảo luận có mục tiêu, gợi ý điều phối và dẫn chứng.</p>
        </header>

        {(error || workspaceError) && <div className="mb-5"><ArtifactFailureState message={error || "Không thể tải danh sách môn học lúc này."} /></div>}

        <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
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
              Mục tiêu thảo luận
              <textarea required minLength={10} maxLength={2000} rows={5} value={form.learning_goal} onChange={(event) => update("learning_goal", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Học viên phân tích được..." />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-medium text-slate-700">Số câu hỏi<input type="number" min="1" max="15" value={form.question_count} onChange={(event) => update("question_count", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>
              <label className="text-sm font-medium text-slate-700">Thời lượng<input type="number" min="10" max="180" value={form.duration_minutes} onChange={(event) => update("duration_minutes", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>
            </div>
            <label className="block text-sm font-medium text-slate-700">Đối tượng<input maxLength={200} value={form.audience_level} onChange={(event) => update("audience_level", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>
            <DocumentSelector workspaceId={workspaceId} value={selectedDocumentIds} onChange={setSelectedDocumentIds} disabled={busy} />
            <button disabled={busy || !workspaceId} className="w-full rounded-lg bg-red-600 p-3 font-semibold text-white disabled:opacity-50">
              {busy ? "Đang thiết kế..." : "Tạo bộ câu hỏi"}
            </button>
            <AgentJobProgress job={job} />
          </form>

          <section className="min-w-0 space-y-5">
            {!output && (
              <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-16 text-center text-slate-500">
                Bộ câu hỏi và hướng dẫn điều phối sẽ xuất hiện tại đây.
              </div>
            )}
            {output && (
              <>
                <section className="rounded-lg bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="text-2xl font-bold text-slate-900">{output.title}</h2>
                      <p className="mt-2 text-slate-600">{output.learning_goal}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <PublishActivityButton artifact={artifact} subjectName={form.subject_name} onError={setError} />
                      <ArtifactActions artifact={artifact} output={output} filenamePrefix="cau-hoi-thao-luan" onError={setError} />
                    </div>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2 text-sm">
                    <span className="rounded bg-slate-100 px-3 py-2">{output.questions?.length || 0} câu hỏi</span>
                    <span className="rounded bg-slate-100 px-3 py-2">{totalMinutes} phút</span>
                  </div>
                </section>

                <section className="rounded-lg border-l-4 border-emerald-500 bg-emerald-50 p-5">
                  <h3 className="flex items-center gap-2 font-semibold text-emerald-950"><FaPlay /> Hoạt động mở đầu</h3>
                  <p className="mt-2 text-emerald-900">{output.opening_activity}</p>
                </section>

                <div className="space-y-4">
                  {output.questions?.map((item, index) => (
                    <article key={`${item.question}-${index}`} className="rounded-lg bg-white p-5 shadow-sm">
                      <div className="flex items-start justify-between gap-4">
                        <h3 className="font-semibold text-slate-900">{index + 1}. {item.question}</h3>
                        <span className="shrink-0 rounded bg-slate-100 px-2 py-1 text-xs text-slate-600">{item.estimated_minutes} phút</span>
                      </div>
                      <p className="mt-3 text-sm text-slate-600"><strong>Mục đích:</strong> {item.purpose}</p>
                      <div className="mt-4 grid gap-3 md:grid-cols-2">
                        <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
                          <div className="mb-1 flex items-center gap-2 font-semibold"><FaLightbulb /> Gợi ý điều phối</div>
                          {item.moderator_prompt}
                        </div>
                        <div className="rounded-lg bg-blue-50 p-4 text-sm text-blue-950">
                          <div className="mb-1 font-semibold">Hướng phát triển</div>
                          {item.expected_direction}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                <section className="rounded-lg border-l-4 border-blue-500 bg-blue-50 p-5">
                  <h3 className="flex items-center gap-2 font-semibold text-blue-950"><FaFlagCheckered /> Hoạt động kết thúc</h3>
                  <p className="mt-2 text-blue-900">{output.closing_activity}</p>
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
