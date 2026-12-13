import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, CirclePlay, Info, ListOrdered, Sparkles } from 'lucide-react';
import Navbar from './Navbar';
import Footer from './Footer';
import QuizPopup from '../components/QuizPopup';
import PracticeCatalog from '../components/PracticeCatalog';
import PracticeHistory from '../components/PracticeHistory';
import { API_ENDPOINTS } from '../config/api';

const fieldClass = 'mt-2 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-800 outline-none focus:ring-2 focus:ring-red-300';
const labelClass = 'flex items-center gap-2 text-base font-bold text-slate-900';

function PracticeArt() {
  return <svg viewBox="0 0 320 250" className="w-full max-w-[300px]" aria-hidden="true">
    <ellipse cx="170" cy="148" rx="139" ry="99" fill="#fff0f1" />
    <path d="M31 190l73-19 61 13-74 22z" fill="#dc3437" /><path d="M31 190v18l60 14v-16z" fill="#b51f29" /><path d="M34 195l56 13v7l-56-12z" fill="#fff8f5" />
    <path d="M43 162l67-17 57 14-68 18z" fill="#f06066" /><path d="M43 162v19l56 14v-18z" fill="#c82731" /><path d="M47 167l51 13v8l-51-13z" fill="#fff8f5" />
    <path d="M128 59h140a8 8 0 018 9l-12 119H115l6-119a9 9 0 017-9z" fill="#964d4c" /><path d="M133 67h132l-10 110H124z" fill="#fff" />
    <path d="M115 186h149l25 17c3 3 1 7-4 7H91c-5 0-7-4-3-7z" fill="#e5e7eb" /><path d="M94 203h190" stroke="#cbd5e1" strokeWidth="3" />
    <rect x="144" y="88" width="25" height="25" rx="5" fill="#ec5056" /><path d="M150 100l5 5 9-11" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><rect x="180" y="92" width="61" height="6" rx="3" fill="#e7dcdd" /><rect x="180" y="103" width="41" height="6" rx="3" fill="#e7dcdd" />
    <rect x="140" y="126" width="25" height="25" rx="5" fill="#ec5056" /><path d="M146 138l5 5 9-11" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><rect x="176" y="130" width="61" height="6" rx="3" fill="#e7dcdd" /><rect x="176" y="141" width="44" height="6" rx="3" fill="#e7dcdd" />
    <path d="M206 36l48-15 54 18-48 18z" fill="#db2632" /><path d="M226 44v16c18 12 40 12 59 0V46l-25 11z" fill="#ae1926" /><path d="M260 36l35 13v23" fill="none" stroke="#e6a331" strokeWidth="3" /><circle cx="295" cy="75" r="4" fill="#e6a331" />
    <path d="M102 65l-8-9m-3 23l-12-1m25-22l-2-12" stroke="#f37477" strokeWidth="4" strokeLinecap="round" />
  </svg>;
}

