import { useEffect, useRef, useState } from "react";
import Navbar from "./Navbar";
import Footer from "./Footer";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import { API_ENDPOINTS } from "../config/api";
import { downloadXlsx } from "../utils/excelExport";

// Giảng viên xem từng phiên debate với Ami của môn mình và ghi điểm riêng (0–100).
// Điểm này lưu tách khỏi điểm AI; bảng xếp hạng không đổi.

function authHeaders(extra = {}) {
  return { Authorization: `Bearer ${localStorage.getItem("access_token") || ""}`, ...extra };
}

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: authHeaders(options.headers) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.detail;
    if (typeof detail === "string") throw new Error(detail);
    // Validation errors arrive as a list of { msg }.
    if (Array.isArray(detail) && detail.length) {
      throw new Error(detail.map((item) => item?.msg || "").filter(Boolean).join("; ") || "Dữ liệu không hợp lệ.");
    }
    throw new Error("Không thể hoàn tất yêu cầu. Vui lòng thử lại.");
  }
  return payload;
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("vi-VN");
}

function scoreLabel(value) {
  return value === null || value === undefined ? "—" : String(value);
}

export default function TeacherDebateGradingPage() {
  const { workspaces, loading: loadingWorkspaces, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const [sessions, setSessions] = useState([]);
  const [detail, setDetail] = useState(null);
  const [score, setScore] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  // Only the most recent "open session" request may fill the detail panel.
  const openRequest = useRef(0);

  useEffect(() => {
    if (!workspaceId && workspaces.length) setWorkspaceId(workspaces[0].id);
  }, [workspaces, workspaceId]);

  useEffect(() => {
    if (!workspaceId) return undefined;
    let active = true;
    openRequest.current += 1;  // a session still loading belongs to the previous course
    setDetail(null);
    setError("");
    setSessions([]);
    setLoading(true);
    request(API_ENDPOINTS.TEACHER_DEBATE_SESSIONS(workspaceId))
      .then((data) => { if (active) setSessions(data.sessions || []); })
      .catch((err) => { if (active) { setSessions([]); setError(err.message); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [workspaceId]);

  async function exportGrades() {
    setError("");
    try {
      await downloadXlsx({
        filename: `Diem_debate_${workspaceId}_${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: "Điểm debate",
        titleRows: [
          "BẢNG ĐIỂM DEBATE VỚI AMI",
          `Môn học: ${workspaces.find((item) => item.id === workspaceId)?.name || workspaceId} (${workspaceId})`,
        ],
        headers: ["STT", "Sinh viên", "Thời gian", "Số lượt", "Trạng thái", "Điểm AI", "Điểm AI từng lượt", "Điểm giảng viên"],
        rows: sessions.map((session, index) => [
          index + 1,
          session.student || "",
          formatDate(session.created_at),
          session.rounds,
          session.finished ? "Đã kết thúc" : "Đang dở",
          session.ai_score ?? "",
          (session.ai_turn_scores || []).join("; "),
          session.teacher_score ?? "",
        ]),
        colWidths: [6, 22, 22, 10, 16, 10, 24, 16],
        centerCols: [0, 3, 5, 7],
      });
    } catch (err) {
      setError("Không thể xuất Excel: " + err.message);
    }
  }

  async function openSession(sessionId) {
    setError("");
    setSaved(false);
    const ticket = ++openRequest.current;
    try {
      const data = await request(API_ENDPOINTS.TEACHER_DEBATE_SESSION(sessionId));
      if (ticket !== openRequest.current) return;
      setDetail(data);
      setScore(data.teacher_grade ? String(data.teacher_grade.score) : "");
      setComment(data.teacher_grade?.comment || "");
    } catch (err) {
      if (ticket === openRequest.current) setError(err.message);
    }
  }

  async function saveGrade(event) {
    event.preventDefault();
    setSaved(false);
    const value = Number(score);
    if (score.trim() === "" || !Number.isInteger(value) || value < 0 || value > 100) {
      setError("Điểm phải là số nguyên từ 0 đến 100.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const grade = await request(API_ENDPOINTS.TEACHER_DEBATE_GRADE(detail.id), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ score: value, comment: comment.trim() }),
      });
      setDetail((current) => ({ ...current, teacher_grade: grade, teacher_score: grade.score }));
      setSessions((current) => current.map((item) => (
        item.id === detail.id ? { ...item, teacher_score: grade.score } : item
      )));
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 pt-24">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <header className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Chấm debate với Ami</h1>
          <p className="mt-1 text-slate-600">
            Xem từng phiên debate của sinh viên và ghi điểm của bạn. Điểm AI và bảng xếp hạng giữ nguyên.
          </p>
        </header>

        <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="block w-full max-w-md text-sm font-semibold text-slate-800">
          Môn học
          <select
            value={workspaceId}
            onChange={(event) => setWorkspaceId(event.target.value)}
            disabled={loadingWorkspaces}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal"
          >
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
            ))}
          </select>
        </label>
          <button
            type="button"
            onClick={exportGrades}
            disabled={!sessions.length}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-red-200 hover:text-red-600 disabled:opacity-50"
          >
            Xuất Excel
          </button>
        </div>

        {(error || workspaceError) && (
          <div role="alert" className="mb-4 rounded-lg bg-red-50 p-4 text-red-700">{error || workspaceError}</div>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
          <section className="rounded-lg bg-white shadow-sm" aria-label="Danh sách phiên debate">
            {loading && <p className="p-6 text-sm text-slate-500">Đang tải danh sách phiên debate…</p>}
            {!loading && !error && !sessions.length && (
              <p className="p-6 text-sm text-slate-500">Môn học này chưa có phiên debate nào.</p>
            )}
            <ul className="divide-y divide-slate-100">
              {sessions.map((session) => (
                <li key={session.id}>
                  <button
                    type="button"
                    onClick={() => openSession(session.id)}
                    aria-current={detail?.id === session.id ? "true" : undefined}
                    className={`w-full px-4 py-3 text-left hover:bg-slate-50 ${detail?.id === session.id ? "bg-red-50" : ""}`}
                  >
                    <span className="block font-semibold text-slate-900">{session.student}</span>
                    <span className="block text-xs text-slate-500">
                      {formatDate(session.created_at)} · {session.rounds} lượt · {session.finished ? "Đã kết thúc" : "Đang dở"}
                    </span>
                    <span className="mt-1 block text-sm text-slate-700">
                      Điểm AI: {scoreLabel(session.ai_score)} · Giảng viên:{" "}
                      {session.teacher_score === null || session.teacher_score === undefined
                        ? "Chưa chấm"
                        : session.teacher_score}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {detail ? (
            <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="rounded-lg bg-white p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Hội thoại của {detail.student}</h2>
                <ol className="mt-4 space-y-5">
                  {detail.transcript.map((turn) => (
                    <li key={turn.round} className="border-l-4 border-slate-200 pl-4">
                      <p className="text-xs font-semibold uppercase text-slate-500">
                        Lượt {turn.round}{turn.ai_score !== null && turn.ai_score !== undefined ? ` · AI chấm ${turn.ai_score}` : ""}
                      </p>
                      {turn.question
                        ? <p className="mt-1 font-medium text-slate-900">{turn.question}</p>
                        : <p className="mt-1 italic text-slate-400">Không ghi nhận câu hỏi của lượt này</p>}
                      {turn.answer
                        ? <p className="mt-2 whitespace-pre-wrap text-slate-700">{turn.answer}</p>
                        : <p className="mt-2 italic text-slate-400">Sinh viên chưa trả lời</p>}
                    </li>
                  ))}
                </ol>
              </div>

              {/* noValidate: the page shows its own Vietnamese message instead of the browser's. */}
              <form onSubmit={saveGrade} noValidate className="h-fit rounded-lg bg-white p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Chấm điểm</h2>
                <p className="mt-2 text-sm text-slate-600">Điểm AI tổng: {scoreLabel(detail.ai_score)}</p>
                {detail.ai_evaluation?.feedback && (
                  <p className="mt-2 rounded bg-slate-50 p-3 text-sm text-slate-700">{detail.ai_evaluation.feedback}</p>
                )}
                <label className="mt-4 block text-sm font-semibold text-slate-800">
                  Điểm của giảng viên (0–100)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    inputMode="numeric"
                    value={score}
                    onChange={(event) => { setScore(event.target.value); setSaved(false); }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal"
                  />
                </label>
                <label className="mt-4 block text-sm font-semibold text-slate-800">
                  Nhận xét
                  <textarea
                    value={comment}
                    maxLength={2000}
                    rows={5}
                    onChange={(event) => { setComment(event.target.value); setSaved(false); }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="mt-4 w-full rounded-lg bg-red-600 px-4 py-2.5 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {busy ? "Đang lưu…" : "Lưu điểm"}
                </button>
                {saved && <p role="status" className="mt-3 text-sm font-semibold text-emerald-700">Đã lưu điểm.</p>}
                {detail.teacher_grade?.graded_by && (
                  <p className="mt-2 text-xs text-slate-500">
                    Chấm bởi {detail.teacher_grade.graded_by}{detail.teacher_grade.graded_at ? ` · ${formatDate(detail.teacher_grade.graded_at)}` : ""}
                  </p>
                )}
              </form>
            </section>
          ) : (
            <section className="rounded-lg bg-white p-10 text-center text-slate-500 shadow-sm">
              Chọn một phiên debate để xem hội thoại và chấm điểm.
            </section>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
