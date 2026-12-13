import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FaBookOpen, FaChalkboardTeacher, FaCheck, FaComments, FaExclamationTriangle, FaGamepad, FaLayerGroup, FaMagic, FaProjectDiagram, FaPuzzlePiece, FaSave } from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import DocumentSelector from "../components/DocumentSelector";
import MindmapTreeView from "../components/MindmapTreeView";
import SourceReferences from "../components/SourceReferences";
import SourceRefChips from "../components/SourceRefChips";
import TeachingActivityList from "../components/TeachingActivityList";
import { AgentJobProgress, ArtifactActions, PublishActivityButton } from "../components/AgentJobUi";
import { friendlyArtifactMessage, logArtifactFailure } from "../utils/artifactErrors";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import { getArtifact, submitProfileJob, waitForJob } from "../services/agentModulesApi";
import { createLessonPackage, getLessonPackage, updateLessonPackage } from "../services/lessonPackagesApi";

const MODES = [
  { key: "teaching_scenario", label: "Kịch bản giảng dạy", description: "Tiến trình dài, hoạt động và câu hỏi chính" },
  { key: "theory_lecture_generator", label: "Giảng dạy lý thuyết", description: "Các điểm kiến thức trọng tâm để giảng viên trình bày" },
  { key: "interactive_case_generator", label: "Tình huống tương tác", description: "Case phân nhánh xen kẽ bài học" },
  { key: "mindmap_generator", label: "Bản đồ tư duy", description: "Tổng hợp cuối bài bằng cây kiến thức" },
  { key: "discussion_generator", label: "Câu hỏi thảo luận", description: "Cụm đào sâu và tổng kết cuối bài" },
  { key: "minigame_generator", label: "Minigame", description: "Thử thách củng cố cuối bài" },
];

const STUDENT_AUDIENCE = "Sinh viên";
const ACTIVITY_MODES = MODES.filter((mode) => !["teaching_scenario", "theory_lecture_generator"].includes(mode.key));

// Default allocations fit exactly within the default 90-minute in-class budget.
const DEFAULT_TIMES = {
  pre_class_minutes: 30,
  in_class_minutes: 90,
  post_class_minutes: 10,
  theory_minutes: 30,
  interactive_case_minutes: 15,
  discussion_minutes: 20,
  minigame_minutes: 10,
  mindmap_minutes: 15,
};

const MODE_ICON = {
  teaching_scenario: FaBookOpen,
  theory_lecture_generator: FaChalkboardTeacher,
  interactive_case_generator: FaPuzzlePiece,
  mindmap_generator: FaProjectDiagram,
  discussion_generator: FaComments,
  minigame_generator: FaGamepad,
};

const MODE_DURATION_FIELD = {
  interactive_case_generator: { field: "interactive_case_minutes", fallback: DEFAULT_TIMES.interactive_case_minutes, min: 15, max: 180 },
  discussion_generator: { field: "discussion_minutes", fallback: DEFAULT_TIMES.discussion_minutes, min: 10, max: 180 },
  minigame_generator: { field: "minigame_minutes", fallback: DEFAULT_TIMES.minigame_minutes, min: 10, max: 120 },
  mindmap_generator: { field: "mindmap_minutes", fallback: DEFAULT_TIMES.mindmap_minutes, min: 5, max: 60 },
};

function requestKey(moduleKey) {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return `lesson-designer-${moduleKey}-${suffix}`;
}

function minutesOrDefault(value, fallback) {
  const minutes = Number(value);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : fallback;
}

function formatMinutesLabel(value, fallback) {
  return `${minutesOrDefault(value, fallback)} phút`;
}

function moduleDuration(moduleKey, form) {
  if (moduleKey === "theory_lecture_generator") return minutesOrDefault(form.theory_minutes, DEFAULT_TIMES.theory_minutes);
  if (moduleKey === "interactive_case_generator") return minutesOrDefault(form.interactive_case_minutes, DEFAULT_TIMES.interactive_case_minutes);
  if (moduleKey === "discussion_generator") return minutesOrDefault(form.discussion_minutes, DEFAULT_TIMES.discussion_minutes);
  if (moduleKey === "minigame_generator") return minutesOrDefault(form.minigame_minutes, DEFAULT_TIMES.minigame_minutes);
  if (moduleKey === "mindmap_generator") return minutesOrDefault(form.mindmap_minutes, DEFAULT_TIMES.mindmap_minutes);
  return minutesOrDefault(form.in_class_minutes, DEFAULT_TIMES.in_class_minutes);
}

