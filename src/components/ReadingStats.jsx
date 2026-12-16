import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { FaChevronDown, FaChevronRight, FaFileExcel, FaSort, FaSortDown, FaSortUp } from "react-icons/fa";
import { AXIS_TICK, Block, ChartBox, GRID_STROKE, LEGEND_PROPS, SERIES, Segmented, Stat, TOOLTIP_STYLE } from "./performance/common";
import { fetchMaterialReadingStats } from "../services/documentApi";
import { downloadXlsx } from "../utils/excelExport";

// Opened vs read to the end: one hue, two steps; validated as an ordinal pair (light end 2.77:1 on white).
const OPENED = "#f87171";
const COMPLETED = "#b91c1c";
const TIME_BUCKETS = [[5, "< 5 phút"], [15, "5–15 phút"], [30, "15–30 phút"], [60, "30–60 phút"], [Infinity, "≥ 60 phút"]];
const STATUS = { done: "Đã đọc hết", reading: "Đang đọc", none: "Chưa mở" };
// With a period chosen, "none" means no reading in that period rather than never opened.
const statusLabel = (status, days) => (status === "none" && days ? "Không đọc" : STATUS[status]);
const PERIODS = [{ value: 7, label: "7 ngày" }, { value: 30, label: "30 ngày" }, { value: 90, label: "90 ngày" }, { value: 0, label: "Tất cả" }];
const STATUS_RANK = { none: 0, reading: 1, done: 2 };
const byName = (person) => person.full_name || person.username;
const SORTS = {
  name: (a, b) => byName(a).localeCompare(byName(b), "vi", { numeric: true, sensitivity: "base" }),
  status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
  completed: (a, b) => a.completed - b.completed || a.seconds - b.seconds,
  seconds: (a, b) => a.seconds - b.seconds,
  last_at: (a, b) => String(a.last_at || "").localeCompare(String(b.last_at || "")),
};
const FIRST_DIRECTION = { name: "asc", status: "desc", completed: "desc", seconds: "desc", last_at: "desc" };
const PAGE = 50;
const cell = "border-b border-slate-100 px-3 py-2";

