import { useEffect, useRef, useState } from "react";
import MindmapTreeView from "./MindmapTreeView";
import { AgentJobProgress } from "./AgentJobUi";
import { friendlyArtifactMessage, logArtifactFailure } from "../utils/artifactErrors";
import { getArtifact, submitProfileJob, waitForJob } from "../services/agentModulesApi";
import { fetchDocumentMindmap, publishDocumentMindmap } from "../services/documentApi";

const storageKey = (documentId) => `document-mindmap-${documentId}`;

function remember(documentId, artifactId) {
  try { localStorage.setItem(storageKey(documentId), String(artifactId)); } catch { /* storage may be blocked */ }
}

// Mindmap của riêng một tài liệu: dùng lại mô-đun mindmap_generator của Ami Creator với document_ids=[id].
export default function DocumentMindmap({ documentId, workspaceId, name, onClose }) {
  const [artifact, setArtifact] = useState(null);
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState(false);
  const [loading, setLoading] = useState(true);
  const controller = useRef(null);
  const canGenerate = ["teacher", "admin"].includes(localStorage.getItem("user_role"));

  async function share(artifactId) {
    try {
      await publishDocumentMindmap(documentId, artifactId);
      setShared(true);
      setError("");
    } catch (failure) {
      setError(`Đã tạo nhưng chưa chia sẻ được cho sinh viên: ${failure.message}`);
    }
  }

  useEffect(() => {
    const loader = new AbortController();
    (async () => {
      // Bản giảng viên đã chia sẻ là bản sinh viên đang xem, nên luôn ưu tiên.
      const published = await fetchDocumentMindmap(documentId, loader.signal).catch(() => null);
      if (published) { setArtifact(published.artifact); setShared(true); return; }
      let artifactId = null;
      try { artifactId = canGenerate ? localStorage.getItem(storageKey(documentId)) : null; } catch { /* ignore */ }
      if (artifactId) {
        await getArtifact(artifactId).then(setArtifact).catch(() => {
          try { localStorage.removeItem(storageKey(documentId)); } catch { /* ignore */ }
        });
      }
    })().finally(() => { if (!loader.signal.aborted) setLoading(false); });
    return () => { loader.abort(); controller.current?.abort(); };
  }, [documentId, canGenerate]);

  async function generate() {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setError("");
    try {
      const created = await submitProfileJob("ami_creator", "mindmap_generator", {
        workspace_id: workspaceId,
        idempotency_key: `document-mindmap-${documentId}-${globalThis.crypto?.randomUUID?.() || Date.now()}`,
        input_payload: {
          subject_name: (name || "Tài liệu").slice(0, 200),
          learning_goal: `Tóm lược cấu trúc kiến thức chính của tài liệu "${name || documentId}"`,
          max_depth: 3,
          audience_level: "MBA",
          document_ids: [documentId],
        },
      });
      setJob(created);
      const finished = await waitForJob(created.id, { signal: current.signal, onUpdate: setJob });
      const artifactId = finished.result_payload?.artifact_id;
      if (finished.status !== "completed" || !artifactId) {
        setError(friendlyArtifactMessage(finished.status === "completed" ? { code: "module_output_validation_failed" } : finished));
        return;
      }
      setArtifact(await getArtifact(artifactId));
      remember(documentId, artifactId);
      setShared(false);
      await share(artifactId);
    } catch (failure) {
      if (failure.name !== "AbortError") {
        logArtifactFailure(failure);
        setError(friendlyArtifactMessage(failure));
      }
    } finally {
      if (!current.signal.aborted) { setBusy(false); setJob(null); }
    }
  }

  const output = artifact?.payload;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Bản đồ tư duy của tài liệu" onClick={onClose}>
      <div className="my-6 w-full max-w-4xl rounded-lg bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900">Bản đồ tư duy</h2>
            <p className="truncate text-sm text-slate-500">{name}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded px-3 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100">Đóng</button>
        </div>
        {busy && <AgentJobProgress job={job || { progress: 0 }} />}
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {output && <MindmapTreeView output={output} sources={output.evidence || artifact.evidence || []} title="Mindmap của tài liệu" />}
        {!canGenerate && !loading && !output && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-slate-500">Giảng viên chưa tạo bản đồ tư duy cho tài liệu này.</p>}
        {canGenerate && !busy && !loading && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={generate} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
              {output ? "Tạo lại" : "Tạo bản đồ tư duy"}
            </button>
            {output && !shared && <button type="button" onClick={() => share(artifact.id)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:border-red-300">Chia sẻ cho sinh viên</button>}
            {output && shared && <span className="text-sm text-emerald-700">Sinh viên của môn học đang xem bản này.</span>}
          </div>
        )}
      </div>
    </div>
  );
}
