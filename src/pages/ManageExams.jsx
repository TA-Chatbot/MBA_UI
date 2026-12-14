import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BellRing, Clock3, LockKeyhole, Plus, Save, Send, Trash2 } from 'lucide-react';
import ExamDashboard from '../components/ExamDashboard';
import ExamQuestionEditor from '../components/ExamQuestionEditor';
import ExamSubmissions from '../components/ExamSubmissions';
import ExamAssignmentPanel from '../components/ExamAssignmentPanel';
import ExamModal from '../components/ExamModal';
import Navbar from './Navbar';
import { getEffectiveAcademicTerm, getLatestAcademicTerm, TERM_EVENT } from '../config/academicTerm';
import { examRequest, teacherExams } from '../services/examsApi';
import './Exams.css';

const INITIAL = {
  title: '', topic: '', classes: [], opens_at: '', closes_at: '', duration_minutes: 90,
  num_questions: 30, source: 'random', chapters: [], custom_questions: [], shuffle: true, single_attempt: true,
};
const toInput = (value) => value ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 16) : '';
const toIso = (value) => {
  const timestamp = Date.parse(`${value}+07:00`);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
};
const rules = [
  'Ẩn đáp án và phản hồi đúng sai trong lúc làm bài',
  'Khóa điểm và đáp án đúng đến thời điểm đóng bài',
  'Tự chốt các câu đã lưu khi hết thời gian',
];
const classLabel = (value) => value === '__unclassified__' ? 'Lớp chung (chưa phân lớp)' : value;

