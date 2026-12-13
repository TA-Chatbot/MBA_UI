import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Activity, AlertTriangle, BarChart3, BookOpen, CalendarDays, CirclePlay, Download,
  Eye, Filter, History, Layers3, Lightbulb, PieChart as PieIcon, Search, Star, Target, Users, X,
} from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import Navbar from './Navbar';
import { API_ENDPOINTS } from '../config/api';
import { ACADEMIC_TERM_HEADER, getEffectiveAcademicTerm, TERM_EVENT } from '../config/academicTerm';
import './AdminPracticeReport.css';

const BASE = '/admin/student-analytics';
const FILTERS = { topic: '', class_name: '', from: '', to: '', status: '', search: '' };
const PAGE_SIZE = 12;
const COLORS = ['#b91c1c', '#ef4444', '#fb8188', '#fecdd3'];
const day = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const dateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const number = (value) => value == null ? '—' : Number(value).toLocaleString('vi-VN');
const chapterLabel = (chapter) => /^\d+$/.test(chapter) ? `Chương ${chapter}` : chapter;

async function request(url, filters, signal) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''));
  const token = localStorage.getItem('access_token');
  const response = await fetch(`${url}?${params}`, {
    headers: { Authorization: `Bearer ${token}`, ...(getEffectiveAcademicTerm() ? { [ACADEMIC_TERM_HEADER]: getEffectiveAcademicTerm() } : {}) }, signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.detail === 'string' ? body.detail : 'Không tải được báo cáo. Vui lòng thử lại.');
  }
  return response.json();
}

function Summary({ summary }) {
  const cards = [
    [CirclePlay, 'Tổng lượt luyện tập', number(summary?.attempts), 'Số bài đã nộp'],
    [Users, 'Sinh viên đã luyện tập', number(summary?.students),
      summary ? `${number(summary.assigned_students)} sinh viên được phân môn` : 'Sinh viên có bài đã nộp'],
    [Star, 'Điểm trung bình', summary?.average_score == null ? '—' : `${number(summary.average_score)}/10`, 'Trung bình trên các bài đã nộp'],
    [Target, 'Tỷ lệ hoàn thành', summary?.completion == null ? '—' : `${number(summary.completion)}%`, 'Tỷ lệ bài trả lời đủ câu'],
  ];
  return <div className="sr-kpis">
    {cards.map(([Icon, label, value, help]) => <article className="sr-card sr-kpi" key={label}>
      <span className="sr-icon"><Icon size={23} aria-hidden="true" /></span>
      <div><p>{label}</p><strong>{value}</strong><small>{help}</small></div>
    </article>)}
  </div>;
}

function FilterField({ icon: Icon, label, children }) {
  return <label><span><Icon size={15} aria-hidden="true" /> {label}</span>{children}</label>;
}

function FilterBar({ filters, setFilters, options, onExport, canExport }) {
  const change = (event) => setFilters({ ...filters, [event.target.name]: event.target.value });
  return <div className="sr-card sr-filters">
    <FilterField icon={Layers3} label="Lớp học">
      <select name="class_name" value={filters.class_name} onChange={change} disabled={!options.classes.length}>
        <option value="">{options.classes.length ? 'Tất cả lớp' : 'Chưa có dữ liệu lớp'}</option>
        {options.classes.map((item) => <option key={item}>{item}</option>)}
      </select>
    </FilterField>
    <FilterField icon={BookOpen} label="Môn học">
      <select name="topic" value={filters.topic} onChange={change}>
        <option value="">Tất cả môn</option>
        {options.topics.map(({ id, name }) => <option key={id} value={id}>{name === id || id === '__unknown__' ? name : `${id} · ${name}`}</option>)}
      </select>
    </FilterField>
    <div className="sr-date-fields">
      <FilterField icon={CalendarDays} label="Từ ngày"><input type="date" name="from" value={filters.from} max={filters.to || undefined} onChange={change} /></FilterField>
      <FilterField icon={CalendarDays} label="Đến ngày"><input type="date" name="to" value={filters.to} min={filters.from || undefined} onChange={change} /></FilterField>
    </div>
    <FilterField icon={Filter} label="Trạng thái">
      <select name="status" value={filters.status} onChange={change}>
        <option value="">Tất cả trạng thái</option><option value="complete">Đã trả lời đủ</option><option value="incomplete">Còn câu bỏ trống</option>
      </select>
    </FilterField>
    <FilterField icon={Search} label="Tìm kiếm sinh viên">
      <input type="search" name="search" value={filters.search} maxLength={150} onChange={change} placeholder="Tên hoặc mã sinh viên…" />
    </FilterField>
    <button type="button" className="sr-primary" onClick={onExport} disabled={!canExport}><Download size={16} /> Xuất báo cáo</button>
  </div>;
}

