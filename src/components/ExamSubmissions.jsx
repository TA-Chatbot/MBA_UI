import React, { useEffect, useState } from 'react';
import { examDate, examRequest, teacherExams } from '../services/examsApi';

function MissedQuestionDetail({ examId, student, onClose }) {
  const [attempt, setAttempt] = useState('');
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ username: student.username });
    if (attempt) params.set('attempt', attempt);
    setLoading(true); setError('');
    examRequest(`${teacherExams}/${examId}/submission-detail?${params}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setDetail(data); })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt, examId, student.username]);

  return <section className="exam-student-review" aria-labelledby="exam-student-review-title">
    <div className="exam-heading-row">
      <h3 id="exam-student-review-title" tabIndex={-1}>{student.name} · {student.class_name}</h3>
      <button type="button" className="exam-button exam-secondary" onClick={onClose}>Đóng chi tiết</button>
    </div>
    {detail?.attempts.length > 1 && <label className="exam-field exam-attempt-field">Lượt làm
      <select value={attempt || detail.number} onChange={(event) => setAttempt(event.target.value)}>
        {detail.attempts.map((number) => <option key={number} value={number}>Lượt {number}</option>)}
      </select>
    </label>}
    {loading ? <p role="status" className="exam-muted">Đang tải chi tiết bài làm…</p>
      : error ? <p role="alert" className="exam-error">{error}</p> : detail && <>
        <p className="exam-muted"><strong>{detail.score.toLocaleString('vi-VN')}/10</strong> · {detail.correct}/{detail.total} câu đúng · Nộp {examDate(detail.submitted_at)}</p>
        {detail.missed_questions.length ? <ol className="exam-review" aria-label="Câu trả lời sai và bỏ trống">
          {detail.missed_questions.map((question) => <li key={question.number}>
            <strong>Câu {question.number}. {question.text}</strong>
            <p>{question.answer === null ? 'Sinh viên bỏ trống câu này.' : `Sinh viên chọn: ${question.answer}`}</p>
            <p className="exam-correct">Đáp án đúng: {question.correct_answer}</p>
          </li>)}
        </ol> : <p className="exam-success">Sinh viên trả lời đúng tất cả các câu.</p>}
      </>}
  </section>;
}

export default function ExamSubmissions({ report, refreshing, onRefresh }) {
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const classes = [...new Set(report.students.map((row) => row.class_name))].sort((a, b) => a.localeCompare(b, 'vi'));
  const rows = selectedClass ? report.students.filter((row) => row.class_name === selectedClass) : report.students;

  return <section className="exam-submissions" aria-label="Bảng bài nộp">
    <div className="exam-submission-tools"><div><strong>{rows.filter((row) => row.graded_attempt != null).length} / {rows.length} sinh viên</strong>
      <p className="exam-muted">Đã chốt bài · Điểm của lượt đã chốt gần nhất</p></div>
      <button type="button" className="exam-button exam-secondary" onClick={onRefresh} disabled={refreshing}>Cập nhật bài nộp</button>
    </div>
    {classes.length > 1 && <label className="exam-field exam-attempt-field">Lọc theo lớp
      <select value={selectedClass} onChange={(event) => { setSelectedClass(event.target.value); setSelectedStudent(null); }}>
        <option value="">Tất cả lớp</option>{classes.map((className) => <option key={className}>{className}</option>)}
      </select>
    </label>}
    <div className="exam-table-scroll" tabIndex={0} role="region" aria-label="Danh sách bài nộp">
      {!rows.length && <p className="exam-empty">Chưa có sinh viên trong danh sách nhận bài.</p>}
      <table><thead><tr><th scope="col">Sinh viên</th><th scope="col">Lớp</th><th scope="col">Số lượt</th><th scope="col">Thời gian nộp</th>
        <th scope="col">Điểm / 10</th><th scope="col">Câu sai</th><th scope="col">Bỏ trống</th><th scope="col">Chi tiết</th>
      </tr></thead>
        <tbody>{rows.map((row) => <tr key={row.username}><th scope="row">{row.name}<small>{row.username}</small></th>
          <td>{row.class_name}</td><td>{row.attempts}</td><td>{row.submitted_at ? examDate(row.submitted_at) : row.attempts ? 'Đang làm' : 'Chưa làm'}</td>
          <td>{row.score != null ? row.score.toLocaleString('vi-VN') : '—'}
            {row.graded_attempt != null && row.attempts > 1 && <small>Lượt {row.graded_attempt}</small>}</td><td>{row.wrong_count ?? '—'}</td><td>{row.skipped_count ?? '—'}</td><td>
            {row.graded_attempt != null && <button type="button" className="exam-button exam-secondary" aria-label={`Xem câu sai của ${row.name}`}
              onClick={() => { setSelectedStudent(row); window.requestAnimationFrame(() => document.getElementById('exam-student-review-title')?.focus()); }}>Xem câu sai</button>}
          </td></tr>)}</tbody></table>
    </div>
    {selectedStudent && <MissedQuestionDetail key={selectedStudent.username} examId={report.exam.id} student={selectedStudent} onClose={() => setSelectedStudent(null)} />}
  </section>;
}
