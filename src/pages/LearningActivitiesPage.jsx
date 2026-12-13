import { useEffect, useMemo, useState } from "react";
import {
  FaArrowLeft,
  FaBell,
  FaBookOpen,
  FaCheckCircle,
  FaChalkboardTeacher,
  FaClock,
  FaExclamationCircle,
  FaExternalLinkAlt,
  FaInbox,
  FaLayerGroup,
  FaPlayCircle,
} from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import MindmapTreeView from "../components/MindmapTreeView";
import {
  getLearningActivity,
  listStudentActivities,
  submitLearningActivity,
} from "../services/learningActivitiesApi";

const TYPE_LABELS = {
  discussion_generator: "Thảo luận",
  interactive_case_generator: "Tình huống",
  mindmap_generator: "Bản đồ tư duy",
  minigame_generator: "Minigame",
};

const STATUS_META = {
  all: { label: "Tất cả", icon: FaLayerGroup, tone: "slate" },
  new: { label: "Mới giao", icon: FaExclamationCircle, tone: "red" },
  in_progress: { label: "Đang làm", icon: FaPlayCircle, tone: "amber" },
  completed: { label: "Đã hoàn thành", icon: FaCheckCircle, tone: "emerald" },
  expired: { label: "Đã đóng", icon: FaClock, tone: "slate" },
};

const STATUS_ORDER = ["new", "in_progress", "completed", "expired"];

const TONE_CLASS = {
  red: "border-red-200 bg-red-50 text-red-700",
  amber: "border-amber-200 bg-amber-50 text-amber-700",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
  slate: "border-slate-200 bg-slate-50 text-slate-700",
};

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("vi-VN");
}

function getStatus(activity) {
  return activity.student_status || (activity.submitted ? "completed" : "new");
}

function ActivityStatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.new;
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE_CLASS[meta.tone]}`}>
    <meta.icon />
    {meta.label}
  </span>;
}

function ActivityCard({ activity, onOpen }) {
  const status = getStatus(activity);
  const isActionable = status !== "completed" && status !== "expired";
  return (
    <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm transition hover:border-red-200 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
              {TYPE_LABELS[activity.activity_type] || activity.activity_type}
            </span>
            <ActivityStatusBadge status={status} />
          </div>
          <h3 className="mt-3 text-lg font-bold text-slate-900">{activity.title}</h3>
          <p className="mt-1 line-clamp-2 text-sm text-slate-600">
            {activity.instructions || "Hoạt động học tập được giao cho môn học."}
          </p>
        </div>
        {activity.score != null && <strong className="shrink-0 rounded-lg bg-emerald-50 px-3 py-1.5 text-sm text-emerald-700">{activity.score}/{activity.max_score}</strong>}
      </div>

      <div className="mt-4 grid gap-2 text-sm text-slate-600">
        <span className="flex items-center gap-2">
          <FaChalkboardTeacher className="text-slate-400" />
          {activity.subject_name}
        </span>
        <span className="flex items-center gap-2">
          <FaClock className="text-slate-400" />
          {activity.close_at ? `Hạn ${formatDate(activity.close_at)}` : "Không giới hạn thời gian"}
        </span>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <span />
        {status === "expired" ? (
          <span className="text-sm font-semibold text-slate-400">Đã đóng</span>
        ) : (
          <button type="button" onClick={() => onOpen(activity)} className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${isActionable ? "bg-red-600 text-white hover:bg-red-700" : "border border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
            {status === "completed" ? "Xem lại" : "Mở hoạt động"}
          </button>
        )}
      </div>
    </article>
  );
}

function ActivityForm({ activity, onSubmitted }) {
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const content = activity.content || {};

  const update = (index, value) => setAnswers((current) => ({ ...current, [index]: value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await submitLearningActivity(
        activity.id,
        Object.entries(answers).map(([index, value]) => ({ index: Number(index), value })),
      );
      onSubmitted(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (activity.activity_type === "mindmap_generator") {
    return (
      <form onSubmit={submit} className="space-y-3">
        <MindmapTreeView output={content} title="Bản đồ tư duy" />
        <button disabled={busy} className="rounded-lg bg-red-600 px-5 py-3 font-semibold text-white">Đánh dấu đã học</button>
      </form>
    );
  }

  let items = [];
  if (activity.activity_type === "discussion_generator") items = content.questions || [];
  if (activity.activity_type === "interactive_case_generator") items = content.decisions || [];
  if (activity.activity_type === "minigame_generator") items = content.challenges || [];

  return (
    <form onSubmit={submit} className="space-y-5">
      {items.map((item, index) => (
        <section key={item.id || index} className="border-b border-slate-200 pb-5">
          <h3 className="font-semibold text-slate-900">{index + 1}. {item.question || item.prompt}</h3>
          {item.situation && <p className="mt-2 text-sm text-slate-600">{item.situation}</p>}
          {item.options?.length ? (
            <div className="mt-3 grid gap-2">
              {item.options.map((option, optionIndex) => {
                const label = typeof option === "string" ? option : option.label;
                const value = activity.activity_type === "interactive_case_generator" ? optionIndex : label;
                return <label key={optionIndex} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50"><input required type="radio" name={`answer-${index}`} checked={String(answers[index]) === String(value)} onChange={() => update(index, value)} className="mt-1" /><span>{label}</span></label>;
              })}
            </div>
          ) : (
            <textarea required rows={4} value={answers[index] || ""} onChange={(event) => update(index, event.target.value)} className="mt-3 w-full rounded-lg border border-slate-300 p-3" placeholder="Nhập câu trả lời của bạn..." />
          )}
        </section>
      ))}
      {error && <div className="rounded-lg bg-red-100 p-3 text-red-800">{error}</div>}
      <button disabled={busy} className="rounded-lg bg-red-600 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Đang nộp..." : "Nộp hoạt động"}</button>
    </form>
  );
}

export default function LearningActivitiesPage() {
  const [activities, setActivities] = useState([]);
  const [selected, setSelected] = useState(null);
  const [submission, setSubmission] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeStatus, setActiveStatus] = useState("all");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const activityId = params.get("activity_id") || "";
    listStudentActivities()
      .then(async (items) => {
        setActivities(items);
        if (activityId) setSelected(await getLearningActivity(activityId));
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  async function openActivity(activity) {
    setError(""); setSubmission(null);
    try {
      setSelected(await getLearningActivity(activity.id));
      setActivities((current) => current.map((item) => (
        item.id === activity.id && getStatus(item) === "new" ? { ...item, student_status: "in_progress" } : item
      )));
    } catch (err) { setError(err.message); }
  }

  const counts = useMemo(() => {
    const result = { all: activities.length, new: 0, in_progress: 0, completed: 0, expired: 0 };
    activities.forEach((item) => { result[getStatus(item)] = (result[getStatus(item)] || 0) + 1; });
    return result;
  }, [activities]);
  const visibleActivities = useMemo(() => (
    activeStatus === "all" ? activities : activities.filter((item) => getStatus(item) === activeStatus)
  ), [activeStatus, activities]);
  const groupedActivities = useMemo(() => {
    const groups = new Map();
    visibleActivities.forEach((activity) => {
      const key = `course-${activity.workspace_id || activity.subject_name || "activity"}`;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          title: activity.subject_name || "Hoạt động được giao",
          subtitle: activity.workspace_id || "Môn học",
          items: [],
        });
      }
      groups.get(key).items.push(activity);
    });
    return Array.from(groups.values());
  }, [visibleActivities]);

  return (
    <div className="min-h-screen bg-slate-50 pt-24"><Navbar /><main className="container mx-auto max-w-5xl px-4 py-8">
      {!selected ? <>
        <header className="mb-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-red-50 px-3 py-1 text-sm font-semibold text-red-700"><FaBell /> Trung tâm hoạt động</span>
              <h1 className="mt-3 flex items-center gap-3 text-3xl font-bold text-slate-900"><FaInbox className="text-red-600" /> Việc cần làm</h1>
              <p className="mt-2 max-w-2xl text-slate-600">Tổng hợp hoạt động giảng viên giao cho các môn học của bạn.</p>
            </div>
          </div>
        </header>
        {error && <div className="mb-4 rounded-lg bg-red-100 p-4 text-red-800">{error}</div>}
        {loading && <div className="p-10 text-center text-slate-500">Đang tải hoạt động...</div>}
        {!loading && !activities.length && <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-12 text-center text-slate-500">Hiện chưa có hoạt động nào được giao.</div>}
        {!loading && Boolean(activities.length) && <>
          <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STATUS_ORDER.map((status) => {
              const meta = STATUS_META[status];
              return <button key={status} type="button" onClick={() => setActiveStatus(status)} className={`rounded-lg border bg-white p-4 text-left shadow-sm transition hover:border-red-200 ${activeStatus === status ? "border-red-300 ring-2 ring-red-100" : "border-slate-200"}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-600">{meta.label}</span>
                  <meta.icon className={meta.tone === "red" ? "text-red-500" : meta.tone === "amber" ? "text-amber-500" : meta.tone === "emerald" ? "text-emerald-500" : "text-slate-400"} />
                </div>
                <div className="mt-2 text-3xl font-bold text-slate-900">{counts[status] || 0}</div>
              </button>;
            })}
          </section>

          <nav className="mb-6 flex gap-2 overflow-x-auto rounded-lg border border-slate-200 bg-white p-2" aria-label="Lọc hoạt động">
            {["all", ...STATUS_ORDER].map((status) => {
              const meta = STATUS_META[status];
              return <button key={status} type="button" onClick={() => setActiveStatus(status)} className={`inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold ${activeStatus === status ? "bg-red-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                <meta.icon />
                {meta.label}
                <span className={`rounded px-1.5 py-0.5 text-xs ${activeStatus === status ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>{counts[status] || 0}</span>
              </button>;
            })}
          </nav>

          {!groupedActivities.length && <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-12 text-center text-slate-500">Không có hoạt động trong mục này.</div>}
          <div className="space-y-6">
            {groupedActivities.map((group) => (
              <section key={group.key} className="rounded-lg border border-slate-200 bg-white/60 p-4">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{group.title}</h2>
                    <p className="text-sm text-slate-500">{group.subtitle} - {group.items.length} hoạt động</p>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  {group.items.map((activity) => <ActivityCard key={activity.id} activity={activity} onOpen={openActivity} />)}
                </div>
              </section>
            ))}
          </div>
        </>}
      </> : <>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <button onClick={() => setSelected(null)} className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-red-600"><FaArrowLeft /> Việc cần làm</button>
        </div>
        <header className="mb-6 rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-red-50 px-2.5 py-1 text-sm font-semibold text-red-700">{TYPE_LABELS[selected.activity_type]}</span>
          </div>
          <h1 className="mt-3 text-3xl font-bold text-slate-900">{selected.title}</h1>
          <p className="mt-2 text-slate-600">{selected.instructions || selected.content?.learning_goal}</p>
        </header>
        {selected.submitted || submission ? <div className="rounded-lg bg-emerald-50 p-6 text-emerald-900"><div className="flex items-center gap-2 text-lg font-semibold"><FaCheckCircle /> Đã hoàn thành</div>{submission?.score != null && <p className="mt-2">Điểm: <strong>{submission.score}/{submission.max_score}</strong></p>}</div> : <div className="rounded-lg bg-white p-6 shadow-sm"><ActivityForm activity={selected} onSubmitted={setSubmission} /></div>}
      </>}
    </main><Footer /></div>
  );
}