export const formatDuration = (seconds) => {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return seconds ? "< 1 phút" : "0 phút";
  return minutes < 60 ? `${minutes} phút` : `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;
};
const shortDay = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// One line per section name (Recharts' own tick wraps long names onto a second line); the full name is in the table.
function SectionTick({ x, y, payload }) {
  const name = String(payload.value);
  return <text x={x} y={y} dy={4} textAnchor="end" fill={AXIS_TICK.fill} fontSize={AXIS_TICK.fontSize}>
    <title>{name}</title>{name.length > 24 ? `${name.slice(0, 23)}…` : name}
  </text>;
}

/** A collapsed table twin of a chart: every value the chart draws stays readable without hovering. */
function DataTable({ headers, rows }) {
  return <details className="mt-2 text-sm">
    <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-red-700">Xem dạng bảng</summary>
    <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-slate-200">
      <table className="w-full text-left tabular-nums">
        <thead className="sticky top-0 bg-slate-50 text-slate-600"><tr>{headers.map((header) => <th key={header} className={cell}>{header}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column} className={cell}>{value}</td>)}</tr>)}</tbody>
      </table>
    </div>
  </details>;
}

/** Built from the stats payload: everything the charts, tiles and table show. */
export function summarise(data, title) {
  const total = data.sections.length;
  const percent = (count) => (data.enrolled ? Math.round(count * 100 / data.enrolled) : 0);
  const readers = data.students.map((student) => ({ ...student, status: student.completed >= total ? "done" : "reading" }));
  const people = [...readers, ...data.not_started.map((student) => ({ ...student, seconds: 0, completed: 0, last_at: null, sections: {}, status: "none" }))];
  // Only students who opened it: the never-opened count would dwarf every other column, and it has its own tile and filter.
  const progress = Array.from({ length: total + 1 }, (_, done) => ({ done, name: `${done}/${total} phần`, count: readers.filter((student) => student.completed === done).length }));
  const time = TIME_BUCKETS.map(([, name]) => ({ name, count: 0 }));
  readers.forEach((student) => { time[TIME_BUCKETS.findIndex(([upTo]) => student.seconds / 60 < upTo)].count += 1; });
  return {
    total, percent, people, progress, time,
    sections: data.per_section.map((row) => ({ ...row, name: title(row.section), openedPct: percent(row.readers), completedPct: percent(row.completed) })),
    finishedAll: readers.filter((student) => student.status === "done").length,
    avgSeconds: readers.length ? Math.round(readers.reduce((sum, student) => sum + student.seconds, 0) / readers.length) : 0,
  };
}

export default function ReadingStats({ workspaceId, title, formatDate }) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState(null);
  const [days, setDays] = useState(0);
  const [sort, setSort] = useState({ key: "completed", dir: "desc" });
  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true }));   // the previous numbers stay on screen, dimmed
    fetchMaterialReadingStats(workspaceId, controller.signal, days)
      .then((data) => setState({ loading: false, data, error: "" }))
      .catch((error) => { if (error.name !== "AbortError") setState({ loading: false, data: null, error: error.message }); });
    return () => controller.abort();
  }, [workspaceId, days]);
  const stats = useMemo(() => (state.data ? summarise(state.data, title) : null), [state.data, title]);
  const people = useMemo(() => {
    if (!stats) return [];
    const needle = query.trim().toLowerCase();
    const sign = sort.dir === "asc" ? 1 : -1;
    return stats.people.filter((person) => (status === "all" || person.status === status)
      && (!needle || `${person.username} ${person.full_name}`.toLowerCase().includes(needle)))
      .sort((a, b) => sign * SORTS[sort.key](a, b));
  }, [stats, query, status, sort]);

  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>;
  if (!state.data) return <p role="status" className="text-slate-500">Đang tải thống kê…</p>;
  const { data } = state;
  const { total, percent, sections } = stats;
  const pct = (value) => `${value}%`;
  const period = data.days ? ` trong ${data.days} ngày` : "";
  const label = (value) => statusLabel(value, data.days);
  // A plain function, not a component: a component defined here would remount and drop keyboard focus on every sort.
  const sortHeader = (key, text) => {
    const active = sort.key === key;
    return <th className={cell} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => setSort((current) => (current.key === key ? { key, dir: current.dir === "asc" ? "desc" : "asc" } : { key, dir: FIRST_DIRECTION[key] }))}
        className="inline-flex items-center gap-1 font-semibold hover:text-red-700">
        {text}{active ? (sort.dir === "asc" ? <FaSortUp aria-hidden="true" /> : <FaSortDown aria-hidden="true" />) : <FaSort aria-hidden="true" className="text-slate-300" />}
      </button>
    </th>;
  };

  function exportExcel() {
    downloadXlsx({
      filename: `Thong_ke_doc_${workspaceId}${data.days ? `_${data.days}_ngay` : ""}.xlsx`,
      sheets: [
        { sheetName: "Sinh viên", titleRows: [`THỐNG KÊ ĐỌC GIÁO TRÌNH MÔN ${workspaceId}${period.toUpperCase()}`, `Xuất lúc: ${new Date().toLocaleString("vi-VN")}`],
          headers: ["Mã SV", "Họ tên", "Trạng thái", `Phần đã đọc hết (/${total})`, "Thời gian đọc (phút)", "Lần đọc gần nhất", ...data.sections.map(title)],
          rows: stats.people.map((person) => [person.username, person.full_name, label(person.status), person.completed, Math.round(person.seconds / 60), formatDate(person.last_at),
            ...data.sections.map((id) => (person.sections[id]?.completed_at ? "Đã đọc hết" : person.sections[id] ? "Đang đọc" : ""))]),
          colWidths: [14, 26, 12, 16, 16, 20, ...data.sections.map(() => 16)] },
        { sheetName: "Theo phần", headers: ["Phần", "Đã mở", "Đọc hết", "Tỉ lệ đọc hết", "Thời gian TB"],
          rows: sections.map((row) => [row.name, row.readers, row.completed, pct(row.completedPct), formatDuration(row.avg_seconds)]), colWidths: [40, 10, 10, 14, 14] },
        { sheetName: "Theo ngày", headers: ["Ngày", "SV bắt đầu đọc", "Lượt đọc hết một phần"],
          rows: data.daily.map((day) => [day.date, day.new_readers, day.completions]), colWidths: [14, 16, 22] },
      ],
    });
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center gap-3">
      <Segmented label="Khoảng thời gian" value={days} onChange={setDays} options={PERIODS} />
      <p className="text-sm text-slate-500" aria-live="polite">
        {state.loading ? "Đang tải…" : data.days ? `Chỉ tính việc đọc trong ${data.days} ngày gần đây (giờ Việt Nam).` : "Tính toàn bộ việc đọc từ trước đến nay."}
      </p>
    </div>
    <div aria-busy={state.loading} className={`space-y-6 transition-opacity ${state.loading ? "opacity-60" : ""}`}>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Stat label="Sinh viên của môn" value={data.enrolled.toLocaleString("vi-VN")} />
      <Stat label={data.days ? `Đọc${period}` : "Đã mở giáo trình"} value={`${data.students.length.toLocaleString("vi-VN")} (${pct(percent(data.students.length))})`} />
      <Stat label={`Đọc hết mọi phần${period}`} value={`${stats.finishedAll.toLocaleString("vi-VN")} (${pct(percent(stats.finishedAll))})`} />
      <Stat label={`Thời gian đọc trung bình${period}`} value={formatDuration(stats.avgSeconds)} hint={data.days ? "mỗi sinh viên có đọc" : "mỗi sinh viên đã mở"} />
    </div>

    <section aria-label="Biểu đồ tiến độ theo từng phần" className="rounded-lg border border-slate-200 bg-white p-5">
      <Block title="Tiến độ theo từng phần" note={`Tỉ lệ trên tổng số sinh viên của môn: đã mở phần đó và đã đọc hết phần đó${period}.`} flush>
        <ChartBox height={Math.max(160, sections.length * 44 + 56)} label="Tỉ lệ sinh viên đã mở và đã đọc hết từng phần">
          <BarChart data={sections} layout="vertical" margin={{ left: 8, right: 24 }} barGap={2}>
            <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
            <XAxis type="number" domain={[0, 100]} tickFormatter={pct} tick={AXIS_TICK} />
            <YAxis type="category" dataKey="name" width={180} tick={<SectionTick />} />
            <Tooltip {...TOOLTIP_STYLE} formatter={(value, name, item) => [`${value}% (${name === "Đã mở" ? item.payload.readers : item.payload.completed} SV)`, name]} />
            <Legend {...LEGEND_PROPS} />
            <Bar isAnimationActive={false} dataKey="openedPct" name="Đã mở" fill={OPENED} barSize={10} radius={[0, 4, 4, 0]} />
            <Bar isAnimationActive={false} dataKey="completedPct" name="Đọc hết" fill={COMPLETED} barSize={10} radius={[0, 4, 4, 0]} />
          </BarChart>
        </ChartBox>
      </Block>
      <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-left text-sm tabular-nums" aria-label="Theo từng phần">
          <thead className="bg-slate-50 text-slate-600"><tr><th className={cell}>Phần</th><th className={cell}>Đã mở</th><th className={cell}>Đọc hết</th><th className={cell}>Tỉ lệ đọc hết</th><th className={cell}>Thời gian đọc TB</th></tr></thead>
          <tbody>{sections.map((row) => <tr key={row.section}>
            <td className={cell}>{row.name}</td><td className={cell}>{row.readers}</td><td className={cell}>{row.completed}</td><td className={cell}>{pct(row.completedPct)}</td><td className={cell}>{formatDuration(row.avg_seconds)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>

    <section aria-label="Biểu đồ hoạt động theo ngày" className="rounded-lg border border-slate-200 bg-white p-5">
      <Block title={`Hoạt động ${data.daily.length} ngày gần đây`} note="Số sinh viên mở giáo trình lần đầu và số lượt đọc hết một phần, theo ngày (giờ Việt Nam)." flush>
        <ChartBox height={240} label={`Hoạt động đọc giáo trình ${data.daily.length} ngày gần đây`}>
          <LineChart data={data.daily} margin={{ left: 0, right: 16, top: 8 }}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="date" tickFormatter={shortDay} tick={AXIS_TICK} minTickGap={16} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} width={36} />
            <Tooltip {...TOOLTIP_STYLE} cursor={{ stroke: "#9ca3af", strokeWidth: 1 }} labelFormatter={(iso) => `Ngày ${shortDay(iso)}/${iso.slice(0, 4)}`} />
            <Legend {...LEGEND_PROPS} />
            <Line isAnimationActive={false} type="linear" dataKey="new_readers" name="Sinh viên bắt đầu đọc" stroke={SERIES[0]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#ffffff" }} />
            <Line isAnimationActive={false} type="linear" dataKey="completions" name="Lượt đọc hết một phần" stroke={SERIES[1]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#ffffff" }} />
          </LineChart>
        </ChartBox>
        <DataTable headers={["Ngày", "SV bắt đầu đọc", "Lượt đọc hết một phần"]} rows={[...data.daily].reverse().map((day) => [shortDay(day.date), day.new_readers, day.completions])} />
      </Block>
    </section>

    <div className="grid gap-6 lg:grid-cols-2">
      <section aria-label="Biểu đồ phân bố tiến độ" className="rounded-lg border border-slate-200 bg-white p-5">
        <Block title="Phân bố tiến độ" note={`Sinh viên ${data.days ? `có đọc${period}` : "đã mở giáo trình"}, theo số phần đã đọc hết${period} (trên ${total} phần). ${data.not_started.length.toLocaleString("vi-VN")} sinh viên ${data.days ? `không đọc${period}` : "chưa mở"} không tính ở đây.`} flush>
          <ChartBox height={240} label="Số sinh viên theo số phần đã đọc hết">
            <BarChart data={stats.progress} margin={{ top: 20, right: 8, left: 0, bottom: 16 }}>
              <CartesianGrid vertical={false} stroke={GRID_STROKE} />
              <XAxis dataKey="done" tick={AXIS_TICK} interval={0} label={{ value: "Số phần đã đọc hết", position: "insideBottom", offset: -10, fill: AXIS_TICK.fill, fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={AXIS_TICK} width={40} />
              <Tooltip {...TOOLTIP_STYLE} labelFormatter={(done) => `Đọc hết ${done}/${total} phần`} formatter={(value) => [`${value} sinh viên`, "Số sinh viên"]} />
              <Bar isAnimationActive={false} dataKey="count" fill={SERIES[0]} maxBarSize={24} radius={[4, 4, 0, 0]}>
                {stats.progress.length <= 12 && <LabelList dataKey="count" position="top" style={{ fill: "#374151", fontSize: 12 }} />}
              </Bar>
            </BarChart>
          </ChartBox>
          <DataTable headers={["Tiến độ", "Số sinh viên"]} rows={stats.progress.map((bucket) => [bucket.name, bucket.count])} />
        </Block>
      </section>
      <section aria-label="Biểu đồ thời gian đọc" className="rounded-lg border border-slate-200 bg-white p-5">
        <Block title="Thời gian đọc" note={`Số sinh viên ${data.days ? `có đọc${period}` : "đã mở giáo trình"} theo tổng thời gian đọc${period}.`} flush>
          <ChartBox height={240} label="Số sinh viên theo tổng thời gian đọc">
            <BarChart data={stats.time} margin={{ top: 20, right: 8, left: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID_STROKE} />
              <XAxis dataKey="name" tick={AXIS_TICK} interval={0} />
              <YAxis allowDecimals={false} tick={AXIS_TICK} width={40} />
              <Tooltip {...TOOLTIP_STYLE} formatter={(value) => [`${value} sinh viên`, "Số sinh viên"]} />
              <Bar isAnimationActive={false} dataKey="count" fill={SERIES[0]} maxBarSize={24} radius={[4, 4, 0, 0]}>
                <LabelList dataKey="count" position="top" style={{ fill: "#374151", fontSize: 12 }} />
              </Bar>
            </BarChart>
          </ChartBox>
          <DataTable headers={["Thời gian đọc", "Số sinh viên"]} rows={stats.time.map((bucket) => [bucket.name, bucket.count])} />
        </Block>
      </section>
    </div>

    <section aria-label="Theo từng sinh viên" className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
        <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setShown(PAGE); }} placeholder="Tìm theo mã hoặc tên sinh viên"
          aria-label="Tìm sinh viên" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm sm:max-w-xs" />
        <Segmented label="Lọc theo trạng thái" value={status} onChange={(value) => { setStatus(value); setShown(PAGE); }}
          options={[{ value: "all", label: "Tất cả" }, { value: "done", label: label("done") }, { value: "reading", label: label("reading") }, { value: "none", label: label("none") }]} />
        <button type="button" onClick={exportExcel} className="ml-auto inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-red-300">
          <FaFileExcel className="text-green-700" aria-hidden="true" /> Xuất Excel
        </button>
      </div>
      <p className="px-4 pt-3 text-xs text-slate-500">{people.length.toLocaleString("vi-VN")} sinh viên</p>
      {people.length === 0 ? <p className="p-6 text-center text-slate-500">Không có sinh viên nào phù hợp.</p> : <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600"><tr><th className={cell}><span className="sr-only">Chi tiết</span></th>{sortHeader("name", "Sinh viên")}{sortHeader("status", "Trạng thái")}{sortHeader("completed", "Đã đọc hết")}{sortHeader("seconds", "Thời gian đọc")}{sortHeader("last_at", "Lần đọc gần nhất")}</tr></thead>
          <tbody>{people.slice(0, shown).map((person) => {
            const expanded = open === person.username;
            return [<tr key={person.username}>
              <td className={cell}>{person.status !== "none" && <button type="button" onClick={() => setOpen(expanded ? null : person.username)} aria-expanded={expanded}
                aria-label={`${expanded ? "Ẩn" : "Xem"} chi tiết ${person.full_name || person.username}`} className="text-slate-400 hover:text-red-700">{expanded ? <FaChevronDown /> : <FaChevronRight />}</button>}</td>
              <td className={cell}><div className="font-medium text-slate-900">{person.full_name || person.username}</div>{person.full_name && <div className="text-xs text-slate-500">{person.username}</div>}</td>
              <td className={cell}>{label(person.status)}</td>
              <td className={`${cell} tabular-nums`}>{person.completed}/{total}
                <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${person.completed * 100 / (total || 1)}%`, backgroundColor: COMPLETED }} /></div>
              </td>
              <td className={`${cell} tabular-nums`}>{formatDuration(person.seconds)}</td>
              <td className={cell}>{formatDate(person.last_at) || "—"}</td>
            </tr>, expanded && <tr key={`${person.username}-detail`}><td colSpan={6} className="bg-slate-50 px-6 py-3">
              <ul className="grid gap-1 text-sm sm:grid-cols-2">{data.sections.map((id) => {
                const reading = person.sections[id];
                return <li key={id} className="flex items-start justify-between gap-3 rounded bg-white px-3 py-1.5">
                  <span className="min-w-0 break-words text-slate-700">{title(id)}</span>
                  <span className="shrink-0 text-xs text-slate-500">{reading?.completed_at ? `Đọc hết ${formatDate(reading.completed_at)}` : reading ? `Đang đọc · ${formatDuration(reading.seconds)}` : "Chưa mở"}</span>
                </li>;
              })}</ul>
            </td></tr>];
          })}</tbody>
        </table>
      </div>}
      {people.length > shown && <div className="border-t border-slate-200 p-3 text-center">
        <button type="button" onClick={() => setShown((count) => count + PAGE)} className="text-sm font-semibold text-red-700 hover:underline">Xem thêm {Math.min(PAGE, people.length - shown)} sinh viên</button>
      </div>}
    </section>
    </div>
  </div>;
}
