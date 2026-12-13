import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, BookOpen, Check, CircleHelp, Clock3, Layers3, ListChecks, RotateCcw, Sparkles } from 'lucide-react';
import { toast } from 'react-toastify';
import Navbar from '../pages/Navbar';
import { API_ENDPOINTS } from '../config/api';

const card = 'rounded-2xl border border-slate-200 bg-white shadow-sm';
const control = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500 disabled:cursor-not-allowed disabled:opacity-40';

export default function QuizPopup({ isOpen, onClose, apiUrl, orderedPracticeScope, practiceContext, onSaved, answerMode = "after-submit", advanceDelay = 0 }) {
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [marked, setMarked] = useState({});
  const [current, setCurrent] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(null);
  const [canContinue, setCanContinue] = useState(false);
  const [complete, setComplete] = useState(false);
  const [batchKey, setBatchKey] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [hintOpen, setHintOpen] = useState(false);
  const [advanceFrom, setAdvanceFrom] = useState(null);
  const [remaining, setRemaining] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const navigateQuestion = (index) => { setAdvanceFrom(null); setRemaining(0); setCurrent(index); setHintOpen(false); };
  const chooseAnswer = (letter) => {
    setAnswers((old) => ({ ...old, [current]: letter }));
    if (advanceDelay > 0 && current < questions.length - 1) {
      setRemaining(advanceDelay);
      setAdvanceFrom({ index: current, deadline: Date.now() + advanceDelay * 1000 });
    }
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const controller = new AbortController();
    setQuestions([]); setAnswers({}); setMarked({}); setCurrent(0); setSubmitted(false); setAdvanceFrom(null); setRemaining(0);
    setError(''); setProgress(null); setCanContinue(false); setComplete(false); setLoading(true); setSeconds(0); setReviewing(false);
    const token = localStorage.getItem('access_token');
    fetch(apiUrl, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: controller.signal })
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data?.detail || 'Không thể tải bộ câu hỏi.'); return data; })
      .then((data) => {
        if (data?.progress?.enabled) {
          setProgress(data.progress);
          if (data.progress.completed) { setComplete(true); return; }
        }
        if (!Array.isArray(data?.questions) || !data.questions.length) throw new Error('Không có câu hỏi phù hợp với lựa chọn hiện tại.');
        setQuestions(data.questions.map((q) => ({ question: q.question, explanation: q.explanation || '', answers: q.choices.map((choice, index) => ({ text: choice, letter: String.fromCharCode(65 + index), correct: choice === q.correct_answer })) })));
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message || 'Không thể tải câu hỏi.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [isOpen, apiUrl, batchKey]);

  useEffect(() => {
    if (loading || submitted || error || complete || !questions.length) return undefined;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [loading, submitted, error, complete, questions.length]);

  useEffect(() => {
    if (!advanceFrom || submitted || saving || advanceFrom.index !== current) return undefined;
    const update = () => setRemaining(Math.max(0, Math.ceil((advanceFrom.deadline - Date.now()) / 1000)));
    const tick = window.setInterval(update, 250);
    const timer = window.setTimeout(() => {
      setAdvanceFrom(null); setRemaining(0); setHintOpen(false);
      setCurrent((index) => index + 1);
    }, Math.max(0, advanceFrom.deadline - Date.now()));
    return () => { window.clearInterval(tick); window.clearTimeout(timer); };
  }, [advanceFrom, current, submitted, saving]);

  const answered = Object.keys(answers).length;
  const percent = questions.length ? Math.round(answered / questions.length * 100) : 0;
  const score = useMemo(() => questions.reduce((total, q, index) => total + (answers[index] === q.answers.find((a) => a.correct)?.letter ? 1 : 0), 0), [questions, answers]);
  const time = `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const question = questions[current];

  const wrongQuestions = questions.filter((q, index) => answers[index] !== q.answers.find((a) => a.correct)?.letter);
  // A wrong-answer review is practice only: it is never saved or counted as another attempt.
  const reviewWrong = () => { setQuestions(wrongQuestions); setAnswers({}); setMarked({}); navigateQuestion(0); setSubmitted(false); setSeconds(0); setReviewing(true); };

  async function submit() {
    if (!questions.length || saving || submitted) return;
    if (reviewing) { setAdvanceFrom(null); setSubmitted(true); return; }
    if (progress?.enabled && answered < questions.length) { toast.error('Hãy trả lời đủ câu hỏi trong lượt này để mở lượt tiếp theo.'); return; }
    setAdvanceFrom(null); setSaving(true);
    const body = {
      timestamp: new Date().toISOString(), total_questions: questions.length, correct_answers: score,
      score: Number((score / questions.length * 100).toFixed(2)), is_intake_test: false,
      topic: practiceContext?.topic || null, chapter: practiceContext?.chapter || null,
      questions: questions.map((q, index) => {
        const right = q.answers.find((a) => a.correct); const chosen = q.answers.find((a) => a.letter === answers[index]);
        return { question: q.question, user_answer: chosen ? `${chosen.letter}. ${chosen.text}` : '', correct_answer: right ? `${right.letter}. ${right.text}` : '', is_correct: Boolean(chosen && right && chosen.letter === right.letter) };
      }),
    };
    if (progress?.batch_id) body.practice_batch_id = progress.batch_id;
    try {
      const response = await fetch(API_ENDPOINTS.SUBMIT_QUIZ, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('access_token')}` }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.detail || 'Không thể lưu kết quả bài luyện tập.');
      if (progress?.enabled) {
        if (!data.practice_progress) throw new Error('Không ghi nhận được tiến độ lượt luyện tập.');
        setCanContinue(!data.practice_progress.completed);
        setComplete(Boolean(data.practice_progress.completed));
        setProgress((previous) => ({ ...previous, completed_questions: data.practice_progress.next_offset, total_questions: data.practice_progress.total_questions }));
      }
      setSubmitted(true); toast.success('Đã lưu kết quả luyện tập.'); onSaved?.();
    } catch (err) { toast.error(err.message || 'Không thể lưu kết quả. Hãy thử nộp lại.'); }
    finally { setSaving(false); }
  }

  async function restart() {
    try {
      const response = await fetch(API_ENDPOINTS.ORDERED_PRACTICE_RESTART, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('access_token')}` }, body: JSON.stringify(orderedPracticeScope) });
      const data = await response.json(); if (!response.ok) throw new Error(data?.detail || 'Không thể bắt đầu lại.');
      setBatchKey((value) => value + 1);
    } catch (err) { toast.error(err.message || 'Không thể bắt đầu lại.'); }
  }

  if (!isOpen) return null;
  return <div className="fixed inset-0 z-[60] h-[100dvh] overflow-y-auto overscroll-contain bg-[#f9f8fa] text-slate-900">
    <Navbar />
    <header className="relative mt-[72px] overflow-hidden bg-gradient-to-r from-[#fffafb] via-[#fff5f6] to-[#fae8ec] px-4 py-5 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-[1600px]">
        <div className="mt-3 flex items-center gap-4"><div className="hidden rounded-xl bg-red-100 p-3 text-red-600 sm:block"><Layers3 size={26} /></div><div><h1 className="text-xl font-bold sm:text-2xl">{practiceContext?.courseName || practiceContext?.topic || 'Bài luyện tập'}</h1><div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-600"><span className="inline-flex items-center gap-1.5"><BookOpen size={16} /> {questions.length} câu hỏi</span>{practiceContext?.chapter && <span>Chương {practiceContext.chapter}</span>}{!reviewing && progress?.enabled && <span>Lượt {progress.batch_number} · Câu {progress.start_question}–{progress.end_question}</span>}</div></div></div>
      </div>
    </header>
    <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-8 lg:px-8">
      {loading ? <div className={`${card} p-8 text-slate-600`} role="status">Đang tải câu hỏi...</div> : error ? <div className={`${card} p-8`}><h2 className="text-lg font-bold text-red-700">Không thể bắt đầu bài luyện tập</h2><p className="mt-2 text-slate-600">{error}</p><button type="button" onClick={onClose} className={`${control} mt-5`}>Quay lại</button></div> : complete && !submitted && !reviewing ? <div className={`${card} p-8 text-center`}><h2 className="text-xl font-bold">Đã hoàn thành ngân hàng câu hỏi</h2><p className="mt-2 text-slate-600">Bạn đã luyện hết {progress?.total_questions || 0} câu trong phạm vi này.</p><button type="button" onClick={restart} className="mt-5 rounded-xl bg-red-600 px-5 py-3 font-semibold text-white hover:bg-red-700">Bắt đầu lại từ đầu</button></div> : question && <div className="grid items-start gap-4 lg:grid-cols-[210px_minmax(0,1fr)_270px] xl:grid-cols-[250px_minmax(0,1fr)_300px]">
        <aside className={`${card} p-5`}><h2 className="text-lg font-bold">Danh sách câu hỏi</h2><div className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-8 lg:grid-cols-4 xl:grid-cols-5">{questions.map((q, index) => { const right = q.answers.find((a) => a.correct)?.letter; const reveal = submitted || (answerMode === 'immediate' && Boolean(answers[index])); const state = reveal ? (answers[index] === right ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-red-100 text-red-700 border-red-200') : current === index ? 'bg-red-600 text-white border-red-600' : answers[index] ? 'bg-slate-100 text-slate-900 border-slate-300' : 'bg-white text-slate-700 border-slate-200'; return <button type="button" key={index} aria-label={`Câu ${index + 1}${marked[index] ? ', đã đánh dấu' : ''}${reveal ? (answers[index] === right ? ', đúng' : ', sai') : answers[index] ? ', đã trả lời' : ', chưa trả lời'}`} aria-current={current === index ? 'step' : undefined} onClick={() => navigateQuestion(index)} className={`relative min-h-10 rounded-lg border text-sm font-semibold hover:ring-2 hover:ring-red-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500 ${state}`}>{index + 1}{marked[index] && <span className="absolute right-1 top-0 text-[10px]" aria-hidden="true">◆</span>}</button>; })}</div><div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-600 lg:flex-col"><span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-red-600" /> Đang làm</span><span className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-slate-300 bg-slate-100" /> Đã trả lời</span><span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-emerald-200" /> Đã đúng</span><span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-red-200" /> Đã sai</span></div></aside>
        <section className={`${card} p-4 sm:p-5`}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Câu {current + 1} <span className="font-medium text-slate-500">/ {questions.length}</span></h2><div className="flex items-center gap-3 text-sm font-medium text-slate-600"><Clock3 size={17} /> <span aria-label={`Thời gian đã làm ${time}`}>{time}</span><div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100 sm:w-32"><div className="h-full rounded-full bg-red-600" style={{ width: `${percent}%` }} /></div><span>{percent}%</span></div></div>
          <div className="mt-5 rounded-2xl border border-slate-200 p-4 sm:p-5"><p className="text-xs font-semibold uppercase tracking-wide text-red-600">Câu hỏi {current + 1}</p><h3 className="mt-2 whitespace-pre-wrap text-xl font-bold leading-snug">{question.question}</h3><fieldset className="mt-5 space-y-3"><legend className="sr-only">Chọn đáp án cho câu {current + 1}</legend>{question.answers.map((answer) => { const chosen = answers[current] === answer.letter; const reveal = submitted || (answerMode === 'immediate' && Boolean(answers[current])); const state = reveal && answer.correct ? 'border-emerald-500 bg-emerald-50' : reveal && chosen && !answer.correct ? 'border-red-400 bg-red-50' : chosen ? 'border-red-400 bg-red-50/60' : 'border-slate-200 hover:border-slate-300'; return <label key={answer.letter} className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors ${state}`}><input type="radio" name={`question-${current}`} value={answer.letter} checked={chosen} disabled={submitted || (answerMode === 'immediate' && Boolean(answers[current]))} onChange={() => chooseAnswer(answer.letter)} className="mt-1 h-4 w-4 accent-red-600" /><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-50 text-sm font-bold text-red-700">{answer.letter}</span><span className="pt-0.5 leading-relaxed">{answer.text}</span></label>; })}</fieldset>
          {(submitted || (answerMode === 'immediate' && answers[current])) && <p className={`mt-4 text-sm font-semibold ${answers[current] === question.answers.find((a) => a.correct)?.letter ? 'text-emerald-700' : 'text-red-700'}`}>{answers[current] === question.answers.find((a) => a.correct)?.letter ? 'Bạn đã trả lời đúng.' : `Đáp án đúng: ${question.answers.find((a) => a.correct)?.letter || 'Chưa có'}. ${question.answers.find((a) => a.correct)?.text || ''}`}</p>}{(submitted || (answerMode === 'immediate' && answers[current])) && question.explanation && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-blue-50 p-3 text-sm leading-6 text-blue-900">{question.explanation}</p>}</div>
          {advanceFrom?.index === current && !submitted && !saving && <p role="status" className="mt-4 text-sm text-slate-600">Tự chuyển sang câu tiếp theo sau {remaining} giây.</p>}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><button type="button" aria-pressed={Boolean(marked[current])} onClick={() => setMarked((old) => ({ ...old, [current]: !old[current] }))} className={control}><Bookmark size={17} fill={marked[current] ? 'currentColor' : 'none'} /> {marked[current] ? 'Đã đánh dấu' : 'Đánh dấu'}</button><div className="flex flex-wrap gap-2"><button type="button" className={control} disabled={current === 0} onClick={() => navigateQuestion(current - 1)}><ArrowLeft size={17} /> Câu trước</button>{current < questions.length - 1 ? <button type="button" onClick={() => navigateQuestion(current + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700">Câu tiếp <ArrowRight size={17} /></button> : !submitted && <button type="button" onClick={submit} disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{saving ? 'Đang lưu...' : 'Nộp bài'} <Check size={17} /></button>}</div></div>
          {submitted && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 p-4"><p className="font-bold text-emerald-800">{reviewing ? 'Ôn tập' : 'Kết quả'}: {score} / {questions.length} câu đúng</p>{wrongQuestions.length > 0 && <button type="button" className={control} onClick={reviewWrong}>Ôn lại {wrongQuestions.length} câu sai</button>}{canContinue ? <button type="button" onClick={() => setBatchKey((value) => value + 1)} className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700">Làm lượt tiếp theo</button> : complete ? <span className="text-sm font-semibold text-emerald-700">Đã hoàn thành ngân hàng câu hỏi</span> : <button type="button" className={control} onClick={() => { setAnswers({}); setMarked({}); setCurrent(0); setSubmitted(false); setSeconds(0); }}><RotateCcw size={16} /> Làm lại</button>}</div>}
          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4"><button type="button" onClick={onClose} className="text-sm font-semibold text-slate-600 hover:text-red-600">← Quay lại thiết lập</button>{current < questions.length - 1 && !submitted && <button type="button" onClick={submit} disabled={saving} className="text-sm font-semibold text-red-700 hover:underline disabled:opacity-50">{saving ? 'Đang lưu...' : 'Nộp bài'}</button>}</div>
        </section>
        <aside className="space-y-4"><section className={`${card} p-5`}><h2 className="flex items-center gap-2 text-lg font-bold"><Sparkles size={20} className="text-red-600" /> Gợi ý học tập</h2><p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-600">Đọc kỹ câu hỏi và so sánh từng phương án trước khi chọn.</p><button type="button" aria-expanded={hintOpen} onClick={() => setHintOpen(!hintOpen)} className={`${control} mt-3 w-full justify-start`}><CircleHelp size={17} className="text-red-600" /> Gợi ý cách làm</button>{hintOpen && <p className="mt-3 text-sm leading-relaxed text-slate-600">Xác định từ khóa trong câu hỏi, loại các lựa chọn không phù hợp rồi đối chiếu những phương án còn lại với kiến thức đã học.</p>}<p className="mt-3 text-xs leading-relaxed text-slate-500">{answerMode === 'immediate' ? 'Đáp án được hiển thị ngay sau khi trả lời.' : 'Đáp án đúng được hiển thị sau khi nộp bài.'}</p></section>
          <section className={`${card} p-5`}><h2 className="flex items-center gap-2 text-lg font-bold"><ListChecks size={20} className="text-red-600" /> Tiến độ bài luyện tập</h2><div className="mt-5 flex items-center gap-4"><div className="grid h-20 w-20 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(#dc2626 ${percent}%, #f1f1f4 0)` }}><div className="grid h-16 w-16 place-items-center rounded-full bg-white font-bold">{percent}%</div></div><div><p className="font-semibold">Đã trả lời</p><p className="mt-1 text-sm text-slate-500">{answered} / {questions.length} câu</p><p className="mt-1 text-xs text-slate-500">{Object.values(marked).filter(Boolean).length} câu đã đánh dấu</p></div></div></section></aside>
      </div>}
    </main>
  </div>;
}
