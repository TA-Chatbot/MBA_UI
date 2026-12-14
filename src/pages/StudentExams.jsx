import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Bell, BookOpen, CalendarDays, CheckCircle2, ClipboardCheck, ClipboardList, Clock3, Info, LockKeyhole, PlayCircle, Send, UserRound, Users } from 'lucide-react';
import Navbar from './Navbar';
import GradedQuestion, { OUTCOMES, outcomeOf } from '../components/GradedQuestion';
import { examDate, examRequest, EXAM_READ_EVENT, studentExams } from '../services/examsApi';
import './Exams.css';

const statusLabel = {
  scheduled: 'Chưa mở', open: 'Đang mở', in_progress: 'Đang làm', submitted: 'Đã nộp', closed: 'Đã đóng',
};
const examLink = (exam) => `/exams/${exam.id}`;

function ExamFacts({ exam }) {
  return <dl className="exam-facts">
    <div><BookOpen /><dt>Môn học</dt><dd>{exam.course_name}</dd></div>
    <div><UserRound /><dt>Giảng viên</dt><dd>{exam.teacher_name}</dd></div>
    <div><Users /><dt>Lớp</dt><dd>{exam.class_name}</dd></div>
    <div><CalendarDays /><dt>Thời gian làm bài</dt><dd>{examDate(exam.opens_at)} – {examDate(exam.closes_at)}</dd></div>
    <div><Clock3 /><dt>Thời lượng</dt><dd>{exam.duration_minutes} phút</dd></div>
  </dl>;
}

export function ExamInbox() {
  const [tab, setTab] = useState('all');
  const [exams, setExams] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    examRequest(studentExams, { signal: controller.signal }).then(setExams)
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [retry]);

  const unread = exams?.filter((exam) => exam.unread).length || 0;
  const visible = tab === 'general' ? [] : (exams || []);
  return <div className="exam-page"><Navbar />
    <header className="exam-hero"><div className="exam-shell exam-hero-inner">
      <div><p className="exam-eyebrow">Sinh viên</p><h1>Thông báo</h1><p>Xem bài kiểm tra được giao và thời gian làm bài của lớp bạn.</p></div>
      <div className="exam-hero-art" aria-hidden="true"><Bell /></div>
    </div></header>
    <main className="exam-shell exam-content exam-inbox">
      <nav className="exam-filter" aria-label="Lọc thông báo">
        {[['all', 'Tất cả'], ['exam', 'Bài kiểm tra'], ['general', 'Thông báo chung']].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}
            {id === 'exam' && unread > 0 && <span>{unread}</span>}
          </button>))}
      </nav>
      {error ? <p role="alert" className="exam-error">{error} <button type="button" className="exam-button exam-secondary" onClick={() => setRetry(retry + 1)}>Thử lại</button></p>
        : !exams ? <p className="exam-card exam-empty" role="status">Đang tải thông báo…</p>
          : !visible.length ? <p className="exam-card exam-empty">{tab === 'general' ? 'Chưa có thông báo chung.' : 'Bạn chưa có bài kiểm tra được giao.'}</p> : <section aria-labelledby="student-exams-title">
            <div className="exam-heading-row exam-inbox-heading"><h2 id="student-exams-title"><ClipboardList /> Bài kiểm tra được giao</h2><span>{visible.length} bài kiểm tra{unread > 0 ? ` · ${unread} bài mới` : ''}</span></div>
            <div className="exam-inbox-list">{visible.map((exam) => <article className="exam-card exam-featured" key={exam.id}>
              <div className="exam-notice-heading"><strong><ClipboardList /> Bài kiểm tra</strong>
                <div className="exam-list-badges"><span className="exam-badge">{statusLabel[exam.status]}</span>{exam.unread && <span className="exam-badge exam-published">Mới</span>}</div></div>
              <div className="exam-notice-body">
                <h2>{exam.title}</h2>
                <ExamFacts exam={exam} />
                <Link to={examLink(exam)} className={`exam-button ${['open', 'in_progress'].includes(exam.status) ? 'exam-primary' : 'exam-secondary'} exam-notice-link`}><PlayCircle /> {exam.status === 'open' ? 'Vào làm bài' : exam.status === 'in_progress' ? 'Tiếp tục làm bài' : exam.status === 'closed' && exam.has_attempt ? 'Xem kết quả' : 'Xem bài kiểm tra'}</Link>
              </div>
            </article>)}</div>
            <div className="exam-callout exam-inbox-callout"><Info /><p>Điểm và đáp án được công bố sau khi hết thời gian làm bài của lớp.</p></div>
          </section>}
    </main>
  </div>;
}