function ExamScheduleEditor({ exam, onSaved, onCancel }) {
  const [opens, setOpens] = useState(toInput(exam.opens_at));
  const [closes, setCloses] = useState(toInput(exam.closes_at));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async (event) => {
    event.preventDefault();
    setError(''); setSaving(true);
    try {
      const term = getEffectiveAcademicTerm();
      const openingChanged = !exam.opening_locked && opens !== toInput(exam.opens_at);
      const updated = await examRequest(`${teacherExams}/${exam.id}/schedule`, {
        term, method: 'PATCH', body: { opens_at: openingChanged ? toIso(opens) : undefined,
          closes_at: closes === toInput(exam.closes_at) ? exam.closes_at : toIso(closes) },
      });
      if (term === getEffectiveAcademicTerm()) onSaved(updated);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };
  return <form className="exam-card" onSubmit={save} aria-labelledby="edit-exam-schedule-title">
    <h2 id="edit-exam-schedule-title"><Clock3 /> Sửa lịch làm bài</h2>
    <p className="exam-muted">{exam.title} · Giờ Việt Nam (UTC+7)</p>
    <fieldset className="exam-fieldset" disabled={saving}>
      <label className="exam-field">Thời gian mở bài<input autoFocus={!exam.opening_locked} type="datetime-local" value={opens} disabled={exam.opening_locked} required onChange={(event) => setOpens(event.target.value)} /></label>
      <label className="exam-field">Thời gian đóng bài<input autoFocus={exam.opening_locked} type="datetime-local" value={closes} min={opens} required onChange={(event) => setCloses(event.target.value)} /></label>
    </fieldset>
    <p className="exam-muted">{exam.opening_locked ? 'Đã có sinh viên vào làm bài, nên giờ mở đã được khóa.' : 'Bạn có thể chỉnh giờ mở cho đến khi có sinh viên vào làm bài.'} Giờ đóng mới áp dụng ngay, trong giới hạn thời lượng của từng lượt.</p>
    {error && <p role="alert" className="exam-error">{error}</p>}
    <div className="exam-actions">
      <button type="submit" className="exam-button exam-primary" disabled={saving}><Save /> Lưu lịch làm bài</button>
      <button type="button" className="exam-button exam-secondary" disabled={saving} onClick={onCancel}>Hủy</button>
    </div>
  </form>;
}

export default function ManageExams({ admin = false, embedded = false }) {
  const [form, setForm] = useState(INITIAL);
  const [draftId, setDraftId] = useState(null);
  const [editing, setEditing] = useState(false);
  const [courses, setCourses] = useState([]);
  const [exams, setExams] = useState([]);
  const [termVersion, setTermVersion] = useState(0);
  const [options, setOptions] = useState(null);
  const [optionError, setOptionError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const pendingReport = useRef(null);
  const [schedule, setSchedule] = useState(null);
  const [scheduleNotice, setScheduleNotice] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sharing, setSharing] = useState(null);
  const [shareFeedback, setShareFeedback] = useState(null);
  const [shareCandidate, setShareCandidate] = useState(null);
  const [preview, setPreview] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [reviewed, setReviewed] = useState(null);
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const chapters = options?.chapters || [];
  const bankCount = !form.chapters.length ? options?.question_count : chapters.filter(({ value }) => form.chapters.includes(value))
    .reduce((count, chapter) => count + chapter.count, 0);
  const custom = form.source === 'custom';
  const update = (field, value) => { setReviewed(null); setPreview(null); setForm((current) => ({ ...current, [field]: value })); };

  useEffect(() => {
    const onTermChange = () => {
      setEditing(false); setForm(INITIAL); setDraftId(null); setReport(null); setSchedule(null); setPreview(null); setReviewed(null); setAssignment(null); setDeleteCandidate(null); setDeleteError(''); setScheduleNotice(''); setOptionError('');
      pendingReport.current?.abort(); setReportLoading(false); setReportError(''); setShareFeedback(null); setShareCandidate(null);
      setTermVersion((version) => version + 1);
    };
    window.addEventListener(TERM_EVENT, onTermChange);
    return () => {
      pendingReport.current?.abort();
      window.removeEventListener(TERM_EVENT, onTermChange);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    Promise.all([examRequest(`${teacherExams}/options`, { signal: controller.signal }), examRequest(teacherExams, { signal: controller.signal })])
      .then(([config, items]) => { setCourses(config.courses); setExams(items); })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [termVersion]);

  useEffect(() => {
    const controller = new AbortController();
    setOptions(null); setOptionError('');
    if (form.topic) examRequest(`${teacherExams}/options?topic=${encodeURIComponent(form.topic)}`, { signal: controller.signal })
      .then(setOptions).catch((err) => { if (!controller.signal.aborted) setOptionError(err.message); });
    return () => controller.abort();
  }, [form.topic, termVersion]);

  const openEditor = async (item) => {
    if (busy || uploading) return;
    setNotice(''); setError(''); setReviewed(null); setPreview(null);
    if (!item) {
      // Bài mới đang soạn dở được giữ lại; chỉ xóa khi trước đó đang sửa một bản đã lưu.
      if (draftId) { setDraftId(null); setForm(INITIAL); }
      setEditing(true);
      return;
    }
    setBusy(true);
    const term = getEffectiveAcademicTerm();
    try {
      const draft = await examRequest(`${teacherExams}/${item.id}/draft`, { term });
      if (term !== getEffectiveAcademicTerm()) return;
      setDraftId(draft.id);
      setForm({ ...Object.fromEntries(Object.entries(INITIAL).map(([key, fallback]) => [key, draft[key] ?? fallback])),
        opens_at: toInput(draft.opens_at), closes_at: toInput(draft.closes_at) });
      setEditing(true);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const persist = async (mode) => {
    if (busy || uploading) return;
    setError(''); setNotice('');
    if (!form.title.trim()) { document.getElementById('exam-title')?.focus(); setError('Nhập tên bài kiểm tra.'); return; }
    if (mode !== 'draft' && !form.topic) {
      setError('Chọn môn học cho bộ đề.'); return;
    }
    if (mode !== 'draft' && !form.classes.length) { setError('Chọn ít nhất một lớp để tạo bộ đề.'); return; }
    if (mode === 'create' && (!reviewed || reviewed !== JSON.stringify(form))) { setError('Xem bộ đề trước khi tạo.'); return; }
    if ((!custom && (!Number.isInteger(form.num_questions) || form.num_questions < 1 || form.num_questions > 100))
      || !Number.isInteger(form.duration_minutes) || form.duration_minutes < 1 || form.duration_minutes > 600) {
      setError('Nhập số câu từ 1–100 và thời lượng từ 1–600 phút.'); return;
    }
    if (mode !== 'draft' && !custom && options && form.num_questions > bankCount) {
      setError(`Phạm vi đã chọn có ${bankCount} câu hợp lệ.`); return;
    }
    if (mode !== 'draft' && custom && !form.custom_questions.length) { setError('Thêm ít nhất một câu hỏi tự soạn.'); return; }
    const term = getEffectiveAcademicTerm();
    setBusy(true);
    try {
      const saved = await examRequest(draftId ? `${teacherExams}/${draftId}` : teacherExams, {
        term, method: draftId ? 'PUT' : 'POST', body: { ...form, title: form.title.trim(),
          opens_at: toIso(form.opens_at), closes_at: toIso(form.closes_at), num_questions: custom ? Math.max(1, form.custom_questions.length) : form.num_questions },
      });
      if (term !== getEffectiveAcademicTerm()) return;
      setDraftId(saved.id);
      setExams((items) => [saved, ...items.filter(({ id }) => id !== saved.id)]);
      if (mode !== 'draft') {
        const published = await examRequest(`${teacherExams}/${saved.id}/${mode === 'preview' ? 'preview' : 'prepare'}`, { method: 'POST', term });
        if (term !== getEffectiveAcademicTerm()) return;
        setExams((items) => items.map((item) => item.id === published.id ? published : item));
        setPreview(published);
        if (mode === 'preview') { setReviewed(JSON.stringify(form)); setNotice('Đã tải bộ đề để xem trước.'); }
        else { setForm(INITIAL); setDraftId(null); setReviewed(null); setEditing(false); setNotice('Đã tạo bộ đề. Bạn có thể giao bài cho lớp.'); }
      } else setNotice('Đã lưu bản nháp.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const viewReport = async (item, refresh = false) => {
    pendingReport.current?.abort();
    const controller = new AbortController();
    pendingReport.current = controller;
    if (!refresh) setReport(null);
    setReportError(''); setReportLoading(true);
    try {
      const result = await examRequest(`${teacherExams}/${item.id}/submissions`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setReport(result);
    }
    catch (err) { if (!controller.signal.aborted) setReportError(err.message); }
    finally { if (!controller.signal.aborted) setReportLoading(false); }
  };

  const shareExam = async (item) => {
    if (sharing !== null) return;
    const term = getEffectiveAcademicTerm();
    setSharing(item.id); setShareFeedback(null);
    try {
      const result = await examRequest(`${teacherExams}/${item.id}/share`, { method: 'POST', term });
      if (term !== getEffectiveAcademicTerm()) return;
      setShareCandidate(null);
      setExams((items) => items.map((entry) => entry.id === item.id ? result.exam : entry));
      let message = 'Học kỳ này chưa có giảng viên khác dạy cùng môn.';
      if (result.created_count > 0) message = `Đã gửi bản nháp riêng cho ${result.created_count} giảng viên cùng môn.`;
      else if (result.recipient_count > 0) message = `${result.recipient_count} giảng viên cùng môn đã nhận bản nháp của đề này.`;
      setShareFeedback({ message });
    } catch (err) {
      if (term === getEffectiveAcademicTerm()) setShareFeedback({ message: err.message, error: true });
    }
    finally { setSharing(null); }
  };

  const deleteExam = async () => {
    if (!deleteCandidate || deleting) return;
    const item = deleteCandidate;
    const term = getEffectiveAcademicTerm();
    setDeleting(true); setDeleteError('');
    try {
      await examRequest(`${teacherExams}/${item.id}`, { method: 'DELETE', term });
      if (term !== getEffectiveAcademicTerm()) return;
      setExams((items) => items.filter((exam) => exam.id !== item.id));
      if (draftId === item.id) { setDraftId(null); setForm(INITIAL); setReviewed(null); }
      if (preview?.id === item.id) setPreview(null);
      if (schedule?.id === item.id) setSchedule(null);
      if (assignment?.id === item.id) setAssignment(null);
      if (report?.exam.id === item.id) { pendingReport.current?.abort(); setReport(null); }
      if (shareCandidate?.id === item.id) setShareCandidate(null);
      setDeleteCandidate(null);
      setScheduleNotice('Đã xóa bộ đề.');
      examRequest(teacherExams, { term }).then((items) => {
        if (term === getEffectiveAcademicTerm()) setExams(items);
      }).catch(() => {});
    } catch (err) { if (term === getEffectiveAcademicTerm()) setDeleteError(err.message); }
    finally { setDeleting(false); }
  };

  const Content = embedded ? 'div' : 'main';
  return <div className={`exam-page exam-teacher${embedded ? ' exam-embedded' : ''}`}>{!embedded && <Navbar />}
    <Content className="exam-shell exam-content">
      <header className="exam-title-row">
        <div>{embedded ? <h2>Bài kiểm tra</h2> : <h1>Bài kiểm tra</h1>}
          <p>{admin ? 'Quản lý đề kiểm tra, lớp nhận bài và tiến độ làm bài trong học kỳ.' : 'Tạo, giao, theo dõi và chấm điểm các bài kiểm tra cho sinh viên.'}</p></div>
        {editing ? <button type="button" className="exam-button exam-secondary" onClick={() => setEditing(false)}><ArrowLeft /> Danh sách bài kiểm tra</button>
          : <button type="button" className="exam-button exam-primary exam-create" disabled={loading || busy} onClick={() => openEditor(null)}><Plus /> Tạo bài kiểm tra</button>}
      </header>
      {loading ? <p className="exam-card exam-empty" role="status">Đang tải dữ liệu học kỳ…</p> : <>
        {!editing && error && <p role="alert" className="exam-error">{error}</p>}
        {!editing && notice && <p role="status" className="exam-success">{notice}</p>}
        {editing && <div className="exam-grid">
          <form className="exam-card exam-editor" noValidate onSubmit={(event) => { event.preventDefault(); persist('create'); }}>
            <h2><Plus /> {draftId ? 'Chỉnh sửa bản nháp' : 'Tạo bài kiểm tra'}</h2>
            <fieldset disabled={busy || uploading} className="exam-fieldset">
              <label className="exam-field exam-wide">Tên bài kiểm tra <span aria-hidden="true">*</span>
                <input id="exam-title" autoFocus value={form.title} required maxLength={200} onChange={(event) => update('title', event.target.value)} placeholder="Ví dụ: Phân tích web – Giữa kỳ" /></label>
              <label className="exam-field">Môn học <span aria-hidden="true">*</span>
                <select value={form.topic} required onChange={(event) => { setReviewed(null); setPreview(null); setForm({ ...form, topic: event.target.value, classes: [], chapters: [] }); }}>
                  <option value="">Chọn môn học</option>{courses.map((item) => <option key={item.topic} value={item.topic}>{item.topic} · {item.name}</option>)}
                </select>{!courses.length && <small>Học kỳ này chưa có môn học được phân quyền.</small>}</label>
              <fieldset className="exam-class-field"><legend>Lớp áp dụng <span aria-hidden="true">*</span></legend>
                <details className="exam-class-picker" key={form.topic}><summary>{form.classes.length ? `${form.classes.length} lớp đã chọn` : 'Chọn lớp áp dụng'}</summary>
                  <div>{!form.topic ? <p>Chọn môn học trước.</p> : !options ? <p>{optionError || 'Đang tải lớp…'}</p> : !options.classes.length ? <p>Môn này chưa có sinh viên được phân.</p> : options.classes.map((item) => <label key={item.id}>
                    <input type="checkbox" checked={form.classes.includes(item.id)} onChange={(event) => update('classes', event.target.checked ? [...form.classes, item.id] : form.classes.filter((id) => id !== item.id))} />
                    <span>{item.name}</span><small>{item.students} SV</small></label>)}</div></details>
                {form.classes.length > 0 && <p className="exam-class-note">Đã chọn {form.classes.map(classLabel).join(', ')}</p>}
                {options?.classes.some((item) => item.id === '__unclassified__') && <p className="exam-class-note">Sinh viên chưa phân lớp được gom vào lớp chung để giao bài.</p>}
              </fieldset>
              <label className="exam-field">Thời lượng (phút) <span aria-hidden="true">*</span>
                <input type="number" min={1} max={600} value={form.duration_minutes} onChange={(event) => update('duration_minutes', event.target.valueAsNumber || '')} /></label>
              {!custom && <div className="exam-field"><label htmlFor="exam-question-count">Số câu hỏi <span aria-hidden="true">*</span></label>
                <input id="exam-question-count" type="number" min={1} max={100} value={form.num_questions} onChange={(event) => update('num_questions', event.target.valueAsNumber || '')} />
                <div className="exam-presets" role="group" aria-label="Chọn nhanh số câu hỏi">
                  {[10, 20, 30, 50].map((count) => <button type="button" key={count} aria-pressed={form.num_questions === count}
                    onClick={() => update('num_questions', count)} disabled={options && count > bankCount}>{count}</button>)}
                </div>
                {options && <small>{bankCount.toLocaleString('vi-VN')} câu hợp lệ {form.chapters.length ? 'trong các chương đã chọn' : 'trong ngân hàng'}</small>}
              </div>}
              <label className="exam-field">Nguồn câu hỏi <span aria-hidden="true">*</span>
                <select value={form.source} onChange={(event) => { setReviewed(null); setPreview(null); setForm({ ...form, source: event.target.value, num_questions: form.num_questions || INITIAL.num_questions }); }}>
                  <option value="random">Ngẫu nhiên từ ngân hàng</option><option value="ordered">Theo thứ tự ngân hàng</option>
                  <option value="custom">Tự soạn câu hỏi</option>
                </select></label>
              {!custom && <fieldset className="exam-class-field"><legend>Chương trong ngân hàng</legend>
                {chapters.length > 0 ? <details className="exam-class-picker" key={form.topic}>
                  <summary>{form.chapters.length ? `${form.chapters.length} chương đã chọn` : 'Toàn bộ ngân hàng'}</summary>
                  <div>{chapters.map(({ value, label, count }) => <label key={value}>
                    <input type="checkbox" checked={form.chapters.includes(value)} onChange={(event) => update('chapters', event.target.checked
                      ? [...form.chapters, value] : form.chapters.filter((item) => item !== value))} />
                    <span>{label}</span><small>{count} câu</small>
                  </label>)}
                  {form.chapters.length > 0 && <button type="button" className="exam-clear-answer" onClick={() => update('chapters', [])}>Dùng toàn bộ ngân hàng</button>}</div>
                </details> : <p className="exam-class-note">{options ? 'Ngân hàng hiện chưa chia chương cho bộ đề.'
                  : optionError || (form.topic ? 'Đang tải chương…' : 'Chọn môn học để xem chương.')}</p>}
                {options && !chapters.length && form.chapters.length > 0 && <button type="button" className="exam-clear-answer" onClick={() => update('chapters', [])}>Dùng toàn bộ ngân hàng</button>}
              </fieldset>}
              <div className="exam-toggles">
                <label><input type="checkbox" role="switch" checked={form.shuffle} onChange={(event) => update('shuffle', event.target.checked)} /> Xáo trộn câu hỏi</label>
                <label><input type="checkbox" role="switch" checked={form.single_attempt} onChange={(event) => update('single_attempt', event.target.checked)} /> Giới hạn 1 lần làm bài</label>
              </div>
              {custom && <ExamQuestionEditor key={termVersion} questions={form.custom_questions}
                onChange={(questions) => update('custom_questions', questions)} uploading={uploading} setUploading={setUploading} />}
            </fieldset>
            <section className="exam-rules"><h3><LockKeyhole /> Quy định bài kiểm tra</h3>
              <ul>{rules.map((rule) => <li key={rule}><LockKeyhole />{rule}</li>)}</ul>
            </section>
            {error && <p role="alert" className="exam-error">{error}</p>}
            {notice && <p role="status" className="exam-success">{notice}</p>}
            <div className="exam-actions">
              <button type="button" className="exam-button exam-secondary" disabled={busy || uploading} onClick={() => persist('preview')}>Xem bộ đề</button>
              <button type="submit" className="exam-button exam-primary" disabled={busy || uploading || !reviewed}><Send /> Tạo bộ đề</button>
              <button type="button" className="exam-button exam-secondary" disabled={busy || uploading} onClick={() => persist('draft')}><Save /> Lưu nháp</button>
            </div>
          </form>
          <aside className="exam-sidebar"><div className="exam-callout"><BellRing /><p>Sau khi tạo, bạn có thể xem bộ đề và giao cho các lớp với lịch riêng.</p></div></aside>
        </div>}
        {schedule && <ExamScheduleEditor key={schedule.id} exam={schedule} onCancel={() => setSchedule(null)} onSaved={(updated) => {
          setExams((items) => items.map((item) => item.id === updated.id ? updated : item));
          if (report?.exam.id === updated.id) setReport(null);
          setSchedule(null); setScheduleNotice('Đã cập nhật lịch làm bài.');
        }} />}
        {scheduleNotice && <p className="exam-success" role="status">{scheduleNotice}</p>}
        {!editing && <ExamDashboard key={termVersion} exams={exams} admin={admin} onEdit={openEditor} onView={viewReport}
          onDelete={(item) => { setDeleteError(''); setDeleteCandidate(item); }}
          onShare={shareExam} sharing={sharing} shareFeedback={shareFeedback} shareCandidate={shareCandidate} setShareCandidate={setShareCandidate}
          onPreview={async (item) => { try { setPreview(await examRequest(`${teacherExams}/${item.id}/questions`)); } catch (err) { setError(err.message); } }}
          onAssign={(item) => setAssignment(item)}
          onCopy={async (item) => { try {
            const data = await examRequest(`${teacherExams}/${item.id}/questions`);
            setForm({ ...INITIAL, title: data.title, topic: data.topic, source: 'custom', custom_questions: data.questions,
              num_questions: data.questions.length, duration_minutes: data.duration_minutes ?? INITIAL.duration_minutes,
              shuffle: data.shuffle ?? INITIAL.shuffle, single_attempt: data.single_attempt ?? INITIAL.single_attempt });
            setDraftId(null); setReviewed(null); setPreview(null); setNotice('Đã sao chép. Chọn lại lớp và xem bộ đề trước khi tạo.');
            setEditing(true); window.scrollTo({ top: 0, behavior: 'smooth' });
          } catch (err) { setError(err.message); } }}
          onSchedule={(item) => { setSchedule(item); setScheduleNotice(''); }} />}
        {preview && <ExamModal title="Chi tiết bộ đề" subtitle={preview.title} onClose={() => setPreview(null)}>
          <div className="exam-preview-meta"><span>{preview.questions.length} câu hỏi</span>{preview.course_name && <span>{preview.course_name}</span>}</div>
          <ol className="exam-preview-list">{preview.questions.map((question, index) => <li key={index} className="exam-preview-question">
            <div className="exam-preview-question-heading"><span className="exam-preview-number">{index + 1}</span><strong>{question.text}</strong></div>
            <ul className="exam-preview-choices">{question.choices.map((choice, choiceIndex) => <li key={choiceIndex} className={choiceIndex === question.correct ? 'is-correct' : ''}>
              <span className="exam-preview-letter">{String.fromCharCode(65 + choiceIndex)}</span><span>{choice}</span>{choiceIndex === question.correct && <span className="exam-preview-answer">Đáp án đúng</span>}
            </li>)}</ul>
          </li>)}</ol>
        </ExamModal>}
        {assignment && <ExamAssignmentPanel key={assignment.id} exam={assignment} onCancel={() => setAssignment(null)} onAssigned={(item) => {
          const latest = getLatestAcademicTerm();
          if (!latest || latest === getEffectiveAcademicTerm()) setExams((items) => [item, ...items.filter((entry) => entry.id !== item.id).map((entry) => entry.id === assignment.id ? { ...entry, assigned_classes: [...new Set([...(entry.assigned_classes || []), ...item.classes])] } : entry)]);
          setAssignment(null);
          setScheduleNotice(`Đã giao bài cho ${item.student_count.toLocaleString('vi-VN')} sinh viên trong học kỳ hiện tại.`);
        }} />}
        {deleteCandidate && <ExamModal title="Xóa bộ đề?" subtitle={deleteCandidate.title} onClose={() => { if (!deleting) setDeleteCandidate(null); }}>
          <p>{deleteCandidate.status === 'published'
            ? 'Bài kiểm tra này sẽ được gỡ khỏi danh sách của giảng viên và sinh viên sẽ không thể tiếp tục truy cập bài làm.'
            : 'Bộ đề này sẽ được gỡ khỏi danh sách của bạn.'}</p>
          <p className="exam-delete-note">Các bản đề đã sao chép hoặc các lần giao riêng vẫn được giữ lại.</p>
          {deleteError && <p role="alert" className="exam-error">{deleteError}</p>}
          <div className="exam-actions exam-delete-actions">
            <button type="button" className="exam-button exam-secondary" disabled={deleting} onClick={() => setDeleteCandidate(null)}>Hủy</button>
            <button type="button" className="exam-button exam-primary" disabled={deleting} onClick={deleteExam}><Trash2 /> {deleting ? 'Đang xóa…' : 'Xác nhận xóa'}</button>
          </div>
        </ExamModal>}
        {reportLoading && <p role="status" className="exam-card">Đang tải danh sách bài nộp…</p>}
        {reportError && !report && <p role="alert" className="exam-error">{reportError}</p>}
        {report && <ExamModal title="Bài nộp của sinh viên" subtitle={report.exam.title} wide onClose={() => {
          pendingReport.current?.abort(); setReport(null); setReportLoading(false); setReportError('');
        }}>{reportError && <p role="alert" className="exam-error">{reportError}</p>}<ExamSubmissions key={report.exam.id} report={report} refreshing={reportLoading} onRefresh={() => viewReport(report.exam, true)} /></ExamModal>}
      </>}
    </Content>
  </div>;
}
