import { useState } from "react";
import { FaCopy, FaDownload, FaExclamationCircle, FaPaperPlane, FaRedo, FaSpinner, FaTimes } from "react-icons/fa";
import { publishLearningActivity } from "../services/learningActivitiesApi";

export function AgentJobProgress({ job, variant = "spinner" }) {
  if (!job) return null;
  if (variant === "spinner") {
    return (
      <div className="flex items-center gap-3 rounded-lg bg-slate-100 p-4 text-sm text-slate-700" aria-live="polite" role="status">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
          <FaSpinner className="animate-spin" aria-hidden="true" />
        </span>
        <span className="font-medium">Đang tạo nội dung, vui lòng chờ...</span>
      </div>
    );
  }
  const progress = Math.max(0, Math.min(Number(job.progress) || 0, 100));

  return (
    <div className="rounded-lg bg-slate-100 p-3 text-sm" aria-live="polite">
      <div className="flex justify-between gap-3">
        <span className="truncate">Đang tạo</span>
        <span className="shrink-0 font-medium">{progress}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded bg-slate-200">
        <div className="h-full bg-red-500 transition-all" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

export function ArtifactFailureState({ message, onRetry, busy = false }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-amber-950" role="status">
      <div className="flex items-start gap-3">
        <FaExclamationCircle className="mt-1 shrink-0 text-amber-600" />
        <div className="min-w-0">
          <p className="font-semibold">Nội dung chưa sẵn sàng</p>
          <p className="mt-1 text-sm leading-6">{message || "Hệ thống chưa hoàn tất phần này. Bạn có thể thử tạo lại, nội dung đã nhập vẫn được giữ nguyên."}</p>
          {onRetry && (
            <button type="button" disabled={busy} onClick={onRetry} className="mt-4 inline-flex items-center gap-2 rounded border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50">
              <FaRedo /> Tạo lại phần này
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ArtifactActions({ artifact, output, filenamePrefix, onError }) {
  const [exporting, setExporting] = useState("");
  if (!artifact || !output) return null;

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function textValue(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    return String(value);
  }

  function activityLines(activity) {
    return textValue(activity)
      .replace(/\s+(?=(Tiêu đề|Mô tả|Tài nguyên|Bước\s+\d+|Chủ đề|Mục tiêu hoạt động|Nhóm chia|Câu hỏi thảo luận|Tranh biện|Giảng viên kết luận|Đầu ra|Vai trò giảng viên|Vai trò sinh viên)\s*:)/g, "\n")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  function sourceLabel(source, index) {
    if (typeof source === "string") return `[${index + 1}] ${source}`;
    const filename = source?.filename || source?.file_name || source?.title || `Nguồn ${index + 1}`;
    const page = source?.page ? `, trang ${source.page}` : "";
    return `[${index + 1}] ${filename}${page}`;
  }

  function teachingContent() {
    const content = [
      { type: "title", text: textValue(output.title || "Kịch bản giảng dạy") },
      { type: "heading", text: "Mục tiêu học tập" },
      { type: "paragraph", text: textValue(output.learning_goal) },
      { type: "heading", text: "Tiến trình bài giảng" },
    ];

    (output.lesson_flow || []).forEach((item, index) => {
      content.push({
        type: "section",
        text: `${index + 1}. ${textValue(item.title)} (${item.duration_minutes || 0} phút)`,
      });
      content.push({ type: "paragraph", text: `Mục tiêu: ${textValue(item.objective)}` });
      (item.activities || []).forEach((activity) => {
        activityLines(activity).forEach((line) => content.push({ type: "bullet", text: line }));
      });
    });

    content.push({ type: "heading", text: "Câu hỏi thảo luận" });
    (output.main_questions || []).forEach((item, index) => {
      content.push({
        type: "section",
        text: `${index + 1}. ${textValue(item.question)} (${item.estimated_minutes || 0} phút)`,
      });
      content.push({ type: "paragraph", text: `Định hướng trả lời: ${textValue(item.expected_answer)}` });
      (item.follow_up_questions || []).forEach((question) => content.push({ type: "bullet", text: `Gợi mở: ${textValue(question)}` }));
    });

    if (output.evidence?.length) {
      content.push({ type: "heading", text: "Nguồn tham khảo" });
      output.evidence.forEach((source, index) => content.push({ type: "bullet", text: sourceLabel(source, index) }));
    }
    return content;
  }

  function humanizeKey(key) {
    return String(key)
      .replace(/_/g, " ")
      .replace(/\b\w/g, (character) => character.toUpperCase());
  }

  function genericContent() {
    const content = [
      { type: "title", text: textValue(output.title || artifact.payload?.title || filenamePrefix || artifact.module_key || "Kết quả") },
      { type: "heading", text: "Nội dung kết quả" },
    ];

    function appendValue(value, label, depth = 0) {
      if (value === null || value === undefined || depth > 3) return;
      if (typeof value !== "object") {
        content.push({ type: depth === 0 ? "paragraph" : "bullet", text: `${label}: ${textValue(value)}` });
        return;
      }
      if (Array.isArray(value)) {
        value.forEach((item, index) => appendValue(item, `${label} ${index + 1}`, depth + 1));
        return;
      }
      Object.entries(value).forEach(([key, item]) => {
        const itemLabel = label ? `${label} - ${humanizeKey(key)}` : humanizeKey(key);
        if (item && typeof item === "object") {
          content.push({ type: "section", text: itemLabel });
          appendValue(item, itemLabel, depth + 1);
        } else {
          appendValue(item, itemLabel, depth + 1);
        }
      });
    }

    Object.entries(output).forEach(([key, value]) => {
      if (key !== "title") appendValue(value, humanizeKey(key));
    });
    return content;
  }

  function exportContent() {
    return artifact.module_key === "teaching_scenario" ? teachingContent() : genericContent();
  }

  async function copyOutput() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(output, null, 2));
    } catch {
      onError?.("Trình duyệt không cho phép sao chép tự động.");
    }
  }

  async function downloadTeachingDocx() {
    setExporting("docx");
    try {
      const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx");
      const children = exportContent().map((item) => {
        if (item.type === "title") return new Paragraph({ text: item.text, heading: HeadingLevel.TITLE });
        if (item.type === "heading") return new Paragraph({ text: item.text, heading: HeadingLevel.HEADING_1 });
        if (item.type === "section") return new Paragraph({ text: item.text, heading: HeadingLevel.HEADING_2 });
        if (item.type === "bullet") return new Paragraph({ text: item.text, bullet: { level: 0 } });
        return new Paragraph({ children: [new TextRun({ text: item.text })] });
      });
      const document = new Document({ sections: [{ children }] });
      const blob = await Packer.toBlob(document);
      downloadBlob(blob, `${filenamePrefix || artifact.module_key || "artifact"}-${artifact.id}.docx`);
    } catch (error) {
      console.error("DOCX export failed:", error);
      onError?.("Chưa thể tạo file DOCX lúc này. Vui lòng thử lại.");
    } finally {
      setExporting("");
    }
  }

  async function downloadTeachingPdf() {
    setExporting("pdf");
    try {
      const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
        import("pdfmake/build/pdfmake"),
        import("pdfmake/build/vfs_fonts"),
      ]);
      const virtualFileSystem = fonts.pdfMake?.vfs || fonts.vfs || fonts;
      if (typeof pdfMake.addVirtualFileSystem === "function") {
        pdfMake.addVirtualFileSystem(virtualFileSystem);
      } else {
        pdfMake.vfs = virtualFileSystem;
      }
      const content = exportContent().map((item) => {
        if (item.type === "title") return { text: item.text, style: "title" };
        if (item.type === "heading") return { text: item.text, style: "heading" };
        if (item.type === "section") return { text: item.text, style: "section" };
        if (item.type === "bullet") return { text: item.text, style: "bullet", margin: [12, 1, 0, 1] };
        return { text: item.text, style: "paragraph" };
      });
      await pdfMake.createPdf({
        content,
        defaultStyle: { font: "Roboto", fontSize: 10, lineHeight: 1.25 },
        styles: {
          title: { fontSize: 20, bold: true, margin: [0, 0, 0, 18] },
          heading: { fontSize: 14, bold: true, color: "#b91c1c", margin: [0, 14, 0, 6] },
          section: { fontSize: 11, bold: true, margin: [0, 10, 0, 4] },
          paragraph: { margin: [0, 0, 0, 7] },
          bullet: { margin: [12, 1, 0, 1] },
        },
        pageMargins: [42, 42, 42, 42],
      }).download(`${filenamePrefix || artifact.module_key || "artifact"}-${artifact.id}.pdf`);
    } catch (error) {
      console.error("PDF export failed:", error);
      onError?.("Chưa thể tạo file PDF lúc này. Vui lòng thử lại.");
    } finally {
      setExporting("");
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={copyOutput} className="inline-flex items-center gap-2 rounded border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">
        <FaCopy /> Sao chép
      </button>
      <button type="button" disabled={!!exporting} onClick={downloadTeachingDocx} className="inline-flex items-center gap-2 rounded border border-blue-300 px-3 py-2 text-sm text-blue-700 hover:bg-blue-50 disabled:opacity-50">
        <FaDownload /> {exporting === "docx" ? "Đang tạo DOCX..." : "Tải DOCX"}
      </button>
      <button type="button" disabled={!!exporting} onClick={downloadTeachingPdf} className="inline-flex items-center gap-2 rounded border border-red-300 px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50">
        <FaDownload /> {exporting === "pdf" ? "Đang tạo PDF..." : "Tải PDF"}
      </button>
    </div>
  );
}

const PUBLISHABLE_MODULES = new Set([
  "discussion_generator",
  "interactive_case_generator",
  "mindmap_generator",
  "minigame_generator",
]);

// Hand a generated artifact to the students of its course. This system has no
// classrooms: every student assigned to the course sees the activity.
export function PublishActivityButton({ artifact, subjectName, lessonPackageId = null, onPublished, onError }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Remembered per artifact: the lesson designer shows one button while the teacher
  // switches between artifacts, and only those actually handed out are "Đã giao".
  const [publishedIds, setPublishedIds] = useState([]);
  const [form, setForm] = useState({ instructions: "", close_at: "" });

  if (!artifact || !PUBLISHABLE_MODULES.has(artifact.module_key)) return null;
  const courseName = subjectName || artifact.payload?.subject_name || "Môn học";
  const published = publishedIds.includes(artifact.id);

  async function publish(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const activity = await publishLearningActivity({
        artifact_id: artifact.id,
        activity_type: artifact.module_key,
        workspace_id: String(artifact.workspace_id),
        subject_name: courseName,
        title: artifact.payload?.title || "Hoạt động học tập",
        instructions: form.instructions.trim() || null,
        lesson_package_id: lessonPackageId,
        close_at: form.close_at ? new Date(form.close_at).toISOString() : null,
        content: artifact.payload,
      });
      setPublishedIds((current) => [...current, artifact.id]);
      setOpen(false);
      onPublished?.(activity);
    } catch (error) {
      console.error("Learning activity publish failed:", error);
      onError?.(error?.message || "Chưa thể giao hoạt động lúc này. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" disabled={published} onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
        <FaPaperPlane /> {published ? "Đã giao" : "Giao cho sinh viên"}
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="publish-activity-title">
          <form onSubmit={publish} className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h3 id="publish-activity-title" className="text-lg font-semibold">Giao hoạt động cho sinh viên</h3>
              <button type="button" title="Đóng" onClick={() => setOpen(false)} className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><FaTimes /></button>
            </div>
            <p className="mt-2 text-sm text-slate-600">Hoạt động sẽ hiện với mọi sinh viên của môn {courseName}.</p>
            <label className="mt-4 block text-sm font-medium">
              Hướng dẫn cho sinh viên
              <textarea rows={3} maxLength={2000} value={form.instructions} onChange={(event) => setForm((current) => ({ ...current, instructions: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
            </label>
            <label className="mt-4 block text-sm font-medium">
              Hạn hoàn thành (không bắt buộc)
              <input type="datetime-local" value={form.close_at} onChange={(event) => setForm((current) => ({ ...current, close_at: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
            </label>
            <button type="submit" disabled={busy} className="mt-5 w-full rounded-lg bg-red-600 p-3 font-semibold text-white disabled:opacity-50">
              {busy ? "Đang giao..." : "Giao hoạt động"}
            </button>
          </form>
        </div>
      )}
    </>
  );
}