function moduleLearningGoal(moduleKey, form) {
  const base = form.learning_goal;
  if (moduleKey === "theory_lecture_generator") return `${base}\n\nTập trung trình bày các kiến thức lý thuyết cốt lõi của chủ đề, không tạo hoạt động tương tác. Các ý giảng viên yêu cầu: ${form.theory_focus || "Tự xác định từ tài liệu."}`;
  if (moduleKey === "interactive_case_generator") return `${base}\n\nTạo tình huống tương tác có thể chèn xen kẽ vào giữa bài học, mỗi quyết định gắn với một bước ứng dụng hoặc phản biện.`;
  if (moduleKey === "mindmap_generator") {
    const mindmapMinutes = minutesOrDefault(form.mindmap_minutes, DEFAULT_TIMES.mindmap_minutes);
    return `${base}\n\nChủ đề bài học: ${form.topic}\nThiết kế bản đồ tư duy dạng cây dùng ở cuối bài để tổng hợp các nhánh kiến thức, quan hệ và ví dụ quản trị. Tự chọn node gốc phù hợp nhất từ mục tiêu và tài liệu.\nThời lượng triển khai gợi ý trên lớp: ${mindmapMinutes} phút.`;
  }
  if (moduleKey === "discussion_generator") return `${base}\n\nTạo cụm câu hỏi thảo luận cuối bài để đào sâu, phản biện và rút ra kết luận ứng dụng.`;
  if (moduleKey === "minigame_generator") return `${base}\n\nTạo minigame cuối bài để củng cố nhanh, kiểm tra hiểu biết và tạo động lực tham gia.`;
  return base;
}

function buildPayload(moduleKey, form, documentIds) {
  const common = {
    subject_name: form.subject_name,
    learning_goal: moduleLearningGoal(moduleKey, form),
    document_ids: documentIds.length ? documentIds : null,
  };
  if (moduleKey === "teaching_scenario") {
    const preClassMinutes = minutesOrDefault(form.pre_class_minutes, DEFAULT_TIMES.pre_class_minutes);
    const inClassMinutes = minutesOrDefault(form.in_class_minutes, DEFAULT_TIMES.in_class_minutes);
    const postClassMinutes = minutesOrDefault(form.post_class_minutes, DEFAULT_TIMES.post_class_minutes);
    return {
      ...common,
      duration_minutes: preClassMinutes + inClassMinutes + postClassMinutes,
      pre_class_minutes: preClassMinutes,
      in_class_minutes: inClassMinutes,
      post_class_minutes: postClassMinutes,
      interactive_case_minutes: minutesOrDefault(form.interactive_case_minutes, DEFAULT_TIMES.interactive_case_minutes),
      discussion_minutes: minutesOrDefault(form.discussion_minutes, DEFAULT_TIMES.discussion_minutes),
      minigame_minutes: minutesOrDefault(form.minigame_minutes, DEFAULT_TIMES.minigame_minutes),
      mindmap_minutes: minutesOrDefault(form.mindmap_minutes, DEFAULT_TIMES.mindmap_minutes),
      theory_minutes: minutesOrDefault(form.theory_minutes, DEFAULT_TIMES.theory_minutes),
      learner_level: STUDENT_AUDIENCE,
    };
  }
  if (moduleKey === "theory_lecture_generator") return { ...common, topic: form.topic, theory_focus: form.theory_focus, duration_minutes: moduleDuration(moduleKey, form), audience_level: STUDENT_AUDIENCE };
  if (moduleKey === "discussion_generator") return { ...common, duration_minutes: moduleDuration(moduleKey, form), audience_level: STUDENT_AUDIENCE };
  if (moduleKey === "interactive_case_generator") return { ...common, case_topic: `${form.topic} - tình huống xen kẽ trong bài`, duration_minutes: moduleDuration(moduleKey, form), audience_level: STUDENT_AUDIENCE };
  if (moduleKey === "mindmap_generator") return { ...common, duration_minutes: moduleDuration(moduleKey, form), audience_level: STUDENT_AUDIENCE };
  return { ...common, duration_minutes: moduleDuration(moduleKey, form), audience_level: STUDENT_AUDIENCE };
}

