import { useEffect, useMemo, useState } from "react";
import {
  FaBookOpen,
  FaCalendarAlt,
  FaEdit,
  FaFilter,
  FaPlus,
  FaRedo,
  FaSearch,
  FaSortAmountDown,
  FaTrash,
} from "react-icons/fa";
import { toast } from "react-toastify";
import Navbar from "./Navbar";
import Footer from "./Footer";
import { API_ENDPOINTS } from "../config/api";
import { deleteLessonPackage, listLessonPackages } from "../services/lessonPackagesApi";

const MODE_LABELS = {
  teaching_scenario: "Kịch bản",
  theory_lecture_generator: "Lý thuyết",
  interactive_case_generator: "Tình huống",
  mindmap_generator: "Mindmap",
  discussion_generator: "Thảo luận",
  minigame_generator: "Minigame",
};

const SORT_OPTIONS = [
  { value: "updated_desc", label: "Mới cập nhật" },
  { value: "updated_asc", label: "Cũ trước" },
  { value: "topic_asc", label: "Tên A-Z" },
  { value: "version_desc", label: "Phiên bản cao" },
];

function authHeaders() {
  return {
    accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Bearer ${localStorage.getItem("access_token") || ""}`,
  };
}

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function formatDate(value) {
  if (!value) return "Chưa rõ";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Chưa rõ";
  return date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function getModeLabels(item) {
  return (item.selected_modes || [])
    .map((mode) => MODE_LABELS[mode] || mode)
    .filter(Boolean);
}

function LessonTable({ items, chatbotByWorkspace, deletingId, onDelete }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead className="bg-slate-100 text-slate-600">
          <tr>
            <th className="p-4 font-semibold">Bài giảng</th>
            <th className="p-4 font-semibold">Môn học</th>
            <th className="p-4 font-semibold">Nội dung</th>
            <th className="p-4 font-semibold">Phiên bản</th>
            <th className="p-4 font-semibold">Cập nhật</th>
            <th className="p-4 text-right font-semibold">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const modeLabels = getModeLabels(item);
            const subject = chatbotByWorkspace.get(String(item.workspace_id))?.name || item.subject_name || "Chưa cập nhật";
            return (
              <tr key={item.id} className="border-t border-slate-200 transition hover:bg-slate-50">
                <td className="max-w-[340px] p-4">
                  <div className="font-semibold text-slate-900">{item.topic || "Bài giảng chưa có chủ đề"}</div>
                  <div className="mt-1 line-clamp-1 text-xs text-slate-500">{item.learning_goal || "Chưa có mục tiêu học tập."}</div>
                </td>
                <td className="p-4 text-slate-700">{subject}</td>
                <td className="max-w-[220px] p-4 text-slate-600">
                  {modeLabels.length ? <span className="line-clamp-2">{modeLabels.join(" · ")}</span> : <span className="text-slate-400">Chưa chọn</span>}
                </td>
                <td className="whitespace-nowrap p-4 text-slate-700">v{item.version || 1}</td>
                <td className="whitespace-nowrap p-4 text-slate-600"><span className="inline-flex items-center gap-1.5"><FaCalendarAlt className="text-slate-400" />{formatDate(item.updated_at)}</span></td>
                <td className="p-4 text-right">
                  <div className="inline-flex items-center gap-3">
                    <a href={`/mini/teacher/lesson-designer?lesson=${item.id}`} className="inline-flex items-center gap-2 font-semibold text-red-600 hover:text-red-700"><FaEdit /> Mở lại</a>
                    <button type="button" title="Xóa bài giảng" aria-label={`Xóa bài giảng ${item.topic || "chưa có chủ đề"}`} disabled={deletingId === item.id} onClick={() => onDelete(item)} className="text-slate-400 hover:text-red-600 disabled:opacity-50"><FaTrash /></button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function LessonPackagesPage() {
  const [items, setItems] = useState([]);
  const [chatbots, setChatbots] = useState([]);
  const [deletingId, setDeletingId] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [workspaceFilter, setWorkspaceFilter] = useState("all");
  const [sortBy, setSortBy] = useState("updated_desc");

  async function load() {
    setLoading(true);
    try {
      const [lessons, chatbotsResponse] = await Promise.all([
        listLessonPackages(),
        fetch(API_ENDPOINTS.CHATBOTS, { headers: authHeaders() }),
      ]);
      setItems(Array.isArray(lessons) ? lessons : []);
      if (chatbotsResponse.ok) {
        const payload = await chatbotsResponse.json();
        setChatbots(payload.chatbots || []);
      }
      setLoadError("");
    } catch (err) {
      console.error("Failed to load saved lessons", err);
      setLoadError("Không thể tải danh sách bài giảng lúc này.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const chatbotByWorkspace = useMemo(() => {
    const map = new Map();
    chatbots.forEach((chatbot) => {
      if (chatbot.source !== undefined && chatbot.source !== null) map.set(String(chatbot.source), chatbot);
      if (chatbot.quizTopic !== undefined && chatbot.quizTopic !== null) map.set(String(chatbot.quizTopic), chatbot);
    });
    return map;
  }, [chatbots]);

  const subjectOptions = useMemo(() => {
    const map = new Map();
    items.forEach((item) => {
      const key = String(item.workspace_id || item.subject_name || "");
      if (!key) return;
      const chatbot = chatbotByWorkspace.get(key);
      map.set(key, {
        value: key,
        label: chatbot?.name || item.subject_name || key,
        count: (map.get(key)?.count || 0) + 1,
      });
    });
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, "vi"));
  }, [chatbotByWorkspace, items]);

  const filteredItems = useMemo(() => {
    const search = normalizeText(query);
    const result = items.filter((item) => {
      const chatbot = chatbotByWorkspace.get(String(item.workspace_id));
      const haystack = normalizeText([
        item.topic,
        item.learning_goal,
        item.subject_name,
        item.workspace_id,
        chatbot?.name,
        chatbot?.quizTopic,
      ].join(" "));
      const matchesQuery = !search || haystack.includes(search);
      const matchesWorkspace = workspaceFilter === "all" || String(item.workspace_id || item.subject_name) === workspaceFilter;
      return matchesQuery && matchesWorkspace;
    });

    return [...result].sort((a, b) => {
      if (sortBy === "updated_asc") return new Date(a.updated_at || 0) - new Date(b.updated_at || 0);
      if (sortBy === "topic_asc") return String(a.topic || "").localeCompare(String(b.topic || ""), "vi");
      if (sortBy === "version_desc") return Number(b.version || 0) - Number(a.version || 0);
      return new Date(b.updated_at || 0) - new Date(a.updated_at || 0);
    });
  }, [chatbotByWorkspace, items, query, sortBy, workspaceFilter]);

  async function remove(item) {
    if (!window.confirm(`Xóa bài giảng "${item.topic}"? Các hoạt động đã giao và bài nộp của sinh viên vẫn được giữ lại.`)) return;
    setDeletingId(item.id);
    try {
      await deleteLessonPackage(item.id);
      setItems((current) => current.filter((lesson) => lesson.id !== item.id));
      toast.success(`Đã xóa bài giảng "${item.topic}".`);
    } catch (err) {
      toast.error("Không thể xóa bài giảng lúc này.");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 pt-24">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 py-8">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-950">
              <FaBookOpen className="text-red-600" /> Bài giảng đã lưu
            </h1>
            <p className="mt-2 text-slate-600">Mở lại bản nháp và quản lý bài giảng theo môn học.</p>
          </div>
          <a
            href="/mini/teacher/lesson-designer"
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white transition hover:bg-red-700"
          >
            <FaPlus /> Tạo bài giảng
          </a>
        </header>

        <section className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
          <span className="font-semibold text-slate-900">Tổng quan</span>
          <span className="text-slate-600"><strong className="text-slate-900">{items.length}</strong> bài giảng</span>
          <span className="text-slate-600"><strong className="text-slate-900">{subjectOptions.length}</strong> môn học</span>
          <span className="text-slate-600"><strong className="text-slate-900">{filteredItems.length}</strong> đang hiển thị</span>
        </section>

        <section className="mb-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_260px_220px_auto]">
            <label className="relative block">
              <span className="sr-only">Tìm bài giảng</span>
              <FaSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-11 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-sm outline-none transition focus:border-red-400 focus:ring-2 focus:ring-red-100"
                placeholder="Tìm bài giảng..."
              />
            </label>
            <label className="relative block">
              <span className="sr-only">Lọc theo môn học</span>
              <FaFilter className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <select
                value={workspaceFilter}
                onChange={(event) => setWorkspaceFilter(event.target.value)}
                className="h-11 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-sm font-medium text-slate-700 outline-none transition focus:border-red-400 focus:ring-2 focus:ring-red-100"
              >
                <option value="all">Tất cả môn học</option>
                {subjectOptions.map((subject) => <option key={subject.value} value={subject.value}>{subject.label} ({subject.count})</option>)}
              </select>
            </label>
            <label className="relative block">
              <span className="sr-only">Sắp xếp bài giảng</span>
              <FaSortAmountDown className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value)}
                className="h-11 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-10 pr-3 text-sm font-medium text-slate-700 outline-none transition focus:border-red-400 focus:ring-2 focus:ring-red-100"
              >
                {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:border-red-200 hover:text-red-700 disabled:opacity-50"
            >
              <FaRedo className={loading ? "animate-spin" : ""} /> Làm mới
            </button>
          </div>
        </section>

        {loadError && <div className="mb-5 rounded-lg bg-red-100 p-4 text-red-800">{loadError}</div>}

        {loading ? (
          <div className="flex min-h-[320px] items-center justify-center rounded-lg border border-slate-200 bg-white">
            <div className="h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-red-600" />
          </div>
        ) : filteredItems.length ? (
          <LessonTable items={filteredItems} chatbotByWorkspace={chatbotByWorkspace} deletingId={deletingId} onDelete={remove} />
        ) : (
          <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-12 text-center">
            <div className="mx-auto flex size-14 items-center justify-center rounded-lg bg-red-50 text-red-600">
              <FaBookOpen className="text-2xl" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">{items.length ? "Không tìm thấy bài giảng phù hợp" : "Chưa có bài giảng đã lưu"}</h2>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-600">
              {items.length ? "Thử đổi từ khóa tìm kiếm hoặc chọn lại môn học để xem các bản nháp khác." : "Tạo bài giảng đầu tiên để bắt đầu quản lý nội dung theo môn học."}
            </p>
            <a href="/mini/teacher/lesson-designer" className="mt-5 inline-flex h-11 items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white transition hover:bg-red-700">
              <FaPlus /> Tạo bài giảng
            </a>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
