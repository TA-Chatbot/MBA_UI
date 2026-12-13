import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import ExamModal from './ExamModal';
import { examRequest, teacherExams } from '../services/examsApi';
import { getEffectiveAcademicTerm, getLatestAcademicTerm } from '../config/academicTerm';

const toIso = (value) => value ? new Date(`${value}+07:00`).toISOString() : null;

export default function ExamAssignmentPanel({ exam, onCancel, onAssigned }) {
  const [options, setOptions] = useState(null);
  const [classes, setClasses] = useState(exam.classes || []);
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState('');
  const [duration, setDuration] = useState(exam.duration_minutes || 90);
  const [shuffle, setShuffle] = useState(exam.shuffle);
  const [single, setSingle] = useState(exam.single_attempt);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    examRequest(`${teacherExams}/options?topic=${encodeURIComponent(exam.topic)}`, { signal: controller.signal, term: getLatestAcademicTerm() })
      .then(setOptions).catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [exam.topic]);
  const submit = async (event) => {
    event.preventDefault();
    if (!classes.length) { setError('Chọn ít nhất một lớp.'); return; }
    setBusy(true); setError('');
    const term = getEffectiveAcademicTerm();
    try {
      const result = await examRequest(`${teacherExams}/${exam.id}/assign`, { method: 'POST', term,
        body: { request_id: requestId, classes, opens_at: toIso(opens), closes_at: toIso(closes), duration_minutes: Number(duration), shuffle, single_attempt: single } });
      if (term === getEffectiveAcademicTerm()) onAssigned(result);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const change = (setter) => (event) => { setRequestId(crypto.randomUUID()); setter(event); };
  return <ExamModal title="Giao bài cho lớp" subtitle={[exam.title, exam.course_name].filter(Boolean).join(' · ')} onClose={() => { if (!busy) onCancel(); }}>
  <form className="exam-assignment-form" onSubmit={submit} aria-label="Giao bài cho lớp">
    <p className="exam-muted">Thiết lập thời gian và quy định làm bài cho lớp đã chọn trong học kỳ hiện tại.</p>
    <fieldset disabled={busy} className="exam-fieldset">
      <fieldset className="exam-class-field"><legend>Lớp áp dụng</legend>
        {options ? options.classes.length ? options.classes.map((item) => <label className="exam-assignment-class" key={item.id}>
          <input type="checkbox" disabled checked={classes.includes(item.id)} />
          {item.name} · {item.students} sinh viên
        </label>) : <p className="exam-muted">Môn này chưa có sinh viên được phân.</p> : !error && <p role="status">Đang tải lớp…</p>}
      </fieldset>
      <p className="exam-class-note">Lớp được chọn khi tạo bộ đề. Sao chép và chỉnh sửa đề để chọn lớp khác.</p>
      <label className="exam-field">Thời lượng (phút)<input type="number" min="1" max="600" required value={duration} onChange={change((event) => setDuration(event.target.value))} /></label>
      <label className="exam-field">Thời gian mở<input type="datetime-local" required value={opens} onChange={change((event) => setOpens(event.target.value))} /><small>Giờ Việt Nam (UTC+7)</small></label>
      <label className="exam-field">Thời gian đóng<input type="datetime-local" required min={opens} value={closes} onChange={change((event) => setCloses(event.target.value))} /></label>
      <div className="exam-toggles">
        <label><input type="checkbox" role="switch" checked={shuffle} onChange={change((event) => setShuffle(event.target.checked))} /> Xáo trộn câu hỏi</label>
        <label><input type="checkbox" role="switch" checked={single} onChange={change((event) => setSingle(event.target.checked))} /> Giới hạn 1 lần làm bài</label>
      </div>
    </fieldset>
    {error && <p className="exam-error" role="alert">{error}</p>}
    <div className="exam-actions exam-assignment-actions"><button type="button" className="exam-button exam-secondary" disabled={busy} onClick={onCancel}>Hủy</button>
      <button type="submit" className="exam-button exam-primary" disabled={busy || !options || !classes.length}><Send /> {busy ? 'Đang giao bài…' : 'Giao bài cho lớp'}</button></div>
  </form></ExamModal>;
}
