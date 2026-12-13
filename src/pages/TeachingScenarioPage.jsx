import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FaBookOpen,
  FaCheckCircle,
  FaClock,
  FaDownload,
  FaQuestionCircle,
} from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import DocumentSelector from "../components/DocumentSelector";
import SourceReferences from "../components/SourceReferences";
import TeachingActivityList from "../components/TeachingActivityList";
import { AgentJobProgress, ArtifactActions, ArtifactFailureState } from "../components/AgentJobUi";
import { friendlyArtifactMessage, logArtifactFailure } from "../utils/artifactErrors";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import {
  getArtifact,
  submitArtifactFeedback,
  submitProfileJob,
  waitForJob,
} from "../services/agentModulesApi";

const FEEDBACK_TAGS = [
  { value: "incorrect_content", label: "Sai nội dung" },
  { value: "weak_evidence", label: "Dẫn chứng yếu" },
  { value: "missing_activity", label: "Thiếu hoạt động" },
  { value: "bad_timing", label: "Sai thời lượng" },
  { value: "hard_to_use", label: "Khó áp dụng" },
];

function idempotencyKey() {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return `teaching-scenario-${suffix}`;
}

function minutesOrDefault(value, fallback) {
  const minutes = Number(value);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : fallback;
}

export default function TeachingScenarioPage() {
  const navigate = useNavigate();
  const { workspaces, loading: workspaceLoading, error: workspaceError } = useAgentWorkspaces();
  const abortRef = useRef(null);
  const [workspaceId, setWorkspaceId] = useState("");
  const [form, setForm] = useState({
    subject_name: "",
    learning_goal: "",
    pre_class_minutes: "",
    in_class_minutes: "",
    post_class_minutes: "",
    question_count: 5,
    learner_level: "MBA",
  });
  const [selectedDocumentIds, setSelectedDocumentIds] = useState([]);
  const [job, setJob] = useState(null);
  const [artifact, setArtifact] = useState(null);
  const [feedback, setFeedback] = useState({
    usefulness: 5,
    issue_tags: [],
    comment: "",
  });
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [customizeSections, setCustomizeSections] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const role = localStorage.getItem("user_role");
    if (!new Set(["teacher", "admin"]).has(role)) navigate("/");
  }, [navigate]);

  useEffect(() => {
    if (!workspaceId && workspaces.length) {
      setWorkspaceId(workspaces[0].id);
      setForm((value) => ({ ...value, subject_name: workspaces[0].name }));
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
    setFeedbackSent(false);
    try {
      const preClassMinutes = customizeSections ? minutesOrDefault(form.pre_class_minutes, 30) : 30;
      const inClassMinutes = customizeSections ? minutesOrDefault(form.in_class_minutes, 90) : 90;
      const postClassMinutes = customizeSections ? minutesOrDefault(form.post_class_minutes, 10) : 10;
      const created = await submitProfileJob("ami_creator", "teaching_scenario", {
        workspace_id: workspaceId,
        idempotency_key: idempotencyKey(),
        input_payload: {
          subject_name: form.subject_name,
          learning_goal: form.learning_goal,
          duration_minutes: preClassMinutes + inClassMinutes + postClassMinutes,
          pre_class_minutes: preClassMinutes,
          in_class_minutes: inClassMinutes,
          post_class_minutes: postClassMinutes,
          question_count: Number(form.question_count),
          learner_level: form.learner_level || null,
          document_ids: selectedDocumentIds.length ? selectedDocumentIds : null,
        },
      });
      setJob(created);
      const finished = await waitForJob(created.id, {
        signal: controller.signal,
        onUpdate: setJob,
      });
      if (finished.status === "failed") {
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

  function toggleFeedbackTag(tag) {
    setFeedback((current) => {
      const exists = current.issue_tags.includes(tag);
      return {
        ...current,
        issue_tags: exists
          ? current.issue_tags.filter((item) => item !== tag)
          : [...current.issue_tags, tag],
      };
    });
  }

  async function handleFeedbackSubmit(event) {
    event.preventDefault();
    if (!artifact?.id) return;
    try {
      await submitArtifactFeedback(artifact.id, {
        usefulness: Number(feedback.usefulness),
        issue_tags: feedback.issue_tags,
        comment: feedback.comment.trim() || null,
      });
      setFeedbackSent(true);
    } catch (err) {
      logArtifactFailure(err);
      setError("Chưa thể gửi đánh giá lúc này. Vui lòng thử lại sau.");
    }
  }

  const output = artifact?.payload;
  const executionMetadata = job?.execution_context?.metadata || {};
  const validationIssues = artifact?.validation_report?.issues || [];
  const totalDuration = output?.lesson_flow?.reduce(
    (sum, item) => sum + Number(item.duration_minutes || 0),
    0,
  );
  const currentPreClassMinutes = minutesOrDefault(form.pre_class_minutes, 30);
  const currentInClassMinutes = minutesOrDefault(form.in_class_minutes, 90);
  const currentPostClassMinutes = minutesOrDefault(form.post_class_minutes, 10);
  const currentTotalMinutes = customizeSections
    ? currentPreClassMinutes + currentInClassMinutes + currentPostClassMinutes
    : 130;

  return (
    <div className="min-h-screen bg-slate-50 pt-24">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 py-8">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900"><FaBookOpen className="text-red-600" /> Thiết kế kịch bản giảng dạy</h1>
            <p className="mt-2 text-slate-600">Sinh lesson flow, câu hỏi, đáp án và nguồn kiểm chứng.</p>
          </div>
        </div>

        {(error || workspaceError) && <div className="mb-5"><ArtifactFailureState message={error || "Không thể tải danh sách môn học lúc này."} /></div>}

        <div className="grid gap-6 lg:grid-cols-3">
          <form onSubmit={handleSubmit} className="space-y-4 rounded-xl bg-white p-6 shadow-sm">
            <label className="block text-sm font-medium">Môn học
              <select value={workspaceId} disabled={workspaceLoading} onChange={(e) => {
                setWorkspaceId(e.target.value);
                setSelectedDocumentIds([]);
                const selected = workspaces.find((item) => item.id === e.target.value);
                if (selected) update("subject_name", selected.name);
              }} className="mt-2 w-full rounded-lg border p-3">
                {!workspaces.length && <option value="">Chưa có workspace</option>}
                {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium">Mục tiêu học tập
              <textarea required minLength={10} rows={5} value={form.learning_goal} onChange={(e) => update("learning_goal", e.target.value)} className="mt-2 w-full rounded-lg border p-3" placeholder="Sau buổi học, học viên có thể..." />
            </label>
            <button
              type="button"
              onClick={() => setCustomizeSections((value) => !value)}
              className={`w-full rounded-lg border p-3 text-sm font-semibold ${
                customizeSections
                  ? "border-red-500 bg-red-50 text-red-700"
                  : "border-slate-300 bg-white text-slate-700"
              }`}
            >
              {customizeSections ? "Đang tùy chỉnh từng phần" : "Tùy chỉnh từng phần"}
            </button>
            {customizeSections && (
              <div className="grid grid-cols-3 gap-3">
                <label className="text-sm font-medium">Trước giờ học<input type="number" min="5" max="180" value={form.pre_class_minutes} onChange={(e) => update("pre_class_minutes", e.target.value)} placeholder="30 phút" className="mt-2 w-full rounded-lg border p-3" /></label>
                <label className="text-sm font-medium">Trên lớp<input type="number" min="15" max="240" value={form.in_class_minutes} onChange={(e) => update("in_class_minutes", e.target.value)} placeholder="90 phút" className="mt-2 w-full rounded-lg border p-3" /></label>
                <label className="text-sm font-medium">Sau giờ học<input type="number" min="1" max="120" value={form.post_class_minutes} onChange={(e) => update("post_class_minutes", e.target.value)} placeholder="10 phút" className="mt-2 w-full rounded-lg border p-3" /></label>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="text-slate-500">Tổng thời lượng</div>
                <div className="mt-1 font-semibold text-slate-800">{currentTotalMinutes} phút</div>
              </div>
              <label className="text-sm font-medium">Số câu hỏi<input type="number" min="1" max="20" value={form.question_count} onChange={(e) => update("question_count", e.target.value)} className="mt-2 w-full rounded-lg border p-3" /></label>
            </div>
            <DocumentSelector workspaceId={workspaceId} value={selectedDocumentIds} onChange={setSelectedDocumentIds} disabled={busy} />
            <button disabled={busy || !workspaceId} className="w-full rounded-lg bg-red-600 p-3 font-semibold text-white disabled:opacity-50">{busy ? "Đang xử lý..." : "Tạo kịch bản"}</button>
            <AgentJobProgress job={job} />
          </form>

          <section className="space-y-6 lg:col-span-2">
            {!output && <div className="rounded-xl border-2 border-dashed border-slate-300 bg-white p-16 text-center text-slate-500">Kịch bản sẽ xuất hiện tại đây sau khi worker hoàn tất.</div>}
            {output && (
              <>
                <div className="rounded-xl bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="text-2xl font-bold">{output.title}</h2>
                      <p className="mt-2 text-slate-600">{output.learning_goal}</p>
                    </div>
                    <ArtifactActions artifact={artifact} output={output} filenamePrefix="kich-ban-giang-day" onError={setError} />
                  </div>
                  <div className="mt-5 grid gap-2 text-sm md:grid-cols-2">
                    <div className="rounded-lg bg-slate-50 p-2">
                      <div className="text-slate-500">Tổng thời lượng</div>
                      <div className="mt-1 font-semibold">{totalDuration || currentTotalMinutes} phút</div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <div className="text-slate-500">Số câu hỏi</div>
                      <div className="mt-1 font-semibold">{output.main_questions?.length || 0}</div>
                    </div>
                    {/* <div className="rounded-lg bg-slate-50 p-3">
                      <div className="text-slate-500">Cấu hình Agent</div>
                      <div className="mt-1 font-semibold">
                        {executionMetadata.resolved_agent_config_version
                          ? `v${executionMetadata.resolved_agent_config_version}`
                          : "Mặc định module"}
                      </div>
                    </div> */}
                  </div>
                  {/* <div className="mt-4 rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-900">
                    <div className="flex items-center gap-2 font-medium"><FaCheckCircle /> Kiểm tra chất lượng</div>
                    <p className="mt-1">
                      {validationIssues.length
                        ? `Có ${validationIssues.length} cảnh báo validation, vui lòng rà lại nội dung.`
                        : "Artifact đã qua validation schema, citation và ràng buộc số lượng/thời lượng."}
                    </p>
                  </div> */}
                </div>

                <div className="rounded-xl bg-white p-6 shadow-sm">
                  <h3 className="mb-4 flex items-center gap-2 text-xl font-semibold"><FaClock /> Lesson flow</h3>
                  <div className="space-y-4">
                    {output.lesson_flow?.map((item, index) => (
                      <div key={`${item.title}-${index}`} className="rounded-lg border-l-4 border-red-500 bg-slate-50 p-4">
                        <div className="flex justify-between gap-4">
                          <strong>{index + 1}. {item.title}</strong>
                          <span>{item.duration_minutes} phút</span>
                        </div>
                        <p className="mt-2 text-slate-600">{item.objective}</p>
                        <TeachingActivityList activities={item.activities || []} />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-white p-6 shadow-sm">
                  <h3 className="mb-4 flex items-center gap-2 text-xl font-semibold"><FaQuestionCircle /> Câu hỏi thảo luận</h3>
                  <div className="space-y-5">
                    {output.main_questions?.map((item, index) => (
                      <article key={`${item.question}-${index}`} className="rounded-lg border p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <h4 className="font-semibold">{index + 1}. {item.question}</h4>
                          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">{item.estimated_minutes} phút</span>
                        </div>
                        <p className="mt-3 rounded bg-emerald-50 p-3 text-emerald-900">{item.expected_answer}</p>
                        {!!item.follow_up_questions?.length && (
                          <div className="mt-3">
                            <div className="text-sm font-medium text-slate-700">Câu hỏi gợi mở</div>
                            <ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{item.follow_up_questions?.map((question) => <li key={question}>{question}</li>)}</ul>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl bg-white p-6 shadow-sm">
                  <h3 className="mb-4 flex items-center gap-2 text-xl font-semibold"><FaDownload /> Nguồn chứng minh</h3>
                  <SourceReferences sources={output.evidence || []} />
                </div>

                <form onSubmit={handleFeedbackSubmit} className="rounded-xl bg-white p-6 shadow-sm">
                  <h3 className="text-xl font-semibold">Đánh giá chất lượng kết quả</h3>
                  <p className="mt-1 text-sm text-slate-500">Feedback này giúp admin đo chất lượng Agent và ưu tiên cải thiện module.</p>
                  {feedbackSent ? (
                    <div className="mt-4 rounded-lg bg-emerald-50 p-4 text-emerald-800">Đã ghi nhận đánh giá của bạn.</div>
                  ) : (
                    <>
                      <label className="mt-4 block text-sm font-medium text-slate-700">
                        Mức hữu ích: {feedback.usefulness}/5
                        <input
                          type="range"
                          min="1"
                          max="5"
                          value={feedback.usefulness}
                          onChange={(event) => setFeedback((current) => ({ ...current, usefulness: event.target.value }))}
                          className="mt-2 w-full"
                        />
                      </label>
                      <div className="mt-4">
                        <div className="mb-2 text-sm font-medium text-slate-700">Vấn đề nếu có</div>
                        <div className="flex flex-wrap gap-2">
                          {FEEDBACK_TAGS.map((tag) => (
                            <button
                              key={tag.value}
                              type="button"
                              onClick={() => toggleFeedbackTag(tag.value)}
                              className={`rounded-full border px-3 py-1 text-sm ${
                                feedback.issue_tags.includes(tag.value)
                                  ? "border-red-500 bg-red-50 text-red-700"
                                  : "border-slate-300 text-slate-600"
                              }`}
                            >
                              {tag.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        value={feedback.comment}
                        onChange={(event) => setFeedback((current) => ({ ...current, comment: event.target.value }))}
                        rows={3}
                        maxLength={2000}
                        placeholder="Ghi chú thêm cho admin/module owner..."
                        className="mt-4 w-full rounded-lg border p-3"
                      />
                      <button className="mt-3 rounded-lg bg-slate-900 px-4 py-2 font-medium text-white">Gửi đánh giá</button>
                    </>
                  )}
                </form>
              </>
            )}
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
