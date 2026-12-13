import React, { useEffect, useMemo, useState } from 'react';
import { Activity, BookOpen, ClipboardCheck, GraduationCap, Search, Users } from 'lucide-react';
import ExamModal from '../components/ExamModal';
import { API_ENDPOINTS } from '../config/api';
import { getEffectiveAcademicTerm, TERM_EVENT } from '../config/academicTerm';
import { examDate, examRequest } from '../services/examsApi';
import './Exams.css';

const labels = { teacher: 'Giảng viên', student: 'Sinh viên' };
const fmt = (n) => n.toLocaleString('vi-VN');

export default function AdminExamUsage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [role, setRole] = useState('all');
  const [topic, setTopic] = useState('');
  const [className, setClassName] = useState('');
  const [period, setPeriod] = useState('all');
  const [activity, setActivity] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    const update = () => { setTopic(''); setClassName(''); setPage(1); setRevision((n) => n + 1); };
    window.addEventListener(TERM_EVENT, update);
    return () => window.removeEventListener(TERM_EVENT, update);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(''); setDetail(null);
    examRequest(API_ENDPOINTS.ADMIN_EXAMS_USAGE, { signal: controller.signal, term: getEffectiveAcademicTerm() })
      .then(setData).catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [revision]);

  const events = data?.events || [];
  const topics = useMemo(() => [...new Map(events.filter((e) => e.topic).map((e) => [e.topic, e.course_name])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi')), [data]);
  const classes = useMemo(() => [...new Set(events.flatMap((e) => e.classes || []))].sort((a, b) => a.localeCompare(b, 'vi')), [data]);
  const report = useMemo(() => {
    const cutoff = period === 'all' ? 0 : Date.now() - Number(period) * 86400000;
    const filtered = events.filter((e) => (!topic || e.topic === topic) && (!className || e.classes?.includes(className)) && Date.parse(e.at) >= cutoff);
    const byUser = new Map();
    for (const event of filtered) {
      const key = `${event.role}:${event.username}`;
      if (!byUser.has(key)) byUser.set(key, { ...event, events: [], topics: new Set(), classes: new Set() });
      const row = byUser.get(key);
      row.events.push(event); if (event.topic) row.topics.add(event.topic);
      (event.classes || []).forEach((item) => row.classes.add(item));
      if (Date.parse(event.at) > Date.parse(row.at)) row.at = event.at;
    }
    const allUsers = [...byUser.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const teachers = allUsers.filter((item) => item.role === 'teacher');
    const students = allUsers.filter((item) => item.role === 'student');
    const ranking = new Map();
    for (const event of filtered) {
      if (!event.topic) continue;
      if (!ranking.has(event.topic)) ranking.set(event.topic, { topic: event.topic, name: event.course_name, users: new Set() });
      ranking.get(event.topic).users.add(`${event.role}:${event.username}`);
    }
    const courses = [...ranking.values()].sort((a, b) => b.users.size - a.users.size || a.name.localeCompare(b.name, 'vi'));
    const needle = search.trim().toLocaleLowerCase('vi');
    const rows = allUsers.filter((row) => (role === 'all' || role === 'course' || row.role === role) && (!needle || `${row.name} ${row.username}`.toLocaleLowerCase('vi').includes(needle)) && (!activity || (activity === 'recent') === (Date.parse(row.at) >= Date.now() - 30 * 86400000)));
    return { filtered, teachers, students, allUsers, courses, rows };
  }, [data, topic, className, period, role, search, activity]);
  const change = (setter) => (event) => { setter(event.target.value); setPage(1); };
  const pages = Math.max(1, Math.ceil(report.rows.length / 10));
  const current = Math.min(page, pages);
  const percent = report.allUsers.length ? Math.round(report.students.length / report.allUsers.length * 100) : 0;
  const ranked = (items) => [...items].sort((a, b) => b.events.length - a.events.length || a.name.localeCompare(b.name, 'vi')).slice(0, 3);

  if (error) return <div className="aeu-message" role="alert">{error} <button type="button" onClick={() => setRevision((n) => n + 1)}>Thử lại</button></div>;
  if (!data) return <p className="aeu-message" role="status">Đang tải thống kê bài kiểm tra…</p>;
  return <div className="aeu">
    <div className="aeu-kpis">{[
      [Users, 'Tổng người dùng', report.allUsers.length, 'Giảng viên và sinh viên có hoạt động'],
      [GraduationCap, 'Giảng viên sử dụng', report.teachers.length, 'Đã tạo bộ đề'],
      [Users, 'Sinh viên sử dụng', report.students.length, 'Đã bắt đầu làm bài'],
      [BookOpen, 'Môn học sử dụng', report.courses.length, 'Môn có hoạt động'],
      [ClipboardCheck, 'Bộ đề đã tạo', report.filtered.filter((e) => e.role === 'teacher').length, 'Không tính lặp lần giao'],
    ].map(([Icon, title, value, help]) => <article className="aeu-card aeu-kpi" key={title}><span className="aeu-icon"><Icon aria-hidden="true" /></span><div><p>{title}</p><strong>{fmt(value)}</strong><small>{help}</small></div></article>)}</div>
    <div className="aeu-layout"><section className="aeu-card aeu-main">
      <nav className="aeu-tabs" aria-label="Lọc vai trò">{[['all', 'Tổng quan'], ['teacher', 'Giảng viên'], ['student', 'Sinh viên'], ['course', 'Môn học']].map(([value, name]) => <button type="button" key={value} aria-pressed={role === value} onClick={() => { setRole(value); setPage(1); }}>{name}</button>)}</nav>
      <div className="aeu-filters">
        <label>Lớp<select value={className} onChange={change(setClassName)}><option value="">Tất cả lớp</option>{classes.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Môn học<select value={topic} onChange={change(setTopic)}><option value="">Tất cả môn</option>{topics.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>Khoảng thời gian<select value={period} onChange={change(setPeriod)}><option value="all">Toàn bộ học kỳ</option><option value="30">30 ngày gần đây</option><option value="90">90 ngày gần đây</option></select></label>
        <label>Trạng thái hoạt động<select value={activity} onChange={change(setActivity)}><option value="">Tất cả trạng thái</option><option value="recent">Hoạt động trong 30 ngày</option><option value="older">Không hoạt động trong 30 ngày</option></select></label>
        <label>Tìm người dùng<div className="aeu-search"><Search aria-hidden="true" /><input type="search" value={search} onChange={change(setSearch)} placeholder="Tên hoặc mã người dùng" /></div></label>
      </div>
      <h3><Users aria-hidden="true" /> {role === 'course' ? 'Danh sách môn học' : 'Danh sách người dùng'}</h3>
      {role === 'course' ? (report.courses.length ? <div className="aeu-table-wrap" role="region" aria-label="Danh sách môn học" tabIndex={0}><table><thead><tr><th>Môn học</th><th>Người sử dụng</th><th>Bộ đề đã tạo</th><th>Lượt tham gia</th></tr></thead><tbody>{report.courses.map((course) => <tr key={course.topic}><th scope="row">{course.name}</th><td>{fmt(course.users.size)}</td><td>{fmt(report.filtered.filter((event) => event.topic === course.topic && event.role === 'teacher').length)}</td><td>{fmt(report.filtered.filter((event) => event.topic === course.topic && event.role === 'student').length)}</td></tr>)}</tbody></table></div> : <p className="aeu-empty">Không có môn học phù hợp với bộ lọc.</p>) : report.rows.length ? <div className="aeu-table-wrap" role="region" aria-label="Danh sách người dùng bài kiểm tra" tabIndex={0}><table><thead><tr><th>Họ tên</th><th>Mã người dùng</th><th>Vai trò</th><th>Lớp</th><th>Môn sử dụng</th><th>Bộ đề / lượt tham gia</th><th>Hoạt động gần nhất</th><th>Trạng thái</th><th>Hành động</th></tr></thead><tbody>
        {report.rows.slice((current - 1) * 10, current * 10).map((row) => <tr key={`${row.role}:${row.username}`}><th scope="row">{row.name}</th><td>{row.username}</td><td><span className={`aeu-role ${row.role}`}>{labels[row.role]}</span></td><td>{[...row.classes].join(', ') || '—'}</td><td>{fmt(row.topics.size)} môn</td><td>{fmt(row.events.length)} {row.role === 'teacher' ? 'bộ đề' : 'lượt tham gia'}</td><td>{examDate(row.at)}</td><td><span className="aeu-status">{Date.parse(row.at) >= Date.now() - 30 * 86400000 ? 'Hoạt động gần đây' : 'Trên 30 ngày'}</span></td><td><button className="aeu-button" type="button" onClick={() => setDetail(row)}>Xem chi tiết</button></td></tr>)}
      </tbody></table></div> : <p className="aeu-empty">Không có hoạt động phù hợp với bộ lọc.</p>}
      {role !== 'course' && pages > 1 && <nav className="aeu-pagination" aria-label="Phân trang người dùng"><button className="aeu-button" type="button" disabled={current === 1} onClick={() => setPage(current - 1)}>Trang trước</button><span>{current} / {pages}</span><button className="aeu-button" type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>Trang sau</button></nav>}
    </section>
    <aside className="aeu-side"><section className="aeu-card aeu-panel"><h3><Activity /> Cơ cấu người dùng</h3><div className="aeu-structure"><div className="aeu-donut" style={{ background: `conic-gradient(#ee3947 0 ${100 - percent}%, #fac2cc ${100 - percent}% 100%)` }}><div><strong>{fmt(report.allUsers.length)}</strong><small>người dùng</small></div></div><p>Giảng viên: <strong>{fmt(report.teachers.length)}</strong><br />Sinh viên: <strong>{fmt(report.students.length)}</strong></p></div></section>
      <section className="aeu-card aeu-panel"><h3><BookOpen /> Môn học sử dụng nhiều nhất</h3>{report.courses.length ? <ol className="aeu-rank">{report.courses.slice(0, 5).map((course, index) => <li key={course.topic}><span>{index + 1}</span><strong>{course.name}</strong><small>{fmt(course.users.size)} người</small></li>)}</ol> : <p className="aeu-empty">Chưa có dữ liệu.</p>}</section>
      <section className="aeu-card aeu-panel"><h3><Activity /> Nhận xét nhanh</h3>{report.allUsers.length ? <div className="aeu-insights"><p>Sinh viên chiếm <strong>{percent}%</strong> số người dùng có hoạt động.</p>{report.courses[0] && <p><strong>{report.courses[0].name}</strong> có nhiều người sử dụng nhất: {fmt(report.courses[0].users.size)} người.</p>}</div> : <p className="aeu-empty">Chưa có dữ liệu.</p>}</section>
      {[['Giảng viên nổi bật', report.teachers, 'bộ đề'], ['Sinh viên hoạt động cao', report.students, 'lượt']].map(([title, users, unit]) => <section className="aeu-card aeu-panel" key={title}><h3><Users /> {title}</h3>{users.length ? <ol className="aeu-rank">{ranked(users).map((row, index) => <li key={row.username}><span>{index + 1}</span><strong>{row.name}</strong><small>{fmt(row.events.length)} {unit}</small></li>)}</ol> : <p className="aeu-empty">Chưa có dữ liệu.</p>}</section>)}
    </aside></div>
    {detail && <ExamModal title={`Hoạt động của ${detail.name}`} subtitle={`${detail.username} · ${labels[detail.role]}`} onClose={() => setDetail(null)}><ul className="aeu-detail">{[...detail.events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map((event, i) => <li key={`${event.exam_id}-${i}`}><strong>{event.title}</strong><span>{event.course_name} · {examDate(event.at)}</span><small>{event.role === 'teacher' ? 'Tạo bộ đề' : 'Bắt đầu làm bài'}</small></li>)}</ul></ExamModal>}
  </div>;
}
