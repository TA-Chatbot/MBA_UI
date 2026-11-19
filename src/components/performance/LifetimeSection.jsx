// Returning users over the whole history (from the first log until now), not the
// selected range: how many users came back on another day, and per first-use week
// how many were active again in each later week.
import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LabelList,
} from 'recharts';
import { FaRedoAlt } from 'react-icons/fa';
import {
  fmtInt, fmtNum, fmtPercent, fmtDate, addDays, isNum, isYmd, DASH,
} from './format';
import {
  Section, Block, ChartBox, EmptyNote, Stat, SERIES, AXIS_TICK, GRID_STROKE, TOOLTIP_STYLE, BAR_RADIUS, list,
} from './common';
import { heatColor } from './Heatmap';

/** "2026-09-07" -> "07/09 – 13/09" */
function weekLabel(ymd) {
  if (!isYmd(ymd)) return ymd || DASH;
  const end = addDays(ymd, 6);
  return `${ymd.slice(8, 10)}/${ymd.slice(5, 7)} – ${end.slice(8, 10)}/${end.slice(5, 7)}`;
}

function CohortTable({ cohorts, currentWeek }) {
  const nWeeks = Math.max(0, ...cohorts.map((c) => list(c.weeks).length));
  const max = Math.max(0, ...cohorts.flatMap((c) => list(c.weeks)).filter(isNum));
  return (
    <div className="perf-table-wrap">
      <table className="perf-table">
        <thead>
          <tr>
            <th>Tuần dùng lần đầu</th>
            <th className="num">User mới</th>
            <th className="num">Đã quay lại</th>
            <th className="num">% quay lại</th>
            {Array.from({ length: nWeeks }, (_, k) => (
              <th key={k} className="num whitespace-nowrap">Tuần +{k + 1}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((c) => {
            const weeks = list(c.weeks);
            return (
              <tr key={c.week}>
                <td className="whitespace-nowrap font-medium text-gray-900">{weekLabel(c.week)}</td>
                <td className="num">{fmtInt(c.users)}</td>
                <td className="num">{fmtInt(c.returned)}</td>
                <td className="num font-semibold">{fmtPercent(c.rate)}</td>
                {Array.from({ length: nWeeks }, (_, k) => {
                  const v = weeks[k];
                  if (!isNum(v)) return <td key={k} />;
                  const running = isYmd(c.week) && addDays(c.week, 7 * (k + 1)) === currentWeek;
                  return (
                    <td
                      key={k}
                      className="num"
                      style={heatColor(v, max)}
                      title={`${weekLabel(c.week)}: ${fmtPercent(v)} user dùng lại ở tuần +${k + 1}${
                        running ? ' (tuần hiện tại, chưa hết)' : ''}`}
                    >
                      {fmtPercent(v, 0)}{running ? '*' : ''}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function LifetimeSection({ lifetime }) {
  const subtitle = 'Tính trên toàn bộ lịch sử, không phụ thuộc khoảng thời gian đã chọn. '
    + 'User quay lại = dùng chatbot vào ít nhất 2 ngày khác nhau (GMT+7).';
  if (!lifetime || lifetime.available === false) {
    return (
      <Section id="perf-lifetime" icon={FaRedoAlt} title="Quay lại từ log đầu tiên" subtitle={subtitle}>
        <div className="rounded-lg bg-gray-50 p-4 text-sm text-gray-600" role="status">
          Chưa có dữ liệu lịch sử người dùng: đồng bộ lần đầu dùng (first-seen) chưa chạy hoặc thất bại. Các phần khác vẫn chính xác.
        </div>
      </Section>
    );
  }

  const distribution = list(lifetime.distribution).map((d) => ({ bucket: d.bucket, users: isNum(d.users) ? d.users : 0 }));
  const cohorts = list(lifetime.cohorts);
  const days = lifetime.active_days;
  const gap = lifetime.days_to_return;

  return (
    <Section
      id="perf-lifetime"
      icon={FaRedoAlt}
      title="Quay lại từ log đầu tiên"
      subtitle={`${fmtDate(lifetime.since)} – ${fmtDate(lifetime.until)}. ${subtitle}`}
    >
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2">
        <Stat label="User từ log đầu tiên" value={fmtInt(lifetime.users)} />
        <Stat label="Đã quay lại" value={fmtInt(lifetime.returned)} hint={`${fmtPercent(lifetime.rate)} số user`} />
        <Stat label="Chỉ dùng 1 ngày" value={fmtInt(lifetime.one_day)} hint="chưa quay lại" />
        <Stat label="Số ngày hoạt động TB" value={fmtNum(days?.mean, 1)} hint={`median ${fmtNum(days?.median, 1)} · max ${fmtInt(days?.max)}`} />
        <Stat label="Quay lại sau" value={isNum(gap?.median) ? `${fmtNum(gap.median, 1)} ngày` : DASH} hint={`median · TB ${fmtNum(gap?.mean, 1)} ngày`} />
      </div>

      <Block title="Số ngày hoạt động mỗi user" note="Số user theo số ngày khác nhau đã dùng chatbot từ log đầu tiên.">
        {distribution.length === 0 ? <EmptyNote /> : (
          <ChartBox height={240} label="Phân bố số ngày hoạt động mỗi user">
            <BarChart data={distribution} margin={{ top: 20, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID_STROKE} />
              <XAxis dataKey="bucket" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: '#e5e7eb' }} />
              <YAxis tick={AXIS_TICK} allowDecimals={false} tickLine={false} axisLine={false} />
              <Tooltip {...TOOLTIP_STYLE} labelFormatter={(l) => `${l} ngày`} formatter={(v) => [fmtInt(v), 'Users']} />
              <Bar isAnimationActive={false} dataKey="users" name="Users" fill={SERIES[1]} radius={BAR_RADIUS} maxBarSize={56}>
                <LabelList dataKey="users" position="top" formatter={(v) => fmtInt(v)} style={{ fontSize: 11, fill: '#374151' }} />
              </Bar>
            </BarChart>
          </ChartBox>
        )}
      </Block>

      <Block
        title="Quay lại theo tuần dùng lần đầu"
        note="Mỗi hàng là nhóm user dùng lần đầu trong tuần đó (T2–CN). “Tuần +n” = % nhóm có dùng lại trong tuần thứ n sau đó. * = tuần hiện tại, chưa hết."
      >
        {cohorts.length === 0 ? <EmptyNote /> : <CohortTable cohorts={cohorts} currentWeek={lifetime.current_week} />}
      </Block>
    </Section>
  );
}