function ModulePlannerRow({ mode, checked, busy, form, onToggle, onUpdate }) {
  const Icon = MODE_ICON[mode.key] || FaLayerGroup;
  const durationConfig = MODE_DURATION_FIELD[mode.key];
  return (
    <label className={`flex min-w-0 items-center gap-3 rounded-lg border px-3 py-3 transition ${
      checked ? "border-slate-300 bg-white shadow-sm" : "border-slate-200 bg-slate-50 text-slate-500"
    } ${busy ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-red-200"}`}>
      <input type="checkbox" disabled={busy} checked={checked} onChange={() => onToggle(mode.key)} className="h-4 w-4 shrink-0" />
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${checked ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-400"}`}>
        <Icon />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-slate-900">{mode.label}</span>
        <span className="mt-0.5 block truncate text-xs text-slate-500">{mode.description}</span>
      </span>
      {durationConfig && (
        <span className="w-28 shrink-0">
          <input
            type="number"
            min={durationConfig.min}
            max={durationConfig.max}
            disabled={busy || !checked}
            value={form[durationConfig.field]}
            onChange={(event) => onUpdate(durationConfig.field, event.target.value)}
            placeholder={`${durationConfig.fallback} phút`}
            className="w-full rounded-md border border-slate-200 bg-white px-2 py-2 text-right text-sm font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
          />
        </span>
      )}
    </label>
  );
}

function LessonComponentsPlanner({
  busy,
  form,
  selectedModes,
  scenarioPreClassMinutes,
  scenarioInClassMinutes,
  scenarioPostClassMinutes,
  scenarioTotalMinutes,
  selectedActivityMinutes,
  activityMinutesOverLimit,
  onToggle,
  onUpdate,
}) {
  const allocatedPercent = Math.min(100, Math.round((selectedActivityMinutes / Math.max(1, scenarioInClassMinutes)) * 100));
  const teachingSelected = selectedModes.includes("teaching_scenario");
  const theorySelected = selectedModes.includes("theory_lecture_generator");
  const TeachingIcon = MODE_ICON.teaching_scenario;
  const TheoryIcon = MODE_ICON.theory_lecture_generator;

  return (
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><FaLayerGroup className="text-red-600" /> Thành phần bài giảng</h2>
          <p className="mt-1 text-sm text-slate-500">Chọn các phần sẽ tạo và phân bổ thời lượng theo tiến trình học.</p>
        </div>
        <span className="rounded-md bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">
          {scenarioTotalMinutes} phút
        </span>
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Kịch bản tổng thể</div>
        <label className={`flex min-w-0 items-start gap-3 rounded-lg border bg-white px-3 py-3 shadow-sm ${busy ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
          <input type="checkbox" disabled={busy} checked={teachingSelected} onChange={() => onToggle("teaching_scenario")} className="mt-1 h-4 w-4 shrink-0" />
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-50 text-red-600"><TeachingIcon /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900">Kịch bản giảng dạy</span>
            <span className="mt-1 block text-xs text-slate-500">Khung hoạt động trước giờ học, trên lớp và sau giờ học.</span>
            {teachingSelected && (
              <span className="mt-3 grid gap-2 md:grid-cols-3">
                <span>
                  <span className="mb-1 block text-xs font-semibold text-slate-600">Trước giờ học</span>
                  <input type="number" min="5" max="180" disabled={busy} value={form.pre_class_minutes} onChange={(event) => onUpdate("pre_class_minutes", event.target.value)} placeholder={`${DEFAULT_TIMES.pre_class_minutes} phút`} className="w-full rounded-md border border-slate-200 px-2 py-2 text-sm font-semibold" />
                </span>
                <span>
                  <span className="mb-1 block text-xs font-semibold text-slate-600">Trên lớp</span>
                  <input type="number" min="15" max="240" disabled={busy} value={form.in_class_minutes} onChange={(event) => onUpdate("in_class_minutes", event.target.value)} placeholder={`${DEFAULT_TIMES.in_class_minutes} phút`} className="w-full rounded-md border border-slate-200 px-2 py-2 text-sm font-semibold" />
                </span>
                <span>
                  <span className="mb-1 block text-xs font-semibold text-slate-600">Sau giờ học</span>
                  <input type="number" min="1" max="120" disabled={busy} value={form.post_class_minutes} onChange={(event) => onUpdate("post_class_minutes", event.target.value)} placeholder={`${DEFAULT_TIMES.post_class_minutes} phút`} className="w-full rounded-md border border-slate-200 px-2 py-2 text-sm font-semibold" />
                </span>
              </span>
            )}
          </span>
        </label>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Trên lớp</div>
            <div className="mt-1 text-sm text-slate-600">Giảng dạy lý thuyết và các hoạt động phụ cùng nằm trong ngân sách giờ học trực tiếp.</div>
          </div>
          <span className={`rounded-md px-3 py-1.5 text-sm font-bold ${activityMinutesOverLimit ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>
            {selectedActivityMinutes}/{scenarioInClassMinutes} phút
          </span>
        </div>
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className={`h-full rounded-full ${activityMinutesOverLimit ? "bg-red-500" : "bg-emerald-500"}`} style={{ width: `${allocatedPercent}%` }} />
        </div>
        <div className="space-y-2">
          <label className={`flex min-w-0 items-start gap-3 rounded-lg border bg-white px-3 py-3 shadow-sm ${busy ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
            <input type="checkbox" disabled={busy} checked={theorySelected} onChange={() => onToggle("theory_lecture_generator")} className="mt-1 h-4 w-4 shrink-0" />
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-600"><TheoryIcon /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900">Giảng dạy lý thuyết</span>
              <span className="mt-1 block text-xs text-slate-500">AI chọn điểm trọng tâm từ tài liệu và bám theo ý giảng viên nhập.</span>
              {theorySelected && <span className="mt-3 grid gap-2 md:grid-cols-[1fr_9rem]">
                <textarea rows={2} disabled={busy} value={form.theory_focus} onChange={(event) => onUpdate("theory_focus", event.target.value)} placeholder="Ý bắt buộc cần trình bày (không bắt buộc)" className="w-full rounded-md border border-slate-200 px-2 py-2 text-sm" />
                <input type="number" min="10" max="180" disabled={busy} value={form.theory_minutes} onChange={(event) => onUpdate("theory_minutes", event.target.value)} placeholder={`${DEFAULT_TIMES.theory_minutes} phút`} className="w-full rounded-md border border-slate-200 px-2 py-2 text-sm font-semibold" />
              </span>}
            </span>
          </label>
          {ACTIVITY_MODES.map((mode) => (
            <ModulePlannerRow
              key={mode.key}
              mode={mode}
              checked={selectedModes.includes(mode.key)}
              busy={busy}
              form={form}
              onToggle={onToggle}
              onUpdate={onUpdate}
            />
          ))}
        </div>
        {activityMinutesOverLimit && (
          <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
            Tổng phân bổ trên lớp vượt {selectedActivityMinutes - scenarioInClassMinutes} phút. Giảm thời lượng hoặc bỏ bớt một nội dung.
          </p>
        )}
      </div>

      <div className="mt-4 grid gap-2 text-sm md:grid-cols-3">
        <div className="rounded-md bg-slate-50 px-3 py-2"><span className="block text-xs text-slate-500">Trước giờ học</span><strong>{formatMinutesLabel(form.pre_class_minutes, DEFAULT_TIMES.pre_class_minutes)}</strong></div>
        <div className="rounded-md bg-slate-50 px-3 py-2"><span className="block text-xs text-slate-500">Trên lớp</span><strong>{formatMinutesLabel(form.in_class_minutes, DEFAULT_TIMES.in_class_minutes)}</strong></div>
        <div className="rounded-md bg-slate-50 px-3 py-2"><span className="block text-xs text-slate-500">Sau giờ học</span><strong>{formatMinutesLabel(form.post_class_minutes, DEFAULT_TIMES.post_class_minutes)}</strong></div>
      </div>
    </section>
  );
}

function ResultContent({ moduleKey, output, sources = [] }) {
  if (moduleKey === "teaching_scenario") return <div className="space-y-3">{output.lesson_flow?.map((item, index) => <section key={index} className="border-l-4 border-red-400 bg-slate-50 p-4"><div className="flex justify-between gap-3"><h3 className="font-semibold">{index + 1}. {item.title}</h3><span className="text-sm text-slate-500">{item.duration_minutes} phút</span></div><p className="mt-2 text-sm text-slate-600">{item.objective}</p><TeachingActivityList activities={item.activities || []} /></section>)}{output.main_questions?.length > 0 && <section className="rounded-lg border border-slate-200 p-4"><h3 className="font-semibold text-slate-900">Câu hỏi trọng tâm</h3><div className="mt-3 space-y-3">{output.main_questions.map((question, index) => <div key={index} className="rounded bg-slate-50 p-3 text-sm"><strong>{index + 1}. {question.question}</strong><p className="mt-1 text-slate-600">{question.expected_answer}<SourceRefChips sourceRefs={question.source_refs} sources={sources} /></p></div>)}</div></section>}</div>;
  if (moduleKey === "theory_lecture_generator") return <div className="space-y-3">{output.delivery_notes && <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950"><strong>Gợi ý trình bày:</strong> {output.delivery_notes}</div>}{output.key_points?.map((item, index) => <section key={index} className="rounded-lg border border-slate-200 p-4"><h3 className="font-semibold text-slate-900">{index + 1}. {item.title}</h3><p className="mt-2 text-sm leading-6 text-slate-700">{item.explanation}<SourceRefChips sourceRefs={item.source_refs} sources={sources} /></p>{item.terms?.length > 0 && <p className="mt-3 text-xs font-semibold text-slate-500">Thuật ngữ: {item.terms.join(", ")}</p>}{item.examples?.length > 0 && <div className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-950"><strong>Ví dụ:</strong> {item.examples.join(" ")}</div>}</section>)}</div>;
  if (moduleKey === "discussion_generator") return <div className="space-y-3">{output.questions?.map((item, index) => <section key={index} className="rounded-lg border border-slate-200 p-4"><h3 className="font-semibold">{index + 1}. {item.question}</h3><p className="mt-2 text-sm text-slate-600">{item.purpose}</p><div className="mt-3 rounded bg-blue-50 p-3 text-sm text-blue-950">{item.expected_direction}<SourceRefChips sourceRefs={item.source_refs} sources={sources} /></div></section>)}</div>;
  if (moduleKey === "interactive_case_generator") return <div className="space-y-4"><p className="rounded-lg bg-slate-50 p-4">{output.context}</p>{output.decisions?.map((item, index) => <section key={item.id || index} className="rounded-lg border border-slate-200 p-4"><h3 className="font-semibold">{index + 1}. {item.question}</h3>{item.rationale && <p className="mt-2 text-sm text-slate-600">{item.rationale}<SourceRefChips sourceRefs={item.source_refs} sources={sources} /></p>}<div className="mt-3 grid gap-2 md:grid-cols-2">{item.options?.map((option, optionIndex) => <div key={optionIndex} className={`rounded-lg p-3 text-sm ${optionIndex === item.recommended_option ? "bg-emerald-50 text-emerald-950" : "bg-slate-50"}`}><strong>{option.label}</strong><p className="mt-1">{option.consequence}</p></div>)}</div></section>)}</div>;
  if (moduleKey === "mindmap_generator") return <><div className="mb-4 rounded-lg bg-blue-50 p-4 text-blue-950">{output.suggested_activity}</div><MindmapTreeView output={output} sources={sources} /></>;
  return <div className="space-y-3">{output.challenges?.map((item, index) => <section key={index} className="rounded-lg border border-slate-200 p-4"><h3 className="font-semibold">{index + 1}. {item.title}</h3><p className="mt-2">{item.prompt}</p><div className="mt-3 rounded bg-emerald-50 p-3 text-sm text-emerald-950"><strong>Gợi ý đáp án:</strong> {item.correct_answer}</div>{item.explanation && <p className="mt-3 text-sm text-slate-600">{item.explanation}<SourceRefChips sourceRefs={item.source_refs} sources={sources} /></p>}</section>)}</div>;
}

function IntegratedLessonPlan({ artifacts = {}, form }) {
  const teaching = artifacts.teaching_scenario?.payload;
  const theory = artifacts.theory_lecture_generator?.payload;
  const cases = artifacts.interactive_case_generator?.payload;
  const mindmap = artifacts.mindmap_generator?.payload;
  const discussion = artifacts.discussion_generator?.payload;
  const minigame = artifacts.minigame_generator?.payload;
  if (!teaching && !theory && !cases && !mindmap && !discussion && !minigame) return null;

  const lessonFlow = teaching?.lesson_flow || [];
  const decisions = cases?.decisions || [];
  const insertAfter = decisions.length ? Math.max(1, Math.ceil(lessonFlow.length / Math.max(1, decisions.length + 1))) : 0;

  return <section className="rounded-lg bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900"><FaLayerGroup className="text-red-600" /> Lộ trình bài giảng tích hợp</h2>
        <p className="mt-1 text-sm text-slate-600">Kịch bản chính được kéo dài, tình huống tương tác xen kẽ; cuối bài tổng hợp bằng mindmap, thảo luận và minigame.</p>
      </div>
      <span className="rounded bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">{minutesOrDefault(form.in_class_minutes, DEFAULT_TIMES.in_class_minutes)} phút trên lớp</span>
    </div>

    <div className="mt-5 space-y-3">
      {theory && <article className="rounded-lg border border-blue-200 bg-blue-50 p-4"><h3 className="flex items-center gap-2 font-semibold text-blue-950"><FaChalkboardTeacher /> Giảng dạy lý thuyết</h3><p className="mt-2 text-sm text-blue-900">{theory.key_points?.length || 0} điểm kiến thức trọng tâm để giảng viên trình bày</p></article>}
      {lessonFlow.map((item, index) => {
        const decisionIndex = insertAfter ? Math.floor((index + 1) / insertAfter) - 1 : -1;
        const decision = insertAfter && (index + 1) % insertAfter === 0 ? decisions[decisionIndex] : null;
        return <div key={`${item.title}-${index}`} className="space-y-3">
          <article className="rounded-lg border border-slate-200 p-4">
            <div className="flex justify-between gap-3"><h3 className="font-semibold">{index + 1}. {item.title}</h3><span className="text-sm text-slate-500">{item.duration_minutes} phút</span></div>
            <p className="mt-2 text-sm text-slate-600">{item.objective}</p>
          </article>
          {decision && <article className="rounded-lg border border-amber-200 bg-amber-50 p-4">
            <h3 className="flex items-center gap-2 font-semibold text-amber-950"><FaPuzzlePiece /> Tình huống xen kẽ: {decision.question}</h3>
            <p className="mt-2 text-sm text-amber-900">{decision.situation}</p>
          </article>}
        </div>;
      })}
    </div>

    <div className="mt-5 grid gap-3 md:grid-cols-3">
      {mindmap && <div className="rounded-lg border border-blue-200 bg-blue-50 p-4"><h3 className="flex items-center gap-2 font-semibold text-blue-950"><FaProjectDiagram /> Bản đồ tư duy</h3><p className="mt-2 text-sm text-blue-900">{mindmap.title}</p></div>}
      {discussion && <div className="rounded-lg border border-violet-200 bg-violet-50 p-4"><h3 className="flex items-center gap-2 font-semibold text-violet-950"><FaComments /> Thảo luận cuối bài</h3><p className="mt-2 text-sm text-violet-900">{discussion.questions?.length || 0} câu hỏi đào sâu</p></div>}
      {minigame && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4"><h3 className="flex items-center gap-2 font-semibold text-emerald-950"><FaGamepad /> Minigame</h3><p className="mt-2 text-sm text-emerald-900">{minigame.challenges?.length || 0} thử thách củng cố</p></div>}
    </div>
  </section>;
}

export default function LessonDesignerPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const abortRef = useRef([]);
  const { workspaces, loading: workspaceLoading, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const [form, setForm] = useState({
    subject_name: "",
    topic: "",
    learning_goal: "",
    theory_focus: "",
    theory_minutes: String(DEFAULT_TIMES.theory_minutes),
    audience_level: STUDENT_AUDIENCE,
    pre_class_minutes: String(DEFAULT_TIMES.pre_class_minutes),
    in_class_minutes: String(DEFAULT_TIMES.in_class_minutes),
    post_class_minutes: String(DEFAULT_TIMES.post_class_minutes),
    interactive_case_minutes: String(DEFAULT_TIMES.interactive_case_minutes),
    discussion_minutes: String(DEFAULT_TIMES.discussion_minutes),
    minigame_minutes: String(DEFAULT_TIMES.minigame_minutes),
    mindmap_minutes: String(DEFAULT_TIMES.mindmap_minutes),
  });
  const [selectedModes, setSelectedModes] = useState(MODES.map((item) => item.key));
  const [documentIds, setDocumentIds] = useState([]);
  const [jobs, setJobs] = useState({});
  const [artifacts, setArtifacts] = useState({});
  const [errors, setErrors] = useState({});
  const [validationIssues, setValidationIssues] = useState({});
  const [activeTab, setActiveTab] = useState(MODES[0].key);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [packageId, setPackageId] = useState(searchParams.get("lesson") || "");
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => { if (!new Set(["teacher", "admin"]).has(localStorage.getItem("user_role"))) navigate("/"); }, [navigate]);
  useEffect(() => { if (!workspaceId && workspaces.length) { setWorkspaceId(workspaces[0].id); setForm((value) => ({ ...value, subject_name: workspaces[0].name })); } }, [workspaceId, workspaces]);
  useEffect(() => () => abortRef.current.forEach((controller) => controller.abort()), []);
  useEffect(() => {
    const lessonId = searchParams.get("lesson");
    if (!lessonId) return;
    getLessonPackage(lessonId).then((lesson) => {
      setPackageId(lesson.id);
      setWorkspaceId(lesson.workspace_id);
      setForm((current) => ({ ...current, ...lesson.form, subject_name: lesson.subject_name, topic: lesson.topic, learning_goal: lesson.learning_goal, audience_level: STUDENT_AUDIENCE }));
      setDocumentIds(lesson.document_ids || []);
      setSelectedModes(lesson.selected_modes?.length ? lesson.selected_modes : MODES.map((item) => item.key));
      setArtifacts(lesson.artifacts || {});
      const firstMode = lesson.selected_modes?.[0] || Object.keys(lesson.artifacts || {})[0];
      if (firstMode) setActiveTab(firstMode);
    }).catch((error) => {
      logArtifactFailure(error);
      setErrors((current) => ({ ...current, form: friendlyArtifactMessage(error, "Chưa thể mở bài giảng lúc này.") }));
    });
  }, [searchParams]);
  useEffect(() => {
    if (!selectedModes.includes(activeTab) && selectedModes.length) setActiveTab(selectedModes[0]);
  }, [activeTab, selectedModes]);

  const update = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  const toggleMode = (key) => setSelectedModes((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);

  async function runModule(moduleKey) {
    const controller = new AbortController();
    abortRef.current.push(controller);
    try {
      const created = await submitProfileJob("ami_creator", moduleKey, { workspace_id: workspaceId, idempotency_key: requestKey(moduleKey), input_payload: buildPayload(moduleKey, form, documentIds) });
      setJobs((current) => ({ ...current, [moduleKey]: created }));
      const finished = await waitForJob(created.id, { signal: controller.signal, onUpdate: (job) => setJobs((current) => ({ ...current, [moduleKey]: job })) });
      if (finished.status !== "completed") {
        setValidationIssues((current) => ({ ...current, [moduleKey]: [] }));
        setErrors((current) => ({ ...current, [moduleKey]: friendlyArtifactMessage(finished) }));
        return;
      }
      const artifactId = finished.result_payload?.artifact_id;
      if (!artifactId) {
        setErrors((current) => ({ ...current, [moduleKey]: friendlyArtifactMessage({ code: "module_output_validation_failed" }) }));
        return;
      }
      const artifact = await getArtifact(artifactId);
      setArtifacts((current) => ({ ...current, [moduleKey]: artifact }));
      setValidationIssues((current) => ({ ...current, [moduleKey]: [] }));
    } catch (error) {
      if (error.name !== "AbortError") {
        logArtifactFailure(error);
        setErrors((current) => ({ ...current, [moduleKey]: friendlyArtifactMessage(error) }));
      }
    }
  }

  async function generate(event) {
    event.preventDefault();
    if (!selectedModes.length) return;
    if (selectedActivityMinutes > scenarioInClassMinutes) {
      setErrors((current) => ({
        ...current,
        form: "Tổng thời lượng các hoạt động phụ đang vượt thời lượng trên lớp. Vui lòng giảm bớt hoặc tăng thời lượng trên lớp.",
      }));
      return;
    }
    abortRef.current.forEach((controller) => controller.abort());
    abortRef.current = [];
    setBusy(true); setJobs({}); setArtifacts({}); setErrors({}); setValidationIssues({}); setActiveTab(selectedModes[0]);
    await Promise.allSettled(selectedModes.map(runModule));
    setBusy(false);
  }

  async function retryModule(moduleKey) {
    setBusy(true);
    setActiveTab(moduleKey);
    setErrors((current) => ({ ...current, [moduleKey]: undefined }));
    setValidationIssues((current) => ({ ...current, [moduleKey]: [] }));
    setArtifacts((current) => ({ ...current, [moduleKey]: undefined }));
    await runModule(moduleKey);
    setBusy(false);
  }

  async function saveLesson() {
    if (!workspaceId || form.topic.trim().length < 3 || form.learning_goal.trim().length < 10) {
      setErrors((current) => ({ ...current, form: "Nhập đủ chủ đề và mục tiêu trước khi lưu." }));
      return;
    }
    setSaving(true); setSaveMessage("");
    const payload = {
      workspace_id: workspaceId,
      subject_name: form.subject_name,
      topic: form.topic,
      learning_goal: form.learning_goal,
      form,
      document_ids: documentIds,
      selected_modes: selectedModes,
      artifacts,
      status: "draft",
    };
    try {
      const saved = packageId
        ? await updateLessonPackage(packageId, payload)
        : await createLessonPackage(payload);
      setPackageId(saved.id);
      setSearchParams({ lesson: saved.id }, { replace: true });
      setSaveMessage(`Đã lưu phiên bản ${saved.version}.`);
    } catch (error) {
      logArtifactFailure(error);
      setErrors((current) => ({ ...current, form: friendlyArtifactMessage(error, "Chưa thể lưu bài giảng lúc này.") }));
    } finally {
      setSaving(false);
    }
  }

  const visibleModes = MODES.filter((item) => selectedModes.includes(item.key));
  const activeArtifact = artifacts[activeTab];
  const activeOutput = activeArtifact?.payload;
  const scenarioPreClassMinutes = minutesOrDefault(form.pre_class_minutes, DEFAULT_TIMES.pre_class_minutes);
  const scenarioInClassMinutes = minutesOrDefault(form.in_class_minutes, DEFAULT_TIMES.in_class_minutes);
  const scenarioPostClassMinutes = minutesOrDefault(form.post_class_minutes, DEFAULT_TIMES.post_class_minutes);
  const scenarioTotalMinutes = scenarioPreClassMinutes + scenarioInClassMinutes + scenarioPostClassMinutes;
  const selectedTheoryMinutes = selectedModes.includes("theory_lecture_generator")
    ? minutesOrDefault(form.theory_minutes, DEFAULT_TIMES.theory_minutes)
    : 0;
  const selectedActivityMinutes = [
    selectedTheoryMinutes,
    selectedModes.includes("interactive_case_generator") ? minutesOrDefault(form.interactive_case_minutes, DEFAULT_TIMES.interactive_case_minutes) : 0,
    selectedModes.includes("discussion_generator") ? minutesOrDefault(form.discussion_minutes, DEFAULT_TIMES.discussion_minutes) : 0,
    selectedModes.includes("minigame_generator") ? minutesOrDefault(form.minigame_minutes, DEFAULT_TIMES.minigame_minutes) : 0,
    selectedModes.includes("mindmap_generator") ? minutesOrDefault(form.mindmap_minutes, DEFAULT_TIMES.mindmap_minutes) : 0,
  ].reduce((sum, minutes) => sum + minutes, 0);
  const activityMinutesOverLimit = selectedActivityMinutes > scenarioInClassMinutes;

  return <div className="min-h-screen bg-slate-50 pt-24"><Navbar /><main className="container mx-auto max-w-7xl px-4 py-8">
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><h1 className="flex items-center gap-3 text-3xl font-bold"><FaMagic className="text-red-600" /> Thiết kế bài giảng</h1><p className="mt-2 text-slate-600">Tạo một gói nội dung bài giảng tương tác cho sinh viên bằng Ami Creator.</p></div><div className="flex items-center gap-3">{saveMessage && <span className="text-sm font-medium text-emerald-700">{saveMessage}</span>}<a href="/mini/teacher/lessons" className="rounded-lg border px-4 py-3 font-medium">Bài giảng đã lưu</a><button type="button" onClick={saveLesson} disabled={saving || busy} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-50"><FaSave /> {saving ? "Đang lưu..." : packageId ? "Lưu phiên bản mới" : "Lưu bản nháp"}</button></div></header>
    {(workspaceError || errors.form) && <div className="mb-5 rounded-lg bg-red-100 p-4 text-red-800">{workspaceError || errors.form}</div>}
    <div className="grid min-w-0 gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
      <form onSubmit={generate} className="min-w-0 h-fit space-y-4 rounded-lg bg-white p-5 shadow-sm">
        <fieldset disabled={busy} className="min-w-0 space-y-4">
        <label className="block min-w-0 text-sm font-medium">Môn học<select value={workspaceId} disabled={workspaceLoading || busy} onChange={(event) => { const id = event.target.value; const selected = workspaces.find((item) => item.id === id); setWorkspaceId(id); setDocumentIds([]); if (selected) update("subject_name", selected.name); }} className="mt-1 block w-full min-w-0 max-w-full rounded-lg border p-3">{!workspaces.length && <option value="">Chưa có môn học</option>}{workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="block min-w-0 text-sm font-medium">Chủ đề<input required minLength={3} maxLength={500} value={form.topic} onChange={(e) => update("topic", e.target.value)} className="mt-1 block w-full min-w-0 max-w-full rounded-lg border p-3" /></label>
        <label className="block min-w-0 text-sm font-medium">Mục tiêu học tập<textarea required minLength={10} maxLength={2000} rows={4} value={form.learning_goal} onChange={(e) => update("learning_goal", e.target.value)} className="mt-1 block w-full min-w-0 max-w-full rounded-lg border p-3" /></label>
        <DocumentSelector workspaceId={workspaceId} value={documentIds} onChange={setDocumentIds} disabled={busy} />
        <button disabled={busy || !workspaceId || !selectedModes.length} className="w-full rounded-lg bg-red-600 p-3 font-semibold text-white disabled:opacity-50">{busy ? "Đang tạo..." : "Tạo gói bài giảng"}</button>
        </fieldset>
      </form>
      <section className="min-w-0 space-y-5">
        <LessonComponentsPlanner
          busy={busy}
          form={form}
          selectedModes={selectedModes}
          scenarioPreClassMinutes={scenarioPreClassMinutes}
          scenarioInClassMinutes={scenarioInClassMinutes}
          scenarioPostClassMinutes={scenarioPostClassMinutes}
          scenarioTotalMinutes={scenarioTotalMinutes}
          selectedActivityMinutes={selectedActivityMinutes}
          activityMinutesOverLimit={activityMinutesOverLimit}
          onToggle={toggleMode}
          onUpdate={update}
        />
        {!Object.keys(jobs).length && !Object.keys(artifacts).length && <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-16 text-center text-slate-500"><FaBookOpen className="mx-auto mb-3 text-3xl" />Chọn nội dung và tạo gói bài giảng.</div>}
        {Object.keys(artifacts).length > 0 && <IntegratedLessonPlan artifacts={artifacts} form={form} />}
        {(Object.keys(jobs).length > 0 || Object.keys(artifacts).length > 0) && <div className="rounded-lg bg-white shadow-sm"><div className="flex overflow-x-auto border-b p-2">{visibleModes.map((mode) => <button key={mode.key} type="button" onClick={() => setActiveTab(mode.key)} className={`flex min-w-max items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${activeTab === mode.key ? "bg-red-50 text-red-700" : "text-slate-600"}`}>{artifacts[mode.key] ? <FaCheck className="text-emerald-600" /> : errors[mode.key] ? <FaExclamationTriangle className="text-red-600" /> : null}{mode.label}</button>)}</div><div className="p-5">{errors[activeTab] && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-900"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">Nội dung sinh ra chưa đạt yêu cầu</p><p className="mt-1 text-sm">{errors[activeTab]}</p></div><button type="button" disabled={busy} onClick={() => retryModule(activeTab)} className="rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50">Tạo lại phần này</button></div>{validationIssues[activeTab]?.length > 0 && <ul className="mt-3 space-y-2 border-t border-red-200 pt-3 text-sm">{validationIssues[activeTab].map((issue, index) => <li key={`${issue.code}-${issue.path}-${index}`}><span className="font-medium">{issue.message}</span>{issue.path && <span className="ml-2 text-red-700/70">({issue.path})</span>}</li>)}</ul>}</div>}{!activeOutput && !errors[activeTab] && <AgentJobProgress job={jobs[activeTab]} variant="spinner" />}{activeOutput && <><div className="mb-5 flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-2xl font-bold">{activeOutput.title || MODES.find((item) => item.key === activeTab)?.label}</h2><p className="mt-1 text-slate-600">{activeOutput.learning_goal}</p></div><div className="flex flex-wrap items-center gap-2">{packageId ? <PublishActivityButton artifact={activeArtifact} subjectName={form.subject_name} lessonPackageId={packageId} onError={(message) => setErrors((current) => ({ ...current, [activeTab]: message }))} /> : <span className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">Lưu bài giảng trước khi giao</span>}<ArtifactActions artifact={activeArtifact} output={activeOutput} filenamePrefix={activeTab} /></div></div><ResultContent moduleKey={activeTab} output={activeOutput} sources={activeOutput.evidence || activeArtifact.evidence || []} /><div className="mt-6 border-t pt-5"><SourceReferences sources={activeOutput.evidence || activeArtifact.evidence || []} deduplicateByDocument /></div></>}</div></div>}
      </section>
    </div>
  </main><Footer /></div>;
}