export default function Practice() {
  const [courses, setCourses] = useState([]);
  const [selected, setSelected] = useState('');
  const [chapters, setChapters] = useState([]);
  const [chapter, setChapter] = useState('');
  const [count, setCount] = useState(10);
  const [custom, setCustom] = useState(false);
  const [mode, setMode] = useState('random');
  const [answerMode, setAnswerMode] = useState('after-submit');
  const [advanceDelay, setAdvanceDelay] = useState(0);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [chapterError, setChapterError] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [quiz, setQuiz] = useState(null);
  const course = courses.find((item) => String(item.id) === selected);
  const topic = course?.quizTopic || '';
  const chosenChapter = chapters.find((item) => item.value === chapter);
  const maxCount = chosenChapter?.count;
  const validCount = Number.isInteger(Number(count)) && Number(count) > 0;

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true); setHistoryError('');
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(`${API_ENDPOINTS.QUIZ_HISTORY}?limit=100`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error();
      setHistory(data.filter((item) => !item.is_intake_test));
    } catch { setHistoryError('Không thể tải lịch sử luyện tập. Vui lòng tải lại trang.'); }
    finally { setHistoryLoading(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(API_ENDPOINTS.CHATBOTS_COMPACT, { headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` }, signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data) => { const items = data.chatbots || []; setCourses(items); })
      .catch((err) => { if (err.name !== 'AbortError') setError('Không thể tải danh sách môn học. Vui lòng tải lại trang.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    loadHistory();
    return () => controller.abort();
  }, [loadHistory]);

  useEffect(() => {
    setChapter(''); setChapters([]); setChapterError(''); setShowSuggestions(false);
    if (!topic || topic === 'tonghop') { setChaptersLoading(false); return undefined; }
    const controller = new AbortController();
    setChaptersLoading(true);
    fetch(API_ENDPOINTS.QUIZ_CHAPTERS(topic), { signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data) => setChapters(data.chapters || []))
      .catch((err) => { if (err.name !== 'AbortError') setChapterError('Không thể tải danh sách chương. Vui lòng chọn lại môn.'); })
      .finally(() => { if (!controller.signal.aborted) setChaptersLoading(false); });
    return () => controller.abort();
  }, [topic]);

  // The most recent answer decides whether a previously missed question still needs review.
  const suggestions = useMemo(() => {
    if (!topic) return [];
    const seen = new Set(); const result = [];
    const attempts = [...history].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    for (const attempt of attempts) {
      if (attempt.topic !== topic || (chapter && attempt.chapter !== chapter)) continue;
      for (const item of attempt.questions || []) {
        const key = item.question?.trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        if (!item.is_correct) result.push({ ...item, timestamp: attempt.timestamp });
      }
    }
    return result;
  }, [history, topic, chapter]);

  const selectCourse = (item) => { setCount(10); setCustom(false); setSelected(String(item.id)); window.scrollTo(0, 0); };

  const startQuiz = () => {
    if (!validCount || !course) return;
    const selectedChapters = chapter ? [chapter] : [];
    const ordered = mode === 'ordered';
    setQuiz({
      url: ordered ? API_ENDPOINTS.ORDERED_PRACTICE_BATCH(topic, selectedChapters, Number(count)) : API_ENDPOINTS.RANDOM_QUESTIONS(topic, selectedChapters, 'random', Number(count)),
      answerMode, advanceDelay,
      scope: ordered ? { topic: topic || null, chapters: selectedChapters, range_start: null, range_end: null } : null,
      context: { topic: topic || null, chapter: chapter || null, courseName: course.source && course.source !== course.name ? `${course.source} - ${course.name}` : course.name || course.source },
    });
  };

  return <div className="min-h-screen flex flex-col bg-[#fbf9fa] text-slate-900">
    <Navbar />
    <main className="relative flex-1 px-4 pt-28 pb-16 sm:px-6 lg:pt-32">
      <div aria-hidden="true" className="pointer-events-none absolute -left-28 -top-24 h-64 w-64 rounded-full bg-red-50" />
      <div className={`relative mx-auto ${selected ? "max-w-6xl" : "max-w-[1500px]"}`}>
        {!selected ? <>{loading ? <p>Đang tải môn học...</p> : error ? <p role="alert" className="text-red-700">{error}</p> : !courses.length ? <p>Tài khoản của bạn chưa được phân công môn học. Vui lòng liên hệ giảng viên hoặc quản trị viên.</p> : <PracticeCatalog courses={courses} history={history} historyLoading={historyLoading} historyError={historyError} onSelect={selectCourse} />}
        </> : <>
        <button type="button" onClick={() => { setSelected(''); setShowSuggestions(false); window.scrollTo(0, 0); }} className="mb-5 text-sm font-semibold text-slate-600 hover:text-red-600">← Chọn môn khác</button>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{course?.source ? `${course.source} - ` : ''}{course?.name || 'Luyện tập'}</h1>
        <p className="mt-3 text-base text-slate-600 sm:text-lg">Chọn chương và số câu hỏi để bắt đầu luyện tập.</p>
        <section aria-label="Thiết lập luyện tập" className="mt-8 rounded-3xl bg-white p-5 shadow-[0_12px_35px_rgba(35,24,35,0.10)] sm:p-8">
          {loading ? <p>Đang tải môn học...</p> : error ? <p role="alert" className="text-red-700">{error}</p> : !courses.length ? <p>Tài khoản của bạn chưa được phân công môn học. Vui lòng liên hệ giảng viên hoặc quản trị viên.</p> : <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_240px]">
            <div className="min-w-0">
              <div className="mt-6 grid gap-6 md:grid-cols-2">
                <div><label htmlFor="practice-chapter" className={labelClass}><BookOpen size={20} className="text-red-600" aria-hidden="true" /> Chương</label>
                  <select id="practice-chapter" value={chapter} onChange={(e) => { setChapter(e.target.value); setShowSuggestions(false); }} disabled={chaptersLoading || Boolean(chapterError)} className={fieldClass}><option value="">{chaptersLoading ? 'Đang tải chương...' : 'Tất cả các chương'}</option>{chapters.map((item) => <option key={item.value} value={item.value}>{item.label} · {item.count} câu</option>)}</select>
                  {chapterError && <p role="alert" className="mt-2 text-sm text-red-700">{chapterError}</p>}
                </div>
                <div><span id="question-count-label" className={labelClass}><ListOrdered size={20} className="text-red-600" aria-hidden="true" /> Số câu hỏi</span>
                  <div role="group" aria-labelledby="question-count-label" className="mt-2 flex flex-wrap gap-1 rounded-xl border border-slate-300 p-1">{[10, 20, 30, 50].map((value) => <button key={value} type="button" aria-pressed={!custom && Number(count) === value} onClick={() => { setCount(value); setCustom(false); }} className={`min-h-10 flex-1 rounded-lg px-3 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500 disabled:opacity-35 ${!custom && Number(count) === value ? 'bg-red-50 text-red-700 ring-1 ring-red-500' : 'text-slate-700 hover:bg-slate-50'}`}>{value}</button>)}<button type="button" aria-pressed={custom} onClick={() => setCustom(true)} className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 font-medium ${custom ? 'bg-red-50 text-red-700 ring-1 ring-red-500' : 'text-slate-700 hover:bg-slate-50'}`}>Tùy chỉnh</button></div>
                  {(custom || (maxCount && ![10,20,30,50].includes(Number(count)))) && <label className="mt-2 block text-sm text-slate-600">Số câu <input aria-label="Số câu tùy chỉnh" type="number" min="1" value={count} onChange={(e) => { setCustom(true); setCount(e.target.value); }} className="ml-2 w-24 rounded-lg border border-slate-300 px-2 py-1" /></label>}
                  {!validCount && <p role="alert" className="mt-2 text-sm text-red-700">Nhập số nguyên lớn hơn 0.</p>}
                  {validCount && maxCount && Number(count) > maxCount && <p className="mt-2 text-sm text-slate-600">Chương này có {maxCount} câu; bài tập sẽ lấy tối đa {maxCount} câu.</p>}
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600"><label className="flex items-center gap-2">Cách chọn câu <select value={mode} onChange={(e) => setMode(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-slate-800"><option value="random">Ngẫu nhiên</option><option value="ordered">Theo thứ tự</option></select></label><span>{mode === 'ordered' ? 'Tiếp tục từ lượt đã lưu.' : 'Câu hỏi được chọn ngẫu nhiên.'}</span></div>
              <div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                <div><label htmlFor="practice-answer-mode" className="block text-sm font-semibold text-slate-800">Hiển thị đáp án</label><select id="practice-answer-mode" value={answerMode} onChange={(e) => setAnswerMode(e.target.value)} className={fieldClass}><option value="after-submit">Sau khi nộp bài</option><option value="immediate">Ngay sau khi trả lời</option></select><p className="mt-1 text-xs text-slate-500">{answerMode === 'immediate' ? 'Đáp án được chốt sau khi chọn.' : 'Bạn có thể thay đổi câu trả lời trước khi nộp.'}</p></div>
                <div><label htmlFor="practice-advance-delay" className="block text-sm font-semibold text-slate-800">Tự chuyển câu sau khi trả lời</label><select id="practice-advance-delay" value={advanceDelay} onChange={(e) => setAdvanceDelay(Number(e.target.value))} className={fieldClass}><option value={0}>Không tự chuyển</option><option value={10}>10 giây</option><option value={20}>20 giây</option><option value={30}>30 giây</option></select><p className="mt-1 text-xs text-slate-500">Thời gian chờ bắt đầu khi bạn chọn đáp án.</p></div>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-3"><button type="button" onClick={startQuiz} disabled={!validCount || chaptersLoading || Boolean(chapterError)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-red-600 px-6 font-bold text-white shadow-sm hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-50"><CirclePlay size={20} /> Chọn bài luyện tập</button><button type="button" aria-expanded={showSuggestions} onClick={() => setShowSuggestions(!showSuggestions)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500"><Sparkles size={19} /> Xem gợi ý</button><span className="flex items-center gap-2 text-sm text-slate-600"><Info size={17} /> {Number(count) || 0} câu hỏi · khoảng {Math.max(1, Math.round((Number(count) || 0) * .75))}–{Math.max(1, Math.round((Number(count) || 0) * 1.25))} phút</span></div>
            </div><div className="hidden justify-center border-l border-slate-100 pl-4 lg:flex"><PracticeArt /></div>
          </div>}
        </section>
        {showSuggestions && <section className="mt-7 rounded-2xl border border-red-100 bg-white p-5 shadow-sm sm:p-7" aria-live="polite"><div className="flex items-center gap-3"><span className="rounded-xl bg-red-50 p-2 text-red-600"><Sparkles size={21} /></span><div><h2 className="text-xl font-bold">Gợi ý ôn tập</h2><p className="mt-1 text-sm text-slate-600">Các câu trả lời sai trong 100 bài gần nhất của {chapter ? 'chương đã chọn' : 'môn đã chọn'}.</p></div></div>
          {historyLoading ? <p className="mt-5 text-slate-600">Đang tải gợi ý...</p> : historyError ? <p role="alert" className="mt-5 text-red-700">{historyError}</p> : !topic ? <p className="mt-5 text-slate-600">Môn này chưa có mã để đối chiếu lịch sử.</p> : !suggestions.length ? <p className="mt-5 text-slate-600">Chưa có câu sai cần ôn trong lịch sử của lựa chọn này. Các bài cũ không ghi môn học sẽ không được dùng để gợi ý.</p> : <div className="mt-5 space-y-3">{suggestions.map((item, index) => <article key={`${item.question}-${index}`} className="rounded-xl border border-slate-200 p-4"><p className="font-semibold">{item.question}</p><p className="mt-2 text-sm text-red-700">Bạn chọn: {item.user_answer || 'Chưa trả lời'}</p><p className="mt-1 text-sm text-emerald-700">Đáp án đúng: {item.correct_answer || 'Chưa có'}</p></article>)}</div>}
        </section>}
        </>}
        <PracticeHistory history={history} courses={courses} loading={historyLoading} error={historyError} />
      </div>
    </main><Footer />
    {quiz && <QuizPopup isOpen onClose={() => setQuiz(null)} apiUrl={quiz.url} orderedPracticeScope={quiz.scope} answerMode={quiz.answerMode} advanceDelay={quiz.advanceDelay} practiceContext={quiz.context} onSaved={loadHistory} />}
  </div>;
}