function formatClock(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((value) => String(value).padStart(2, '0')).join(':');
}

function QuestionRunner({ attempt, index, setIndex, seconds, busy, onAnswer, onSubmit }) {
  const question = attempt.questions[index];
  const answer = attempt.answers[index];
  const [confirm, setConfirm] = useState(false);
  const answered = Object.keys(attempt.answers).length;
  const total = attempt.questions.length;
  return <section className="exam-card exam-question">
    <div className="exam-heading-row"><h2>Câu {index + 1} / {total}</h2>
      <span className="exam-clock" role="timer" aria-label={`Thời gian còn lại ${formatClock(seconds)}`}><Clock3 /> {formatClock(seconds)}</span></div>
    <progress max={total} value={answered} aria-label={`Đã trả lời ${answered} trên ${total} câu`} />
    <fieldset className="exam-answers" disabled={busy || seconds === 0 || confirm}>
      <legend>{question.text}</legend>
      {question.choices.map((choice, position) => <label key={choice} className={answer === position ? 'exam-answer-selected' : ''}>
        <input name={`exam-question-${index}`} type="radio" checked={answer === position} onChange={() => onAnswer(index, position)} />
        <span><strong>{String.fromCharCode(65 + position)}.</strong> {choice}</span>
      </label>)}
      {answer !== undefined && <button type="button" className="exam-clear-answer" onClick={() => onAnswer(index, null)}>Bỏ chọn đáp án</button>}
    </fieldset>
    <div className="exam-actions exam-runner-actions">
      <button type="button" className="exam-button exam-secondary" onClick={() => setIndex(index - 1)} disabled={index === 0 || busy || confirm}><ArrowLeft /> Câu trước</button>
      <button type="button" className="exam-button exam-secondary" onClick={() => setIndex(index + 1)} disabled={index === total - 1 || busy || confirm}>Câu tiếp <ArrowRight /></button>
      <button type="button" className="exam-button exam-primary" onClick={() => setConfirm(true)} disabled={busy || confirm || seconds === 0}><Send /> Nộp bài</button>
    </div>
    {confirm && <div className="exam-callout exam-confirm">
      <p><strong>Nộp bài kiểm tra?</strong> Bạn đã trả lời {answered}/{total} câu.</p>
      <div className="exam-actions"><button type="button" className="exam-button exam-secondary" onClick={() => setConfirm(false)} disabled={busy}>Làm tiếp</button>
        <button type="button" className="exam-button exam-primary" onClick={onSubmit} disabled={busy || seconds === 0}>Xác nhận nộp</button></div>
    </div>}
  </section>;
}

function ResultView({ result, changeAttempt }) {
  const [filter, setFilter] = useState('all');
  const items = result.questions.map((question, index) => ({ question, number: index + 1, outcome: outcomeOf(question) }));
  const count = (key) => key === 'all' ? items.length : items.filter((item) => item.outcome === key).length;
  const shown = filter === 'all' ? items : items.filter((item) => item.outcome === filter);
  const jump = (number) => {
    setFilter('all');
    window.requestAnimationFrame(() => {
      const target = document.getElementById(`result-question-${number}`);
      target?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      target?.focus({ preventScroll: true });
    });
  };
  return <section className="exam-card exam-result">
    <div className="exam-heading-row"><h2><CheckCircle2 /> Kết quả bài kiểm tra</h2>
      {result.attempts.length > 1 && <label>Lượt làm <select value={result.number} onChange={(event) => changeAttempt(event.target.value)}>
        {result.attempts.map((number) => <option value={number} key={number}>Lượt {number}</option>)}
      </select></label>}
    </div>
    <div className="exam-result-summary">
      <div className="exam-score-ring" style={{ background: `conic-gradient(#cf1924 ${result.score * 10}%, #eef1f6 0)` }}>
        <p className="exam-score">{result.score.toLocaleString('vi-VN')}<small>/10</small></p>
      </div>
      <div>
        <p className="exam-result-headline">{result.correct}/{result.questions.length} câu đúng</p>
        <dl className="exam-result-counts">{Object.entries(OUTCOMES).map(([key, { label, icon: Icon }]) =>
          <div key={key} className={`exam-count-${key}`}><dt><Icon aria-hidden="true" />{label}</dt><dd>{count(key)}</dd></div>)}</dl>
      </div>
    </div>
    <div className="exam-question-map" role="group" aria-label="Đi đến câu hỏi">{items.map(({ number, outcome }) =>
      <button type="button" key={number} className={`exam-count-${outcome}`} aria-label={`Câu ${number}: ${OUTCOMES[outcome].label}`} onClick={() => jump(number)}>
        {number}<span aria-hidden="true">{OUTCOMES[outcome].mark}</span>
      </button>)}</div>
    <div className="exam-filter" role="group" aria-label="Lọc câu hỏi">{[['all', 'Tất cả'], ...Object.entries(OUTCOMES).map(([key, { label }]) => [key, label])].map(([key, label]) =>
      <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}<span>{count(key)}</span></button>)}</div>
    {shown.length ? <ol className="exam-preview-list">{shown.map(({ question, number }) =>
      <GradedQuestion key={number} id={`result-question-${number}`} number={number} question={question} who="Bạn" />)}</ol>
      : <p className="exam-empty">Không có câu nào trong mục này.</p>}
  </section>;
}

