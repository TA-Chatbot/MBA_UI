import React, { useEffect, useRef, useState } from 'react';
import { ClipboardList, Download, Plus, Trash2, Upload } from 'lucide-react';
import { examRequest, teacherExams } from '../services/examsApi';

const MAX_QUESTIONS = 100;
const LETTERS = ['A', 'B', 'C', 'D'];

export default function ExamQuestionEditor({ questions, onChange, uploading, setUploading }) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const uploadRequest = useRef(null);
  useEffect(() => () => uploadRequest.current?.abort(), []);

  const upload = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const controller = new AbortController();
    uploadRequest.current = controller;
    setError(''); setMessage(''); setUploading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const result = await examRequest(`${teacherExams}/questions/upload`, { method: 'POST', body, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (questions.length + result.questions.length > MAX_QUESTIONS) throw new Error('Một đề có tối đa 100 câu hỏi.');
      onChange([...questions, ...result.questions]);
      setMessage(`Đã thêm ${result.questions.length} câu hỏi từ tệp Excel.`);
    } catch (err) { if (!controller.signal.aborted) setError(err.message); }
    finally { setUploading(false); }
  };

  const download = async () => {
    setError('');
    try {
      const blob = await examRequest(`${teacherExams}/questions/template`, { download: true });
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href; link.download = 'mau-cau-hoi-kiem-tra.xlsx'; link.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (err) { setError(err.message); }
  };

  const updateQuestion = (position, item) => onChange(questions.map((question, index) => index === position ? item : question));

  return <section className="exam-wide exam-question-editor" aria-labelledby="exam-custom-title">
    <div className="exam-heading-row"><h3 id="exam-custom-title"><ClipboardList size={19} /> Bộ câu hỏi tự soạn</h3><span className="exam-badge">{questions.length} câu</span></div>
    <div className="exam-actions">
      <label className={`exam-button exam-secondary exam-upload ${uploading ? 'exam-upload-busy' : ''}`}>
        <Upload aria-hidden="true" /> {uploading ? 'Đang đọc tệp…' : 'Tải tệp Excel lên'}
        <input type="file" accept=".xls,.xlsx" onChange={upload} disabled={uploading} />
      </label>
      <button type="button" className="exam-button exam-secondary" onClick={download}><Download /> Tải tệp mẫu</button>
      <button type="button" className="exam-button exam-secondary" disabled={uploading || questions.length >= MAX_QUESTIONS}
        onClick={() => onChange([...questions, { text: '', choices: ['', '', '', ''], correct: null }])}><Plus /> Thêm câu hỏi bằng tay</button>
    </div>
    <p className="exam-muted exam-upload-hint">Tệp .xlsx hoặc .xls, tối đa 5 MB. Các cột bắt buộc là <code>question</code>, <code>choice_a</code>, <code>choice_b</code> và <code>correct_answer</code> (A–D). Thêm <code>choice_c</code>, <code>choice_d</code> nếu cần. Bộ đề tự soạn không chia chương.</p>
    {message && <p role="status" className="exam-success">{message}</p>}
    {error && <p role="alert" className="exam-error">{error}</p>}
    {questions.map((item, index) => <fieldset className="exam-custom-question" key={index} disabled={uploading}>
      <legend>Câu {index + 1}</legend>
      <div className="exam-custom-prompt">
        <label className="exam-field">Nội dung câu hỏi
          <textarea value={item.text} rows={2} maxLength={4000} onChange={(event) => updateQuestion(index, { ...item, text: event.target.value })} />
        </label>
        <button type="button" aria-label={`Xóa câu ${index + 1}`} className="exam-button exam-secondary" onClick={() => onChange(questions.filter((_, position) => position !== index))}><Trash2 aria-hidden="true" /></button>
      </div>
      <div className="exam-custom-choices" role="group" aria-label={`Lựa chọn và đáp án đúng câu ${index + 1}`}>
        {LETTERS.map((letter, choice) => <div key={letter} className="exam-custom-choice">
          <label className="exam-field">Lựa chọn {letter}
            <input value={item.choices[choice] || ''} maxLength={1000} onChange={(event) => {
              const choices = LETTERS.map((_, position) => position === choice ? event.target.value : item.choices[position] || '');
              updateQuestion(index, { ...item, choices });
            }} />
          </label>
          <label className="exam-correct-control"><input type="radio" name={`exam-correct-${index}`} checked={item.correct === choice}
            onChange={() => updateQuestion(index, { ...item, correct: choice })} aria-label={`Chọn ${letter} là đáp án đúng câu ${index + 1}`} /> Đúng</label>
        </div>)}
      </div>
    </fieldset>)}
  </section>;
}
