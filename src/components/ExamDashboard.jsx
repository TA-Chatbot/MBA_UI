import React, { useState } from 'react';
import {
  ArrowLeft, ArrowRight, BarChart3, Clock3, Copy, Eye, Pencil, RotateCcw, Search, Send, Share2, Trash2,
} from 'lucide-react';
import ExamModal from './ExamModal';

const PAGE_SIZE = 5;
const STATUS = {
  ongoing: { label: 'Đang diễn ra', tone: 'live' },
  upcoming: { label: 'Sắp diễn ra', tone: 'soon' },
  ended: { label: 'Đã hoàn thành', tone: 'done' },
  draft: { label: 'Nháp', tone: 'draft' },
  prepared: { label: 'Bộ đề đã tạo', tone: 'ready' },
};
const TABS = [['all', 'Tất cả'], ['ongoing', 'Đang diễn ra'], ['ended', 'Đã kết thúc'], ['draft', 'Nháp']];

const fromSource = (row, source) => source === 'all' || Boolean(row.item.shared_by) === (source === 'shared');
const classLabel = (value) => value === '__unclassified__' ? 'Lớp chung (chưa phân lớp)' : value;
const shortClass = (value) => value === '__unclassified__' ? 'Lớp chung' : value;
const dateTime = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh',
});
const formatDate = (value) => value ? dateTime.format(new Date(value)).replace(',', '') : '—';
const number = (value) => value.toLocaleString('vi-VN');
const percent = (value, total) => `${(total ? value * 100 / total : 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
const courseOf = (item) => item.course_name && item.course_name !== item.topic ? `${item.topic} - ${item.course_name}` : item.topic || 'Chưa chọn môn';
const sum = (items, key) => items.reduce((total, item) => total + (item[key] || 0), 0);
const statusOf = (published, now) => {
  const open = published.filter((entry) => !(entry.closes_at && Date.parse(entry.closes_at) <= now));
  if (!open.length) return 'ended';
  return open.some((entry) => !(entry.opens_at && Date.parse(entry.opens_at) > now)) ? 'ongoing' : 'upcoming';
};

// Một dòng = một bộ đề; các lần giao riêng được gộp vào bộ đề gốc.
function toRows(exams, now) {
  const ids = new Set(exams.map((item) => item.id));
  const isChild = (item) => item.assignment_of && item.status === 'published' && ids.has(item.assignment_of);
  return exams.filter((item) => !isChild(item)).map((item) => {
    const children = exams.filter((child) => isChild(child) && child.assignment_of === item.id);
    const published = item.status === 'published' ? [item] : children;
    const status = published.length ? statusOf(published, now) : item.prepared ? 'prepared' : 'draft';
    const classes = [...new Set([...(item.classes || []), ...(item.assigned_classes || []), ...published.flatMap((entry) => entry.classes || [])])];
    const counted = published.length > 0 && published.every((entry) => entry.completed_count != null);
    return {
      item, status, classes, published,
      single: item.status === 'published' ? item : children.length === 1 ? children[0] : null,
      deliveries: children.length > 1 ? children : [],
      students: sum(published, 'student_count'),
      joined: counted ? sum(published, 'completed_count') + sum(published, 'in_progress_count') : null,
    };
  });
}

function activities(exams, now) {
  const events = [];
  for (const item of exams) {
    const add = (at, label, tone) => at && events.push({ key: `${item.id}-${label}`, at: Date.parse(at), label, tone, title: item.title });
    if (!item.assignment_of) add(item.created_at, 'Tạo bài kiểm tra', 'draft');
    if (item.status === 'published') {
      add(item.published_at, 'Bắt đầu giao bài kiểm tra', 'live');
      if (Date.parse(item.closes_at) <= now) add(item.closes_at, 'Đã hoàn thành bài kiểm tra', 'done');
    }
    add(item.shared_at, 'Chia sẻ đề kiểm tra', 'soon');
  }
  return events.filter((event) => event.at <= now).sort((a, b) => b.at - a.at);
}

function ago(at, now) {
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)} phút trước`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} giờ trước`;
  return `${Math.floor(minutes / 1440)} ngày trước`;
}

const monthOf = (value) => { const date = new Date(value); return date.getFullYear() * 12 + date.getMonth(); };

function IconButton({ label, icon: Icon, className = '', ...props }) {
  return <button type="button" className={`exam-icon-button ${className}`} aria-label={label} title={label} {...props}><Icon aria-hidden="true" /></button>;
}

function Status({ value }) {
  const { label, tone } = STATUS[value];
  return <span className={`exam-status tone-${tone}`}>{label}</span>;
}

function Participation({ joined, total }) {
  return <>
    <span>{joined ?? '—'} / {total}</span>
    <i className="exam-meter" aria-hidden="true"><i style={{ width: `${total && joined != null ? Math.min(100, joined * 100 / total) : 0}%` }} /></i>
  </>;
}

export default function ExamDashboard({ exams, admin, onEdit, onView, onSchedule, onShare, sharing, shareFeedback, shareCandidate, setShareCandidate, onPreview, onAssign, onCopy, onDelete }) {
  const [source, setSource] = useState('all');
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [course, setCourse] = useState('');
  const [className, setClassName] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [allActivity, setAllActivity] = useState(false);
  const now = Date.now();
  const rows = toRows(exams, now);

  const published = exams.filter((item) => item.status === 'published');
  const total = sum(published, 'student_count');
  const counted = published.every((item) => item.completed_count != null);
  const completed = sum(published, 'completed_count');
  const inProgress = sum(published, 'in_progress_count');
  const count = (value) => counted ? number(value) : '—';
  const share = (value) => counted ? `(${percent(value, total)})` : null;
  const thisMonth = rows.filter(({ item }) => item.created_at && monthOf(item.created_at) === monthOf(now)).length;
  const lastMonth = rows.filter(({ item }) => item.created_at && monthOf(item.created_at) === monthOf(now) - 1).length;
  const change = lastMonth ? Math.round((thisMonth - lastMonth) * 100 / lastMonth) : null;

  const courseOptions = [...new Map(rows.filter(({ item }) => item.topic).map(({ item }) => [item.topic, courseOf(item)]))];
  const classOptions = [...new Set(rows.flatMap((row) => row.classes))];
  const needle = search.trim().toLocaleLowerCase('vi');
  const sourced = rows.filter((row) => fromSource(row, source));
  const filtered = sourced.filter((row) => (tab === 'all' || row.status === tab || (tab === 'draft' && row.status === 'prepared'))
    && (!status || row.status === status) && (!course || row.item.topic === course) && (!className || row.classes.includes(className))
    && (!needle || row.item.title.toLocaleLowerCase('vi').includes(needle)));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const filter = (setter) => (value) => { setter(value); setPage(1); };
  const tabCount = (key) => sourced.filter((row) => key === 'all' || row.status === key || (key === 'draft' && row.status === 'prepared')).length;
  const pageNumbers = Array.from({ length: pages }, (_, index) => index + 1).filter((value) => Math.abs(value - current) < 3);

  const byCourse = [...rows.reduce((map, { item }) => map.set(item.topic || 'Chưa chọn môn', (map.get(item.topic || 'Chưa chọn môn') || 0) + 1), new Map())]
    .sort((a, b) => b[1] - a[1]);
  const slices = byCourse.length > 6 ? [...byCourse.slice(0, 5), ['Khác', byCourse.slice(5).reduce((acc, [, value]) => acc + value, 0)]] : byCourse;
  const most = Math.max(1, ...slices.map(([, value]) => value));
  const events = activities(exams, now);

  return <section className="exam-dash" aria-labelledby="managed-exams-title">
    <h2 id="managed-exams-title" className="sr-only">{admin ? 'Bài kiểm tra toàn hệ thống' : 'Bài kiểm tra của tôi'}</h2>
    <div className="exam-dash-main">
      <div className="exam-overview">
        <dl className="exam-overview-totals">
          <div><dt>Tổng số bài kiểm tra</dt><dd>{number(rows.length)}</dd>
            {change !== null && <dd className={`exam-overview-note ${change > 0 ? 'is-up' : ''}`}>{change > 0 ? '+' : ''}{change}% so với tháng trước</dd>}</div>
          <div><dt>Tổng lượt tham gia</dt><dd>{number(total)}</dd></div>
        </dl>
        <div className="exam-overview-progress">
          <div className="exam-bar" aria-hidden="true">
            <i className="is-done" style={{ width: `${counted && total ? completed * 100 / total : 0}%` }} />
            <i className="is-doing" style={{ width: `${counted && total ? inProgress * 100 / total : 0}%` }} />
          </div>
          <dl>{[['done', 'Đã hoàn thành', completed], ['doing', 'Đang làm bài', inProgress], ['none', 'Chưa tham gia', total - completed - inProgress]].map(([key, label, value]) =>
            <div key={key} className={`is-${key}`}><dt>{label}</dt><dd>{count(value)}{share(value) && <small>{share(value)}</small>}</dd></div>)}</dl>
        </div>
      </div>

      <div className="exam-sheet">
      <div className="exam-sheet-head">
      <div className="exam-tabs" role="group" aria-label="Lọc nhanh theo trạng thái">
        {TABS.map(([key, label]) => <button type="button" key={key} aria-pressed={tab === key} aria-label={`${label} (${tabCount(key)})`} onClick={() => { filter(setTab)(key); setStatus(''); }}>
          {label}<span>{tabCount(key)}</span>
        </button>)}
      </div>
      <div className="exam-source" role="group" aria-label="Phân loại theo người tạo">
        {[['all', 'Mọi đề'], ['own', admin ? 'Tự tạo' : 'Tôi tạo'], ['shared', 'Được chia sẻ']].map(([key, label]) => {
          const amount = rows.filter((row) => fromSource(row, key)).length;
          return <button type="button" key={key} aria-pressed={source === key} aria-label={`${label} (${amount})`} onClick={() => filter(setSource)(key)}>
            {label}<span>{amount}</span>
          </button>;
        })}
      </div>
      </div>

      <div className="exam-toolbar">
          <label className="exam-search"><Search aria-hidden="true" />
            <input type="search" aria-label="Tìm kiếm bài kiểm tra" placeholder="Tìm theo tên bài kiểm tra" value={search} onChange={(event) => filter(setSearch)(event.target.value)} /></label>
          <select aria-label="Chọn môn để lọc" value={course} onChange={(event) => filter(setCourse)(event.target.value)}>
            <option value="">Tất cả môn học</option>{courseOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Chọn lớp để lọc" value={className} onChange={(event) => filter(setClassName)(event.target.value)}>
            <option value="">Tất cả lớp</option>{classOptions.map((value) => <option key={value} value={value}>{shortClass(value)}</option>)}
          </select>
          <select aria-label="Chọn trạng thái để lọc" value={status} onChange={(event) => { filter(setStatus)(event.target.value); setTab('all'); }}>
            <option value="">Tất cả trạng thái</option>{Object.entries(STATUS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <IconButton label="Xóa bộ lọc" icon={RotateCcw} onClick={() => { setSource('all'); setSearch(''); setCourse(''); setClassName(''); setStatus(''); setTab('all'); setPage(1); }} />
        </div>
        {shareFeedback && !shareCandidate && <p role={shareFeedback.error ? 'alert' : 'status'} className={shareFeedback.error ? 'exam-error' : 'exam-success'}>{shareFeedback.message}</p>}

        {!visible.length ? <p className="exam-empty">{!rows.length ? 'Chưa có bài kiểm tra trong học kỳ này.' : source === 'shared' && !sourced.length ? 'Chưa có đề nào được chia sẻ cho bạn.' : 'Không có bài kiểm tra phù hợp bộ lọc.'}</p>
          : <div className="exam-dash-scroll" tabIndex={0} role="region" aria-label="Danh sách bài kiểm tra">
            <table className="exam-dash-table">
              <thead><tr>{['Tên bài kiểm tra', 'Môn học', 'Lớp được giao', 'Thời gian', 'Trạng thái', 'Lượt tham gia', 'Thao tác']
                .map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{visible.map((row) => {
                const { item, single, deliveries } = row;
                const ready = item.prepared || item.status === 'published';
                const delivered = row.published.length > 0 || item.assigned_classes?.length > 0;
                const schedulable = (entry) => Date.parse(entry.closes_at) > now;
                return <React.Fragment key={item.id}>
                  <tr>
                    <th scope="row">{item.title}
                      <small>{item.teacher_name && <span>Người tạo: {item.teacher_name}</span>}{item.shared_by && <span>Đề nhận từ {item.shared_by}</span>}
                        {item.shared_at && <span className="exam-badge">Đã chia sẻ</span>}</small></th>
                    <td className="exam-course"><strong>{item.topic || 'Chưa chọn môn'}</strong>{item.course_name && item.course_name !== item.topic && <span>{item.course_name}</span>}</td>
                    <td>{row.classes.map(shortClass).join(', ') || '—'}</td>
                    <td className="exam-when">{deliveries.length ? `${deliveries.length} lần giao` : formatDate(single?.opens_at)}<span>{item.duration_minutes} phút</span></td>
                    <td><Status value={row.status} /></td>
                    <td className="exam-joined">{row.published.length ? <Participation joined={row.joined} total={row.students} /> : '—'}</td>
                    <td><div className="exam-row-actions">
                      {ready && <IconButton label="Xem bộ đề" icon={Eye} onClick={() => onPreview(item)} />}
                      {item.status === 'draft' && !item.assigned_classes?.length && <IconButton label="Sửa bản nháp" icon={Pencil} onClick={() => onEdit(item)} />}
                      {single && <IconButton label="Xem bài nộp" icon={BarChart3} onClick={() => onView(single)} />}
                      {ready && !delivered && <IconButton label="Giao bài cho lớp" icon={Send} onClick={() => onAssign(item)} />}
                      {single && schedulable(single) && <IconButton label="Sửa lịch làm bài" icon={Clock3} onClick={() => onSchedule(single)} />}
                      {ready && delivered && <IconButton label="Sao chép và chỉnh sửa đề này" icon={Copy} onClick={() => onCopy(item)} />}
                      {item.topic && <IconButton label="Chia sẻ đề" icon={Share2} disabled={sharing !== null} onClick={() => setShareCandidate(item)} />}
                      <IconButton label={`Xóa bộ đề ${item.title}`} icon={Trash2} className="exam-icon-danger" onClick={() => onDelete(item)} />
                    </div></td>
                  </tr>
                  {deliveries.map((delivery) => <tr className="exam-row-delivery" key={delivery.id}>
                    <td colSpan={2}>Lần giao</td>
                    <td>{(delivery.classes || []).map(shortClass).join(', ') || '—'}</td>
                    <td className="exam-when">{formatDate(delivery.opens_at)}<span>{delivery.duration_minutes} phút</span></td>
                    <td><Status value={statusOf([delivery], now)} /></td>
                    <td className="exam-joined"><Participation joined={delivery.completed_count == null ? null : delivery.completed_count + delivery.in_progress_count} total={delivery.student_count} /></td>
                    <td><div className="exam-row-actions">
                      <IconButton label="Xem bài nộp" icon={BarChart3} onClick={() => onView(delivery)} />
                      {schedulable(delivery) && <IconButton label="Sửa lịch làm bài" icon={Clock3} onClick={() => onSchedule(delivery)} />}
                    </div></td>
                  </tr>)}
                </React.Fragment>;
              })}</tbody>
            </table>
          </div>}

        {filtered.length > 0 && <div className="exam-pagination">
          <p>Hiển thị {(current - 1) * PAGE_SIZE + 1}–{(current - 1) * PAGE_SIZE + visible.length} trên {filtered.length} bài kiểm tra</p>
          <nav aria-label="Phân trang">
            <IconButton label="Trang trước" icon={ArrowLeft} disabled={current === 1} onClick={() => setPage(current - 1)} />
            {pageNumbers.map((value) => <button type="button" key={value} className="exam-icon-button" aria-current={value === current ? 'page' : undefined} onClick={() => setPage(value)}>{value}</button>)}
            <IconButton label="Trang sau" icon={ArrowRight} disabled={current === pages} onClick={() => setPage(current + 1)} />
          </nav>
        </div>}
      </div>
    </div>

    <aside className="exam-dash-side">
      <div>
        <h3>Phân bố theo môn học</h3>
        {!rows.length ? <p className="exam-muted">Chưa có dữ liệu.</p> : <ul className="exam-courses">
          {slices.map(([label, value]) => <li key={label}><span>{label}</span><b>{value} bài</b>
            <i aria-hidden="true"><i style={{ width: `${value * 100 / most}%` }} /></i></li>)}
        </ul>}
      </div>
      <div>
        <h3>Hoạt động gần đây</h3>
        {!events.length ? <p className="exam-muted">Chưa có hoạt động.</p> : <ul className="exam-activity">
          {events.slice(0, allActivity ? 20 : 4).map(({ key, at, label, tone, title }) => <li key={key} className={`tone-${tone}`}>
            <p>{label}</p><strong>“{title}”</strong><small>{ago(at, now)}</small>
          </li>)}
        </ul>}
        {events.length > 4 && <button type="button" className="exam-activity-more" onClick={() => setAllActivity(!allActivity)}>
          {allActivity ? 'Thu gọn' : 'Xem tất cả hoạt động'}
        </button>}
      </div>
    </aside>
    {shareCandidate && <ExamModal title="Chia sẻ đề?" subtitle={shareCandidate.title} onClose={() => { if (sharing === null) setShareCandidate(null); }}>
      <p>Tất cả giảng viên khác được phân dạy môn {shareCandidate.course_name || shareCandidate.topic} trong học kỳ này sẽ nhận bộ đề và có quyền sử dụng, chỉnh sửa bản sao riêng.</p>
      {shareFeedback?.error && <p role="alert" className="exam-error">{shareFeedback.message}</p>}
      <div className="exam-actions exam-delete-actions">
        <button type="button" className="exam-button exam-secondary" disabled={sharing !== null} onClick={() => setShareCandidate(null)}>Hủy</button>
        <button type="button" className="exam-button exam-primary" disabled={sharing !== null} onClick={() => onShare(shareCandidate)}>
          <Share2 /> {sharing !== null ? 'Đang chia sẻ…' : 'Xác nhận chia sẻ'}</button>
      </div>
    </ExamModal>}
  </section>;
}