export function StudentExam() {
  const { examId } = useParams();
  const endpoint = `${studentExams}/${encodeURIComponent(examId)}`;
  const [exam, setExam] = useState(null);
  const [attempt, setAttempt] = useState(null);
  const [result, setResult] = useState(null);
  const [index, setIndex] = useState(0);
  const [seconds, setSeconds] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const attemptNumber = attempt?.number;
  const remainingAt = attempt?.remainingAt;

  useEffect(() => {
    const controller = new AbortController();
    examRequest(endpoint, { signal: controller.signal }).then((item) => {
      setExam(item);
      if (item.unread) {
        examRequest(`${endpoint}/read`, { method: 'POST', signal: controller.signal })
          .then(() => window.dispatchEvent(new Event(EXAM_READ_EVENT))).catch(() => {});
      }
    }).catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [endpoint, refresh]);

  useEffect(() => {
    if (remainingAt == null) return undefined;
    const tick = () => setSeconds(Math.max(0, Math.ceil((remainingAt - performance.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [remainingAt]);

  useEffect(() => {
    if (!attemptNumber || remainingAt == null) return undefined;
    const controller = new AbortController();
    let timer;
    const sync = async () => {
      try {
        const item = await examRequest(endpoint, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setExam(item);
        if (item.attempt_number === attemptNumber && item.attempt_deadline) {
          const remaining = Date.parse(item.attempt_deadline) - Date.parse(item.server_now);
          setSeconds(Math.max(0, Math.ceil(remaining / 1000)));
          setAttempt((current) => current?.number === attemptNumber ? { ...current, remainingAt: performance.now() + remaining } : current);
        } else {
          setAttempt((current) => current?.number === attemptNumber ? null : current);
          setNotice('Lượt làm bài đã kết thúc. Những câu đã lưu được ghi nhận.');
        }
      } catch {
        if (!controller.signal.aborted) timer = window.setTimeout(sync, 2000);
      }
    };
    timer = window.setTimeout(sync, Math.min(5000, Math.max(250, remainingAt - performance.now() + 100)));
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [attemptNumber, endpoint, remainingAt]);

  useEffect(() => {
    if (!exam || attemptNumber || exam.status === 'closed') return undefined;
    const boundary = Date.parse(exam.status === 'scheduled' ? exam.opens_at : exam.closes_at) - Date.parse(exam.server_now);
    const timer = window.setTimeout(() => setRefresh((version) => version + 1), Math.min(10000, Math.max(250, boundary + 100)));
    return () => window.clearTimeout(timer);
  }, [exam, attemptNumber]);

  async function run(action) {
    setBusy(true); setError('');
    try { await action(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const start = () => run(async () => {
    const active = await examRequest(`${endpoint}/start`, { method: 'POST' });
    const remaining = Date.parse(active.expires_at) - Date.parse(active.server_now);
    setSeconds(Math.max(0, Math.ceil(remaining / 1000)));
    setAttempt({ ...active, remainingAt: performance.now() + remaining });
    setIndex(0); setNotice('');
  });
  const saveAnswer = (question, choice) => run(async () => {
    await examRequest(`${endpoint}/attempts/${attemptNumber}/answer`, { method: 'PUT', body: { question, choice } });
    setAttempt((current) => {
      if (current?.number !== attemptNumber) return current;
      const answers = { ...current.answers };
      if (choice === null) delete answers[question];
      else answers[question] = choice;
      return { ...current, answers };
    });
  });
  const submit = () => run(async () => {
    await examRequest(`${endpoint}/attempts/${attemptNumber}/submit`, { method: 'POST' });
    setAttempt(null); setNotice('Đã nộp bài kiểm tra.');
    setRefresh((version) => version + 1);
  });
  const viewResult = (number) => run(async () => setResult(await examRequest(`${endpoint}/result${number ? `?attempt=${number}` : ''}`)));

  return <div className="exam-page"><Navbar />
    <main className="exam-shell exam-content exam-student">
      <Link to="/notifications" className="exam-text-link"><ArrowLeft /> Thông báo</Link>
      <h1>{exam?.title || 'Bài kiểm tra'}</h1>
      {error && <p role="alert" className="exam-error">{error} {!exam && <button className="exam-button exam-secondary" type="button" onClick={() => { setError(''); setRefresh(refresh + 1); }}>Thử lại</button>}</p>}
      {notice && <p role="status" className="exam-success">{notice}</p>}
      {!exam && !error && <p role="status" className="exam-card exam-empty">Đang tải bài kiểm tra…</p>}
      {exam && <>
        {exam.status !== 'closed' && <section className="exam-mode" aria-labelledby="exam-mode-title">
          <div><h2 id="exam-mode-title"><LockKeyhole /> Chế độ kiểm tra</h2><ul>
            <li>Đáp án và phản hồi đúng sai được khóa trong lúc làm bài.</li>
            <li>Kết quả mở sau thời gian đóng bài. Các câu đã lưu được chốt khi hết giờ.</li>
            <li>{exam.single_attempt ? 'Bài kiểm tra có một lượt làm.' : 'Bạn có thể làm lại trong khung giờ mở bài.'}</li>
          </ul></div><LockKeyhole aria-hidden="true" className="exam-mode-art" />
        </section>}
        <div className="exam-grid">
          {attempt ? <QuestionRunner key={attempt.number} attempt={attempt} index={index} setIndex={setIndex} seconds={seconds || 0} busy={busy} onAnswer={saveAnswer} onSubmit={submit} />
            : result ? <ResultView result={result} changeAttempt={viewResult} />
              : <section className="exam-card exam-ready">
                <span className="exam-badge exam-published">{statusLabel[exam.status]}</span>
                <h2><ClipboardCheck /> {exam.num_questions} câu hỏi · {exam.duration_minutes} phút</h2>
                {exam.status === 'scheduled' && <p>Bài sẽ mở lúc {examDate(exam.opens_at)}.</p>}
                {exam.status === 'submitted' && <p>Bài làm đã được ghi nhận. Bạn có thể xem kết quả sau {examDate(exam.closes_at)}.</p>}
                {exam.status === 'closed' && !exam.has_attempt && <p>Đã hết thời gian làm bài.</p>}
                {['open', 'in_progress'].includes(exam.status) && <><p>{exam.status === 'in_progress' ? 'Các câu trả lời đã lưu sẽ được giữ khi bạn tiếp tục.' : 'Thời lượng bắt đầu tính khi bạn vào làm và dừng muộn nhất lúc bài đóng.'}</p>
                  <button className="exam-button exam-primary" type="button" disabled={busy} onClick={start}><PlayCircle /> {exam.status === 'in_progress' ? 'Tiếp tục làm bài' : exam.has_attempt ? 'Làm lại' : 'Vào làm bài'}</button></>}
                {exam.status === 'closed' && exam.has_attempt && <button type="button" disabled={busy} className="exam-button exam-primary" onClick={() => viewResult()}><CheckCircle2 /> Xem kết quả</button>}
              </section>}
          <aside className="exam-sidebar">
            <section className="exam-card exam-summary"><h2><Info /> Thông tin bài kiểm tra</h2><ExamFacts exam={exam} /></section>
            {exam.status !== 'closed' && <div className="exam-release"><LockKeyhole /><strong>Kết quả được công bố sau {examDate(exam.closes_at)}</strong></div>}
          </aside>
        </div>
      </>}
    </main>
  </div>;
}
