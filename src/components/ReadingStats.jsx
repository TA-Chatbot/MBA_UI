import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { FaFileExcel } from "react-icons/fa";
import { AXIS_TICK, Block, ChartBox, GRID_STROKE, LEGEND_PROPS, SERIES, Segmented, Stat, TOOLTIP_STYLE } from "./performance/common";
import { fetchMaterialReadingStats } from "../services/documentApi";
import { downloadXlsx } from "../utils/excelExport";

// Opened vs read to the end: one hue, two steps; validated as an ordinal pair (light end 2.77:1 on white).
const OPENED = "#f87171";
const COMPLETED = "#b91c1c";
const PERIODS = [{ value: 7, label: "7 ngày" }, { value: 30, label: "30 ngày" }, { value: 90, label: "90 ngày" }, { value: 0, label: "Tất cả" }];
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

const timeLabel = ({ from_minutes: from, to_minutes: to }) => (to == null ? `≥ ${from} phút` : from === 0 ? `< ${to} phút` : `${from}–${to} phút`);

/** Built from the aggregate stats payload: what the charts, tiles and tables show. */
export function summarise(data, title) {
  const total = data.sections.length;
  const percent = (count) => (data.enrolled ? Math.round(count * 100 / data.enrolled) : 0);
  return {
    total, percent,
    sections: data.per_section.map((row) => ({ ...row, name: title(row.section), openedPct: percent(row.readers), completedPct: percent(row.completed) })),
    progress: data.progress.map((bucket) => ({ ...bucket, name: `${bucket.done}/${total} phần` })),
    time: data.time.map((bucket) => ({ ...bucket, name: timeLabel(bucket) })),
  };
}

export default function ReadingStats({ workspaceId, title }) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  const [days, setDays] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true }));   // the previous numbers stay on screen, dimmed
    fetchMaterialReadingStats(workspaceId, controller.signal, days)
      .then((data) => setState({ loading: false, data, error: "" }))
      .catch((error) => { if (error.name !== "AbortError") setState({ loading: false, data: null, error: error.message }); });
    return () => controller.abort();
  }, [workspaceId, days]);
  const stats = useMemo(() => (state.data ? summarise(state.data, title) : null), [state.data, title]);

  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>;
  if (!state.data) return <p role="status" className="text-slate-500">Đang tải thống kê…</p>;
  const { data } = state;
  const { total, percent, sections } = stats;
  const pct = (value) => `${value}%`;
  const period = data.days ? ` trong ${data.days} ngày` : "";
  const idle = data.enrolled - data.readers;

  function exportExcel() {
    downloadXlsx({
      filename: `Thong_ke_doc_${workspaceId}${data.days ? `_${data.days}_ngay` : ""}.xlsx`,
      sheets: [
        { sheetName: "Tổng quan", titleRows: [`THỐNG KÊ ĐỌC GIÁO TRÌNH MÔN ${workspaceId}${period.toUpperCase()}`, `Xuất lúc: ${new Date().toLocaleString("vi-VN")}`],
          headers: ["Chỉ số", "Giá trị"], colWidths: [40, 20],
          rows: [["Sinh viên của môn", data.enrolled], [data.days ? `Đọc${period}` : "Đã mở giáo trình", data.readers],
            [`Đọc hết mọi phần${period}`, data.finished_all], [`Thời gian đọc trung bình${period}`, formatDuration(data.avg_seconds)],
            ...stats.progress.map((bucket) => [`Đọc hết ${bucket.name}`, bucket.count]), ...stats.time.map((bucket) => [`Thời gian đọc ${bucket.name}`, bucket.count])] },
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
      <button type="button" onClick={exportExcel} className="ml-auto inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-red-300">
        <FaFileExcel className="text-green-700" aria-hidden="true" /> Xuất Excel
      </button>
    </div>
    <div aria-busy={state.loading} className={`space-y-6 transition-opacity ${state.loading ? "opacity-60" : ""}`}>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Stat label="Sinh viên của môn" value={data.enrolled.toLocaleString("vi-VN")} />
      <Stat label={data.days ? `Đọc${period}` : "Đã mở giáo trình"} value={`${data.readers.toLocaleString("vi-VN")} (${pct(percent(data.readers))})`} />
      <Stat label={`Đọc hết mọi phần${period}`} value={`${data.finished_all.toLocaleString("vi-VN")} (${pct(percent(data.finished_all))})`} />
      <Stat label={`Thời gian đọc trung bình${period}`} value={formatDuration(data.avg_seconds)} hint={data.days ? "mỗi sinh viên có đọc" : "mỗi sinh viên đã mở"} />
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
        <Block title="Phân bố tiến độ" note={`Sinh viên ${data.days ? `có đọc${period}` : "đã mở giáo trình"}, theo số phần đã đọc hết${period} (trên ${total} phần). ${idle.toLocaleString("vi-VN")} sinh viên ${data.days ? `không đọc${period}` : "chưa mở"} không tính ở đây.`} flush>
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
    </div>
  </div>;
}