function Attention({ rows, onSelect }) {
  const flagged = rows.filter((row) => row.average_score < 7 || row.weak_chapters.length)
    .sort((a, b) => a.average_score - b.average_score).slice(0, 5);
  return <aside className="sr-card sr-panel">
    <h2><AlertTriangle /> Sinh viên cần chú ý</h2>
    {flagged.length ? <ul className="sr-attention">{flagged.map((row) => <li key={JSON.stringify([row.username, row.topic])}>
      <button type="button" onClick={() => onSelect(row)}>
        <span className="sr-avatar" aria-hidden="true">{row.name.slice(0, 2).toUpperCase()}</span>
        <span><strong>{row.name}</strong><small>{row.username} · {row.course_name}</small></span>
        <span className="sr-chip">{row.average_score < 7 ? `${number(row.average_score)}/10` : 'Cần ôn'}</span>
      </button>
    </li>)}</ul> : <p className="sr-empty">Chưa có sinh viên cần chú ý trong bộ lọc này.</p>}
  </aside>;
}

function HistoryTable({ rows, page, setPage, onSelect, updated }) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  return <section className="sr-card sr-panel">
    <div className="sr-table-heading">
      <h2><BookOpen /> Lịch sử luyện tập của sinh viên</h2>
      {updated && <small>Cập nhật lúc {dateTime.format(new Date(updated))}</small>}
    </div>
    {rows.length ? <div className="sr-table-scroll" tabIndex={0} role="region" aria-label="Bảng lịch sử luyện tập">
      <table><thead><tr>{['Sinh viên', 'Mã SV', 'Lớp', 'Môn học', 'Số lượt', 'Điểm TB', 'Tỷ lệ đúng', 'Lần gần nhất', 'Chương cần ôn', 'Hành động'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((row) => <tr key={JSON.stringify([row.username, row.topic])}>
          <th scope="row">{row.name}</th><td>{row.username}</td><td>{row.class_name || '—'}</td><td>{row.course_name}</td>
          <td>{number(row.attempts)}</td><td>{number(row.average_score)}/10</td>
          <td><span className="sr-accuracy"><progress max={100} value={row.accuracy} aria-label="Tỷ lệ đúng" /> {number(row.accuracy)}%</span></td>
          <td>{dateTime.format(new Date(row.last_at))}</td>
          <td>{row.weak_chapters.length ? <span className="sr-chip">{row.weak_chapters.map(chapterLabel).join(', ')}</span> : '—'}</td>
          <td><button type="button" className="sr-secondary" onClick={() => onSelect(row)} aria-label={`Xem chi tiết ${row.name} · ${row.course_name}`}><Eye size={14} /> Chi tiết</button></td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="sr-empty">Không có lịch sử luyện tập phù hợp.</p>}
    {pages > 1 && <nav className="sr-pagination" aria-label="Phân trang sinh viên">
      <button className="sr-secondary" disabled={current === 1} onClick={() => setPage(current - 1)}>Trang trước</button>
      <span>{current} / {pages}</span><button className="sr-secondary" disabled={current === pages} onClick={() => setPage(current + 1)}>Trang sau</button>
    </nav>}
  </section>;
}

function ChartPanel({ icon: Icon, title, hasData, className = '', children }) {
  return <section className={`sr-card sr-panel ${className}`}>
    <h2><Icon /> {title}</h2>
    {hasData ? children : <p className="sr-empty">Chưa có dữ liệu.</p>}
  </section>;
}

function MonthlyPractice({ months }) {
  const title = 'Luyện tập theo tháng';
  const maxAttempts = months.reduce((max, month) => Math.max(max, month.attempts), 1);
  return <ChartPanel icon={CalendarDays} title={title} hasData={months.length > 0} className="sr-monthly">
    <div className="sr-stat-scroll" role="region" aria-label={title} tabIndex={0}>
      <table className="sr-stat-table">
        <thead><tr><th scope="col" aria-sort="descending">Tháng</th><th scope="col">Số lượt</th><th scope="col">Sinh viên</th></tr></thead>
        <tbody>{months.map(({ month, attempts, students }) => <tr key={month}>
          <th scope="row">{month.split('-').reverse().join('/')}</th>
          <td><div className="sr-monthly-attempts">
            <span className="sr-monthly-track" aria-hidden="true"><span style={{ width: `${attempts / maxAttempts * 100}%` }} /></span>
            {number(attempts)}
          </div></td>
          <td>{number(students)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </ChartPanel>;
}

function CourseRanking({ courses, metric, icon, title, label }) {
  const ranked = [...courses].sort((a, b) => b[metric] - a[metric]
    || a.name.localeCompare(b.name, 'vi') || a.topic.localeCompare(b.topic));
  return <ChartPanel icon={icon} title={title} hasData={ranked.length > 0}>
    <div className="sr-stat-scroll" role="region" aria-label={title} tabIndex={0}>
      <table className="sr-stat-table">
        <thead><tr><th scope="col">Môn học</th><th scope="col" aria-sort="descending">{label}</th></tr></thead>
        <tbody>{ranked.map((course) => <tr key={course.topic}>
          <th scope="row">{course.name}{course.name !== course.topic && <small>{course.topic}</small>}</th>
          <td>{number(course[metric])}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </ChartPanel>;
}

function Charts({ report }) {
  const weeks = report.weeks.slice(-12).map((item) => ({ ...item, label: day.format(new Date(item.week)) }));
  const groups = report.completion_groups.slice(0, 8);
  const courses = report.course_stats ?? [];
  const bands = report.score_bands;
  const total = report.summary.attempts;
  return <div className="sr-charts">
    <MonthlyPractice months={report.months ?? []} />
    <CourseRanking courses={courses} metric="attempts" icon={BookOpen} title="Môn có nhiều lượt luyện tập nhất" label="Số lượt" />
    <CourseRanking courses={courses} metric="students" icon={Users} title="Môn có nhiều sinh viên luyện tập nhất" label="Sinh viên" />
    <ChartPanel icon={Activity} title="Lượt luyện tập theo tuần" hasData={weeks.length > 0}>
      <div className="sr-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={weeks} margin={{ left: -20, right: 12 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip formatter={(value) => [number(value), 'Số lượt']} /><Area type="monotone" dataKey="attempts" fill="#ffe2e5" stroke="#dc2626" strokeWidth={2} />
      </AreaChart></ResponsiveContainer></div>
      <small className="sr-note">Tối đa 12 tuần gần nhất có lượt làm bài</small>
    </ChartPanel>
    <ChartPanel icon={BarChart3} title={`Tỷ lệ hoàn thành theo ${report.group_by === 'class' ? 'lớp' : 'môn'}`} hasData={groups.length > 0}>
      <div className="sr-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={groups} margin={{ left: -20, right: 12 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="name" tickFormatter={(value) => value.length > 11 ? `${value.slice(0, 10)}…` : value} tick={{ fontSize: 11 }} />
        <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} /><Tooltip formatter={(value) => [`${number(value)}%`, 'Hoàn thành']} />
        <Bar dataKey="completion" fill="#ef4444" radius={[6, 6, 0, 0]} maxBarSize={54} />
      </BarChart></ResponsiveContainer></div>
      <small className="sr-note">Tối đa 8 nhóm có nhiều lượt luyện tập nhất</small>
    </ChartPanel>
    <ChartPanel icon={PieIcon} title="Phân bố mức điểm" hasData={total > 0}>
      <div className="sr-chart"><ResponsiveContainer width="100%" height="100%"><PieChart>
        <Pie data={bands} dataKey="attempts" nameKey="name" innerRadius="55%" outerRadius="86%">
          {bands.map((band, index) => <Cell key={band.name} fill={COLORS[index]} />)}
        </Pie><Tooltip formatter={(value) => [number(value), 'Số lượt']} />
      </PieChart></ResponsiveContainer></div>
      <ul className="sr-legend">{bands.map((band, index) => <li key={band.name}><span aria-hidden="true" style={{ background: COLORS[index] }} />{band.name}: {number(Math.round(band.attempts * 100 / total))}%</li>)}</ul>
    </ChartPanel>
    <ChartPanel icon={Lightbulb} title="Nhận xét nhanh" hasData={total > 0}>
      <ul className="sr-insights">
        <li><strong>{number(report.summary.students)}</strong> sinh viên có bài đã nộp trong bộ lọc.</li>
        <li><strong>{number(report.summary.completion)}%</strong> bài nộp trả lời đủ câu.</li>
        {report.weak_chapters.length ? report.weak_chapters.slice(0, 3).map((item) => <li key={JSON.stringify([item.topic, item.chapter])}>
          <strong>{chapterLabel(item.chapter)}</strong> · {report.topics.find((topic) => topic.id === item.topic)?.name || item.topic}: {number(item.count)} lượt trả lời sai hoặc bỏ trống.
        </li>) : <li>Chưa có lỗi gắn với chương học.</li>}
      </ul>
    </ChartPanel>
  </div>;
}

function StudentDetail({ student, filters, onClose }) {
  const dialog = useRef(null);
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError('');
    request(API_ENDPOINTS.ADMIN_STUDENT_PRACTICE_ATTEMPTS, {
      username: student.username, topic: student.topic, from: filters.from, to: filters.to,
      status: filters.status, skip: page * 10,
    }, controller.signal).then(setData).catch((err) => {
      if (err.name !== 'AbortError') setError(err.message);
    });
    return () => controller.abort();
  }, [student, filters, page]);

  return <dialog className="sr-dialog" ref={dialog} onClose={onClose} aria-labelledby="practice-student-title">
    <div className="sr-dialog-top"><div><h2 id="practice-student-title">{student.name}</h2><p>{student.username} · {student.course_name}</p></div>
      <form method="dialog"><button className="sr-secondary" aria-label="Đóng chi tiết"><X size={20} /></button></form></div>
    {error ? <p role="alert" className="sr-empty">{error}</p> : !data ? <p role="status" className="sr-empty">Đang tải bài làm…</p> : <>
      {!data.attempts.length && <p className="sr-empty">Không tìm thấy bài làm.</p>}
      {data.attempts.map((attempt) => <details key={attempt.id} className="sr-attempt">
        <summary>{dateTime.format(new Date(attempt.timestamp))} · {number(attempt.correct_answers)}/{number(attempt.total_questions)} câu đúng</summary>
        <ol>{attempt.questions.map((question, index) => <li key={index}>
          <strong>{question.question}</strong><p>Đã chọn: {question.user_answer || 'Bỏ trống'}</p>
          {!question.is_correct && <p>Đáp án đúng: {question.correct_answer || '—'}</p>}
        </li>)}</ol>
      </details>)}
      {(page > 0 || data.has_more) && <nav className="sr-pagination" aria-label="Phân trang bài làm">
        <button className="sr-secondary" disabled={!page} onClick={() => setPage(page - 1)}>Trang trước</button><span>{page + 1}</span>
        <button className="sr-secondary" disabled={!data.has_more} onClick={() => setPage(page + 1)}>Trang sau</button>
      </nav>}
    </>}
  </dialog>;
}

function downloadReport(rows) {
  const csvCell = (value) => {
    let cell = String(value ?? '');
    if (/^[\s]*[=+@-]|^[\t\r\n]/.test(cell)) cell = `'${cell}`;
    return `"${cell.replaceAll('"', '""')}"`;
  };
  const lines = [['Sinh viên', 'Mã SV', 'Lớp', 'Môn học', 'Số lượt', 'Điểm TB / 10', 'Tỷ lệ đúng (%)', 'Lần gần nhất', 'Chương cần ôn'],
    ...rows.map((row) => [row.name, row.username, row.class_name, row.course_name, row.attempts, row.average_score, row.accuracy,
      dateTime.format(new Date(row.last_at)), row.weak_chapters.map(chapterLabel).join(', ')])];
  const url = URL.createObjectURL(new Blob(['\uFEFF', lines.map((line) => line.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = 'bao-cao-luyen-tap-sinh-vien.csv'; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminPracticeReport({ statistics = false, embedded = false }) {
  const [filters, setFilters] = useState(FILTERS);
  const [options, setOptions] = useState({ topics: [], classes: [] });
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState(1);
  const [student, setStudent] = useState(null);
  const [termVersion, setTermVersion] = useState(0);
  const loadedAt = useRef(0);

  useEffect(() => {
    if (loadedAt.current && Date.now() - loadedAt.current >= 30000) setRetry((value) => value + 1);
  }, [statistics]);

  useEffect(() => {
    const changeTerm = () => { setReport(null); setFilters(FILTERS); setOptions({ topics: [], classes: [] }); setStudent(null); setPage(1); setError(''); setTermVersion((value) => value + 1); };
    window.addEventListener(TERM_EVENT, changeTerm);
    return () => window.removeEventListener(TERM_EVENT, changeTerm);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      request(API_ENDPOINTS.ADMIN_STUDENT_PRACTICE_REPORT, filters, controller.signal).then((data) => {
        if (controller.signal.aborted) return;
        loadedAt.current = Date.now();
        setReport(data);
        setOptions((previous) => ({
          topics: Array.from(new Map([...previous.topics, ...data.topics].map((topic) => [topic.id, topic])).values()),
          classes: data.classes,
        }));
      }).catch((err) => { if (err.name !== 'AbortError') setError(err.message); });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [filters, retry, termVersion]);

  const Content = embedded ? 'div' : 'main';
  return <div className={`sr-page${embedded ? ' sr-embedded' : ''}`}>
    {!embedded && <Navbar />}
    {!embedded && <header className="sr-hero"><div className="sr-container">
      <div className="sr-back"><Link to="/admin">Quản trị</Link><span aria-hidden="true">›</span> <Link to={BASE}>Quản lý phân tích sinh viên</Link></div>
      <div className="sr-heading"><span className="sr-icon"><Layers3 size={27} /></span><div>
        <h1>{statistics ? 'Phân tích thống kê luyện tập' : 'Quản lý lịch sử luyện tập'}</h1>
        <p>{statistics ? 'Theo dõi xu hướng luyện tập, tỷ lệ hoàn thành và kết quả theo môn.' : 'Theo dõi bài làm, kết quả và những nội dung sinh viên cần ôn.'}</p>
      </div></div>
      <nav className="sr-tabs" aria-label="Phân tích sinh viên">
        <NavLink to="/admin/practice-exams"><History size={18} /> Quản lý lịch sử</NavLink>
        <NavLink to={`${BASE}/statistics`}><BarChart3 size={18} /> Phân tích thống kê</NavLink>
      </nav>
    </div></header>}
    <Content className="sr-container sr-body">
      <Summary summary={report?.summary} />
      <FilterBar filters={filters} setFilters={(next) => { setFilters(next); setReport(null); setError(''); setPage(1); }}
        options={options} onExport={() => downloadReport(report.rows)} canExport={Boolean(report?.rows.length)} />
      {error ? <div role="alert" className="sr-card sr-empty">{error} <button className="sr-secondary" onClick={() => { setError(''); setRetry(retry + 1); }}>Thử lại</button></div>
        : !report ? <p role="status" className="sr-card sr-empty">Đang tải dữ liệu luyện tập…</p>
        : statistics ? <Charts report={report} /> : <div className="sr-history">
          <HistoryTable rows={report.rows} page={page} setPage={setPage} onSelect={setStudent} updated={report.updated_at} />
          <Attention rows={report.rows} onSelect={setStudent} />
        </div>}
    </Content>
    {student && <StudentDetail student={student} filters={filters} onClose={() => setStudent(null)} />}
  </div>;
}
