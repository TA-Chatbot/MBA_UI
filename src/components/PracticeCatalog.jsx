import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronRight, FileText, History, Layers3, Search, Sparkles, Target } from 'lucide-react';
import { API_ENDPOINTS } from '../config/api';

const nameOf = (course) => course.name || course.source || course.quizTopic || 'Tổng hợp';
const courseTopic = (course) => course.quizTopic || '';

export default function PracticeCatalog({ courses, history, historyLoading, historyError, onSelect }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [stats, setStats] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    const topics = [...new Set(courses.map(courseTopic).filter((topic) => topic && topic !== 'tonghop'))];
    let next = 0;
    async function worker() {
      while (next < topics.length && !controller.signal.aborted) {
        const topic = topics[next++];
        try {
          const response = await fetch(API_ENDPOINTS.QUIZ_CHAPTERS(topic), { signal: controller.signal });
          if (response.status === 404) { setStats((old) => ({ ...old, [topic]: { total: 0, chapters: 0 } })); continue; }
          if (!response.ok) throw new Error();
          const data = await response.json();
          setStats((old) => ({ ...old, [topic]: { total: data.total_questions, chapters: (data.chapters || []).length } }));
        } catch (error) {
          if (error.name !== 'AbortError') setStats((old) => ({ ...old, [topic]: { error: true } }));
        }
      }
    }
    setStats({});
    Promise.all(Array.from({ length: Math.min(topics.length, 6) }, worker));
    return () => controller.abort();
  }, [courses]);

  const data = useMemo(() => courses.map((course) => {
    const topic = courseTopic(course);
    const attempts = history.filter((attempt) => attempt.topic && attempt.topic === topic);
    const latestAnswers = new Map();
    const answeredQuestions = new Set();
    for (const attempt of [...attempts].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))) {
      for (const question of attempt.questions || []) {
        if (question.question && question.user_answer) answeredQuestions.add(question.question);
        if (question.question && !latestAnswers.has(question.question)) latestAnswers.set(question.question, question.is_correct);
      }
    }
    const wrong = [...latestAnswers.values()].filter((correct) => !correct).length;
    const metadata = topic && topic !== 'tonghop' ? stats[topic] : { error: true };
    const seen = answeredQuestions.size;
    return { course, topic, metadata, seen, wrong, latest: attempts[0], percent: metadata?.total > 0 ? Math.min(100, Math.round(seen * 100 / metadata.total)) : 0 };
  }), [courses, history, stats]);
  const filtered = data.filter(({ course, wrong, latest }) => {
    const text = `${course.source || ''} ${course.quizTopic || ''} ${nameOf(course)}`.toLocaleLowerCase('vi');
    return text.includes(search.trim().toLocaleLowerCase('vi')) && (filter === 'all' || (filter === 'review' ? wrong > 0 : !latest));
  });
  const suggestions = data.filter((item) => item.wrong > 0).sort((a, b) => b.wrong - a.wrong).slice(0, 3);
  const recent = [...data].filter((item) => item.latest).sort((a, b) => new Date(b.latest.timestamp) - new Date(a.latest.timestamp))[0];
  const known = data.filter((item) => Number.isFinite(item.metadata?.total));
  const total = known.reduce((sum, item) => sum + item.metadata.total, 0);
  const allKnown = data.every((item) => item.topic && item.topic !== 'tonghop' && Number.isFinite(item.metadata?.total));

  const cardClass = 'rounded-2xl border border-slate-200 bg-white shadow-sm';
  return <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
    <div className="min-w-0">
      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Chọn môn để luyện tập</h1>
      <p className="mt-3 text-slate-600">Bấm vào môn học để chọn bài và bắt đầu luyện tập.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className={`${cardClass} flex items-center gap-3 p-4`}><span className="rounded-xl bg-red-50 p-3 text-red-600"><Layers3 size={21} /></span><div><p className="font-bold text-lg">{courses.length} môn</p><p className="text-xs text-slate-500">Được phân cho bạn</p></div></div>
        <div className={`${cardClass} flex items-center gap-3 p-4`}><span className="rounded-xl bg-red-50 p-3 text-red-600"><FileText size={21} /></span><div><p className="font-bold text-lg">{known.length ? total.toLocaleString('vi-VN') : '—'} câu hỏi</p><p className="text-xs text-slate-500">{allKnown ? 'Trong các môn của bạn' : 'Ở các môn đã tải số liệu'}</p></div></div>
        <div className={`${cardClass} flex items-center gap-3 p-4`}><span className="rounded-xl bg-red-50 p-3 text-red-600"><Target size={21} /></span><div><p className="font-bold text-lg">{historyError ? '—' : data.filter((item) => item.wrong > 0).length} môn cần ôn</p><p className="text-xs text-slate-500">Theo lịch sử gần đây</p></div></div>
      </div>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row"><label className="relative flex-1"><span className="sr-only">Tìm môn học</span><Search size={20} className="absolute left-4 top-3.5 text-slate-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm môn học..." className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-11 pr-4 outline-none focus:ring-2 focus:ring-red-300" /></label><label><span className="sr-only">Lọc môn học</span><select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-700 sm:w-auto"><option value="all">Tất cả môn học</option><option value="review">Cần ôn lại</option><option value="new">Chưa luyện gần đây</option></select></label></div>
      {historyError && <p role="alert" className="mt-4 text-sm text-red-700">{historyError} Thông tin ôn tập có thể chưa đầy đủ.</p>}
      {!filtered.length ? <p className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-slate-600">Không tìm thấy môn phù hợp.</p> : <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{filtered.map(({ course, topic, metadata, seen, wrong, percent }) => <button type="button" key={course.id} onClick={() => onSelect(course)} className={`${cardClass} group min-w-0 p-5 text-left transition hover:border-red-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500`}><div className="flex items-start gap-3"><span className="rounded-xl bg-red-50 p-3 text-red-600"><BookOpen size={23} /></span><span className="min-w-0"><span className="block font-bold text-slate-900">{course.source || topic || 'Tổng hợp'}</span><span className="mt-1 block text-sm text-slate-700">{nameOf(course)}</span></span></div><div className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500"><span className="flex items-center gap-1"><Layers3 size={14} /> {metadata ? metadata.error ? 'Chưa tải được chương' : `${metadata.chapters} chương` : 'Đang tải...'}</span><span className="flex items-center gap-1"><FileText size={14} /> {metadata ? metadata.error ? 'Chưa tải được số câu' : `${metadata.total} câu hỏi` : 'Đang tải...'}</span></div><div className="mt-5 flex items-center justify-between gap-2"><span className="text-xs font-semibold text-slate-600">{historyLoading ? 'Đang tải lịch sử...' : historyError ? 'Chưa tải được lịch sử' : `${seen} câu đã làm${wrong ? ` · ${wrong} câu cần ôn` : ''}`}</span><ChevronRight size={18} className="shrink-0 text-red-600" /></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-red-600" style={{ width: `${percent}%` }} /></div></button>)}</div>}
      <p className="mt-4 text-xs text-slate-500">Tiến độ và gợi ý dựa trên tối đa 100 bài gần nhất có lưu môn học.</p>
    </div>
    <aside className="space-y-5 xl:border-l xl:border-slate-200 xl:pl-6"><section className={`${cardClass} p-5`}><h2 className="flex items-center gap-2 text-lg font-bold"><Sparkles size={21} className="text-red-600" /> Gợi ý cho bạn</h2><p className="mt-1 text-sm text-slate-500">Dựa trên những câu trả lời sai gần đây.</p>{historyLoading ? <p className="mt-5 text-sm text-slate-500">Đang tải...</p> : historyError ? <p className="mt-5 text-sm text-red-700">Chưa tải được gợi ý.</p> : suggestions.length ? <div className="mt-4 divide-y divide-slate-100">{suggestions.map(({ course, wrong }) => <button key={course.id} type="button" onClick={() => onSelect(course)} className="flex w-full items-center justify-between gap-3 py-3 text-left hover:text-red-600"><span className="text-sm font-semibold">{course.source} - {nameOf(course)}</span><span className="shrink-0 rounded-full bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">{wrong} câu cần ôn</span></button>)}</div> : <p className="mt-5 text-sm text-slate-500">Chưa có câu sai để gợi ý.</p>}</section>
      <section className={`${cardClass} p-5`}><h2 className="flex items-center gap-2 text-lg font-bold"><History size={21} className="text-red-600" /> Tiếp tục gần đây</h2>{historyLoading ? <p className="mt-4 text-sm text-slate-500">Đang tải...</p> : historyError ? <p className="mt-4 text-sm text-red-700">Chưa tải được lịch sử.</p> : recent ? <button type="button" onClick={() => onSelect(recent.course)} className="mt-4 flex w-full items-center justify-between gap-3 text-left text-sm font-semibold hover:text-red-600"><span>{recent.course.source} - {nameOf(recent.course)}</span><ChevronRight size={19} /></button> : <p className="mt-4 text-sm text-slate-500">Chưa có bài làm gần đây.</p>}</section>
    </aside>
  </div>;
}
