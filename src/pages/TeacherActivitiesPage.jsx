import { useEffect, useMemo, useState } from "react";
import {
  FaArrowLeft,
  FaBookOpen,
  FaCheckCircle,
  FaClipboardList,
  FaEye,
  FaFilter,
  FaHourglassHalf,
  FaRedo,
  FaSearch,
  FaSortAmountDown,
} from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import { listActivitySubmissions, listTeacherActivities } from "../services/learningActivitiesApi";

const TYPE_LABELS = {
  discussion_generator: "Thảo luận",
  interactive_case_generator: "Tình huống",
  mindmap_generator: "Mindmap",
  minigame_generator: "Minigame",
};

const SORT_OPTIONS = [
  { value: "created_desc", label: "Mới giao" },
  { value: "created_asc", label: "Cũ trước" },
  { value: "submissions_desc", label: "Nhiều lượt nộp" },
  { value: "title_asc", label: "Tên A-Z" },
];

function formatDate(value) {
  if (!value) return "Chưa rõ";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Chưa rõ";
  return date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function formatDateTime(value) {
  if (!value) return "Chưa rõ";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Chưa rõ";
  return date.toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
}

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function isClosed(activity) {
  return Boolean(activity.close_at && new Date(activity.close_at).getTime() < Date.now());
}

function ActivityTable({ activities, onView }) {
  if (!activities.length) return null;

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[850px] text-left text-sm">
        <thead className="bg-slate-100 text-slate-600">
          <tr>
            <th className="p-4 font-semibold">Hoạt động</th>
            <th className="p-4 font-semibold">Môn học</th>
            <th className="p-4 font-semibold">Trạng thái</th>
            <th className="p-4 font-semibold">Lượt nộp</th>
            <th className="p-4 font-semibold">Hạn giao</th>
            <th className="p-4 text-right font-semibold">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {activities.map((activity) => {
            const closed = isClosed(activity);
            return (
              <tr key={activity.id} className="border-t border-slate-200 transition hover:bg-slate-50">
                <td className="max-w-[300px] p-4">
                  <div className="font-semibold text-slate-900">{activity.title || "Hoạt động chưa có tên"}</div>
                  <div className="mt-1 text-xs text-slate-500">{TYPE_LABELS[activity.activity_type] || activity.activity_type || "Hoạt động"} · Giao {formatDate(activity.created_at)}</div>
                </td>
                <td className="p-4 text-slate-700">{activity.subject_name || "Chưa cập nhật"}</td>
                <td className="p-4">
                  <span className={`inline-flex items-center gap-2 text-xs font-semibold ${closed ? "text-slate-500" : "text-emerald-700"}`}>
                    <span className={`size-2 rounded-full ${closed ? "bg-slate-400" : "bg-emerald-500"}`} />
                    {closed ? "Đã đóng" : "Đang mở"}
                  </span>
                </td>
                <td className="p-4 font-semibold text-slate-900">{Number(activity.submission_count || 0)}</td>
                <td className="whitespace-nowrap p-4 text-slate-600">{activity.close_at ? formatDate(activity.close_at) : "Không giới hạn"}</td>
                <td className="p-4 text-right">
                  <button type="button" onClick={() => onView(activity)} className="inline-flex items-center gap-2 font-semibold text-red-600 hover:text-red-700">
                    <FaEye /> Xem kết quả
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SubmissionTable({ submissions }) {
  if (!submissions.length) {
    return <div className="p-12 text-center text-slate-500">Chưa có sinh viên nộp hoạt động này.</div>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-slate-100 text-slate-600">
          <tr>
            <th className="p-4 font-semibold">Sinh viên</th>
            <th className="p-4 font-semibold">Câu trả lời</th>
            <th className="p-4 font-semibold">Thời gian nộp</th>
            <th className="p-4 font-semibold">Điểm</th>
          </tr>
        </thead>
        <tbody>
          {submissions.map((item) => (
            <tr key={item.id} className="border-t border-slate-200 align-top">
              <td className="p-4 font-semibold text-slate-900">{item.student_id || "Chưa rõ"}</td>
              <td className="max-w-lg p-4 text-slate-700">
                {item.answers?.length ? (
                  <ol className="space-y-2">
                    {item.answers.map((answer, index) => (
                      <li key={`${answer.index}-${index}`}>
                        <span className="font-semibold text-slate-900">{Number(answer.index) + 1}.</span>{" "}
                        {String(answer.value ?? "")}
                      </li>
                    ))}
                  </ol>
                ) : <span className="text-slate-400">Không có câu trả lời</span>}
              </td>
              <td className="whitespace-nowrap p-4 text-slate-600">{formatDateTime(item.submitted_at)}</td>
              <td className="p-4">
                {item.score == null ? (
                  <span className="inline-flex items-center gap-1.5 rounded bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700"><FaHourglassHalf /> Chờ xem</span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded bg-emerald-50 px-2.5 py-1 text-sm font-bold text-emerald-700"><FaCheckCircle /> {item.score}/{item.max_score}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TeacherActivitiesPage() {
  const [activities, setActivities] = useState([]);
  const [selected, setSelected] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState("created_desc");

  async function load() {
    setLoading(true);
    try {
      setActivities(await listTeacherActivities());
      setError("");
    } catch (err) {
      console.error("Failed to load teacher activities", err);
      setError("Không thể tải danh sách hoạt động lúc này.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function view(activity) {
    setError("");
    setLoadingSubmissions(true);
    try {
      setSubmissions(await listActivitySubmissions(activity.id));
      setSelected(activity);
    } catch (err) {
      console.error("Failed to load activity submissions", err);
      setError("Không thể tải lượt nộp của hoạt động này.");
    } finally {
      setLoadingSubmissions(false);
    }
  }

  const typeOptions = useMemo(() => [...new Set(activities.map((item) => item.activity_type).filter(Boolean))], [activities]);
  const filteredActivities = useMemo(() => {
    const search = normalizeText(query);
    const result = activities.filter((item) => {
      const matchesType = typeFilter === "all" || item.activity_type === typeFilter;
      const haystack = normalizeText([item.title, item.subject_name, TYPE_LABELS[item.activity_type]].join(" "));
      return matchesType && (!search || haystack.includes(search));
    });
    return [...result].sort((a, b) => {
      if (sortBy === "created_asc") return new Date(a.created_at || 0) - new Date(b.created_at || 0);
      if (sortBy === "submissions_desc") return Number(b.submission_count || 0) - Number(a.submission_count || 0);
      if (sortBy === "title_asc") return String(a.title || "").localeCompare(String(b.title || ""), "vi");
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });
  }, [activities, query, sortBy, typeFilter]);

  const overviewStats = useMemo(() => ({
    total: activities.length,
    submissions: activities.reduce((sum, item) => sum + Number(item.submission_count || 0), 0),
    open: activities.filter((item) => !isClosed(item)).length,
  }), [activities]);

  const submissionStats = useMemo(() => ({
    total: submissions.length,
    graded: submissions.filter((item) => item.score != null).length,
    pending: submissions.filter((item) => item.score == null).length,
  }), [submissions]);

  return (
    <div className="min-h-screen bg-slate-50 pt-24">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 py-8">
        {!selected ? (
          <>
            <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-950"><FaClipboardList className="text-red-600" /> Hoạt động đã giao</h1>
                <p className="mt-2 text-slate-600">Theo dõi các hoạt động đã giao và lượt nộp của sinh viên.</p>
              </div>
              <a href="/mini/teacher/lesson-designer" className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:border-red-200 hover:text-red-700"><FaBookOpen /> Thiết kế bài giảng</a>
            </header>

            {error && <div className="mb-5 rounded-lg bg-red-100 p-4 text-red-800">{error}</div>}

            <section className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
              <span className="font-semibold text-slate-900">Tổng quan</span>
              <span className="text-slate-600"><strong className="text-slate-900">{overviewStats.total}</strong> hoạt động</span>
              <span className="text-slate-600"><strong className="text-slate-900">{overviewStats.submissions}</strong> lượt nộp</span>
              <span className="inline-flex items-center gap-2 text-slate-600"><span className="size-2 rounded-full bg-emerald-500" /><strong className="text-slate-900">{overviewStats.open}</strong> đang mở</span>
            </section>

            <section className="mb-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_240px_220px_auto]">
                <label className="relative block"><span className="sr-only">Tìm hoạt động</span><FaSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} className="h-11 w-full rounded-lg border border-slate-300 pl-10 pr-3 text-sm outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100" placeholder="Tìm theo tên hoạt động hoặc môn học..." /></label>
                <label className="relative block"><span className="sr-only">Lọc loại hoạt động</span><FaFilter className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="h-11 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-sm font-medium text-slate-700 outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100"><option value="all">Tất cả loại</option>{typeOptions.map((type) => <option key={type} value={type}>{TYPE_LABELS[type] || type}</option>)}</select></label>
                <label className="relative block"><span className="sr-only">Sắp xếp hoạt động</span><FaSortAmountDown className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><select value={sortBy} onChange={(event) => setSortBy(event.target.value)} className="h-11 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-sm font-medium text-slate-700 outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100">{SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                <button type="button" onClick={load} disabled={loading} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:border-red-200 hover:text-red-700 disabled:opacity-50"><FaRedo className={loading ? "animate-spin" : ""} /> Làm mới</button>
              </div>
            </section>

            {loading ? (
              <div className="flex min-h-[320px] items-center justify-center rounded-lg border border-slate-200 bg-white"><div className="h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-red-600" /></div>
            ) : filteredActivities.length ? (
              <ActivityTable activities={filteredActivities} onView={view} />
            ) : (
              <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-12 text-center"><div className="mx-auto flex size-14 items-center justify-center rounded-lg bg-red-50 text-red-600"><FaClipboardList className="text-2xl" /></div><h2 className="mt-4 text-lg font-bold text-slate-900">{activities.length ? "Không tìm thấy hoạt động phù hợp" : "Chưa giao hoạt động nào"}</h2><p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-600">{activities.length ? "Thử đổi từ khóa hoặc bộ lọc để xem các hoạt động khác." : "Các hoạt động được giao cho sinh viên sẽ xuất hiện ở đây."}</p></div>
            )}
          </>
        ) : (
          <>
            <button type="button" onClick={() => setSelected(null)} className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-red-600"><FaArrowLeft /> Hoạt động đã giao</button>
            <header className="mb-5 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-semibold text-red-600">{TYPE_LABELS[selected.activity_type] || selected.activity_type || "Hoạt động"}</p><h1 className="mt-2 text-3xl font-bold text-slate-950">{selected.title}</h1><p className="mt-2 text-slate-600">{selected.subject_name || "Môn học chưa cập nhật"}</p></div><span className={`inline-flex items-center gap-2 text-sm font-semibold ${isClosed(selected) ? "text-slate-500" : "text-emerald-700"}`}><span className={`size-2 rounded-full ${isClosed(selected) ? "bg-slate-400" : "bg-emerald-500"}`} />{isClosed(selected) ? "Đã đóng" : "Đang mở"}</span></div>
              <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t border-slate-100 pt-4 text-sm"><span className="text-slate-600">Tổng lượt nộp <strong className="ml-1 text-slate-900">{submissionStats.total}</strong></span><span className="text-slate-600">Đã có điểm <strong className="ml-1 text-emerald-700">{submissionStats.graded}</strong></span><span className="text-slate-600">Chờ xem <strong className="ml-1 text-amber-700">{submissionStats.pending}</strong></span></div>
            </header>
            {error && <div className="mb-5 rounded-lg bg-red-100 p-4 text-red-800">{error}</div>}
            {loadingSubmissions ? <div className="flex min-h-[240px] items-center justify-center rounded-lg border border-slate-200 bg-white"><div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-red-600" /></div> : <div className="overflow-hidden rounded-lg border border-slate-200 bg-white"><SubmissionTable submissions={submissions} /></div>}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
