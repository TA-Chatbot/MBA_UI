import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { examDate, examRequest, teacherExams } from '../services/examsApi';
import ExamModal from './ExamModal';
import GradedQuestion from './GradedQuestion';
import { downloadXlsx } from '../utils/excelExport';

function StudentPaper({ examId, student, onClose }) {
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

  return <ExamModal title={`Bài làm của ${student.name}`} subtitle={student.class_name} onClose={onClose}>
    {detail?.attempts.length > 1 && <label className="exam-field exam-attempt-field">Lượt làm
      <select value={attempt || detail.number} onChange={(event) => setAttempt(event.target.value)}>
        {detail.attempts.map((number) => <option key={number} value={number}>Lượt {number}</option>)}
      </select>
    </label>}
    {loading ? <p role="status" className="exam-muted">Đang tải chi tiết bài làm…</p>
      : error ? <p role="alert" className="exam-error">{error}</p> : detail && <>
        <p className="exam-preview-meta"><span>{detail.score.toLocaleString('vi-VN')}/10</span><span>{detail.correct}/{detail.total} câu đúng</span><span>Nộp {examDate(detail.submitted_at)}</span></p>
        {detail.questions ? <ol className="exam-preview-list">{detail.questions.map((question, index) =>
          <GradedQuestion key={index} number={index + 1} question={question} who="Sinh viên" />)}</ol>
          // Backend bản cũ chỉ trả về câu sai và câu bỏ trống.
          : detail.missed_questions.length ? <ol className="exam-review" aria-label="Câu trả lời sai và bỏ trống">
            {detail.missed_questions.map((question) => <li key={question.number}>
              <strong>Câu {question.number}. {question.text}</strong>
              <p>{question.answer === null ? 'Sinh viên bỏ trống câu này.' : `Sinh viên chọn: ${question.answer}`}</p>
              <p className="exam-correct">Đáp án đúng: {question.correct_answer}</p>
            </li>)}
          </ol> : <p className="exam-success">Sinh viên trả lời đúng tất cả các câu.</p>}
      </>}
  </ExamModal>;
}

export default function ExamSubmissions({ report, refreshing, onRefresh }) {
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const classes = [...new Set(report.students.map((row) => row.class_name))].sort((a, b) => a.localeCompare(b, 'vi'));
  // Đã nộp trước, rồi đang làm, cuối cùng là chưa làm; trong mỗi nhóm giữ nguyên thứ tự.
  const rank = (row) => row.submitted_at ? 0 : row.attempts ? 1 : 2;
  const rows = report.students.filter((row) => !selectedClass || row.class_name === selectedClass).sort((a, b) => rank(a) - rank(b));

  const [exportError, setExportError] = useState('');
  // Xuất đúng danh sách đang hiển thị: cùng bộ lọc lớp và cùng thứ tự.
  const exportExcel = async () => {
    setExportError('');
    const title = report.exam.title || 'Bài kiểm tra';
    try {
      await downloadXlsx({
        filename: `bai-nop-${title.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80)}.xlsx`,
        sheetName: 'Bài nộp',
        titleRows: [title, selectedClass ? `Lớp: ${selectedClass}` : 'Tất cả lớp'],
        headers: ['STT', 'Họ tên', 'Tài khoản', 'Lớp', 'Số lượt', 'Trạng thái', 'Thời gian nộp', 'Điểm / 10', 'Câu sai', 'Bỏ trống'],
        rows: rows.map((row, index) => [index + 1, row.name, row.username, row.class_name, row.attempts,
          row.submitted_at ? 'Đã nộp' : row.attempts ? 'Đang làm' : 'Chưa làm', row.submitted_at ? examDate(row.submitted_at) : '',
          row.score, row.wrong_count, row.skipped_count]),
        colWidths: [6, 28, 18, 16, 9, 12, 20, 10, 10, 10],
        centerCols: [0, 4, 7, 8, 9],
      });
    } catch {
      setExportError('Không xuất được tệp Excel. Vui lòng thử lại.');
    }
  };

  return <section className="exam-submissions" aria-label="Bảng bài nộp">
    <div className="exam-submission-tools"><div><strong>{rows.filter((row) => row.graded_attempt != null).length} / {rows.length} sinh viên</strong>
      <p className="exam-muted">Đã chốt bài · Điểm của lượt đã chốt gần nhất</p></div>
      <div className="exam-card-actions">
        <button type="button" className="exam-button exam-secondary" onClick={exportExcel} disabled={!rows.length}><Download aria-hidden="true" /> Xuất Excel</button>
        <button type="button" className="exam-button exam-secondary" onClick={onRefresh} disabled={refreshing}>Cập nhật bài nộp</button>
      </div>
    </div>
    {exportError && <p role="alert" className="exam-error">{exportError}</p>}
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
            {row.graded_attempt != null && <button type="button" className="exam-button exam-secondary" aria-label={`Xem bài làm của ${row.name}`}
              onClick={() => setSelectedStudent(row)}>Xem bài làm</button>}
          </td></tr>)}</tbody></table>
    </div>
    {selectedStudent && <StudentPaper key={selectedStudent.username} examId={report.exam.id} student={selectedStudent} onClose={() => setSelectedStudent(null)} />}
  </section>;
}
