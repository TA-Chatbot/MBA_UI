import React, { useState } from 'react';
import { Check, ChevronDown, Clock3, History } from 'lucide-react';

export default function PracticeHistory({ history, courses, loading, error }) {
  const [expanded, setExpanded] = useState(null);
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(history.length / 10));
  const currentPage = Math.min(page, pages);
  const items = history.slice((currentPage - 1) * 10, currentPage * 10);
  const formatDate = (date) => { const parsed = new Date(date); return Number.isNaN(parsed.getTime()) ? 'Không rõ thời gian' : parsed.toLocaleString('vi-VN'); };
  return <section className="mt-10" id="practice-history" aria-labelledby="practice-history-title">
    <div className="flex items-center gap-2 text-red-600"><History size={21} /><span className="text-sm font-bold uppercase tracking-wide">Tiến độ học tập</span></div>
    <h2 id="practice-history-title" className="mt-2 text-2xl font-bold">Lịch sử làm bài</h2>
    <p className="mt-1 text-slate-600">Xem lại kết quả và câu hỏi trong tối đa 100 bài gần nhất.</p>
    <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {loading ? <p className="p-6 text-slate-600">Đang tải lịch sử...</p> : error ? <p role="alert" className="p-6 text-red-700">{error}</p> : !items.length ? <p className="p-6 text-slate-600">Chưa có bài luyện tập nào. Kết quả sẽ được lưu sau khi bạn nộp bài.</p> : items.map((attempt, index) => {
        const key = `${currentPage}-${index}`;
        return <article key={key} className="border-b border-slate-100 last:border-0">
          <button type="button" aria-expanded={expanded === key} onClick={() => setExpanded(expanded === key ? null : key)} className="flex w-full flex-wrap items-center justify-between gap-3 p-5 text-left hover:bg-slate-50">
            <span><span className="block font-semibold">{courses.find((item) => item.quizTopic === attempt.topic)?.name || attempt.topic || 'Bài luyện tập trước đây'}</span><span className="mt-1 flex items-center gap-1 text-sm text-slate-500"><Clock3 size={14} /> {formatDate(attempt.timestamp)}</span></span>
            <span className="flex items-center gap-3"><span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-700">{attempt.correct_answers}/{attempt.total_questions} câu đúng</span><ChevronDown size={18} className={expanded === key ? 'rotate-180' : ''} /></span>
          </button>
          {expanded === key && <div className="space-y-3 bg-slate-50 px-5 pb-5">{(attempt.questions || []).map((question, i) => <div key={i} className="rounded-xl bg-white p-4 text-sm"><p className="font-semibold">{i + 1}. {question.question}</p><p className={`mt-2 ${question.is_correct ? 'text-emerald-700' : 'text-red-700'}`}>{question.is_correct && <Check size={15} className="mr-1 inline" />}Bạn chọn: {question.user_answer || 'Chưa trả lời'}</p>{!question.is_correct && <p className="mt-1 text-emerald-700">Đáp án đúng: {question.correct_answer}</p>}</div>)}</div>}
        </article>;
      })}
    </div>
    {pages > 1 && <nav aria-label="Phân trang lịch sử" className="mt-4 flex items-center justify-center gap-4"><button type="button" disabled={currentPage === 1} onClick={() => { setPage(currentPage - 1); setExpanded(null); }} className="rounded-lg border border-slate-300 px-4 py-2 disabled:opacity-40">Trang trước</button><span className="text-sm text-slate-600">{currentPage} / {pages}</span><button type="button" disabled={currentPage === pages} onClick={() => { setPage(currentPage + 1); setExpanded(null); }} className="rounded-lg border border-slate-300 px-4 py-2 disabled:opacity-40">Trang sau</button></nav>}
  </section>;
}
