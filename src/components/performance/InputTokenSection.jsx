// The requests with the most input tokens in the period, and what their prompt was
// made of: conversation history, retrieved document excerpts, the student's question
// and the answer rules (character counts of the message sent to the model).
// Clicking a question opens its full text and the whole LLM input.
import React, { useCallback, useState } from 'react';
import { FaSortAmountDown } from 'react-icons/fa';
import {
  fmtInt, fmtPercent, fmtCompact, fmtDateTime, DASH,
} from './format';
import {
  Section, Block, EmptyNote, Stat, TraceLink, UserId, list,
} from './common';
import { PROMPT_PARTS, StackBar } from './PromptParts';
import QuestionDialog from './QuestionDialog';

const CLAMP_3 = { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' };

function Composition({ composition }) {
  const shares = PROMPT_PARTS.map((p) => composition[`${p.key}_share`]);
  const summary = PROMPT_PARTS.map((p, i) => `${p.label} ${fmtPercent(shares[i])}`).join(', ');
  return (
    <div className="rounded-lg bg-gray-50 p-4">
      <StackBar values={shares} label={`Thành phần prompt: ${summary}`} className="h-4 w-full" />
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-700">
        {PROMPT_PARTS.map((p, i) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} aria-hidden="true" />
            {p.label} <span className="font-semibold tabular-nums">{fmtPercent(shares[i])}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PromptCell({ prompt }) {
  if (!prompt) return <span className="text-gray-500">{DASH}</span>;
  const values = PROMPT_PARTS.map((p) => prompt[`${p.key}_chars`]);
  const detail = PROMPT_PARTS.map((p, i) => `${p.label}: ${fmtInt(values[i])} ký tự`).join('\n');
  const facts = [
    prompt.history_turns ? `${fmtInt(prompt.history_turns)} lượt lịch sử` : 'không có lịch sử',
    `${fmtInt(prompt.chunks)} đoạn`,
  ];
  if (prompt.question_repeats > 1) facts.push(`câu hỏi ×${prompt.question_repeats}`);
  return (
    <div className="w-40" title={`${fmtInt(prompt.chars)} ký tự\n${detail}`}>
      <StackBar values={values} label={detail.replace(/\n/g, ', ')} />
      <div className="mt-1 text-[11px] leading-snug text-gray-500 whitespace-normal">{facts.join(' · ')}</div>
    </div>
  );
}

function QuestionCell({ row, onOpen }) {
  const text = row.question ? row.question.replace(/\s+/g, ' ').trim() + (row.question_truncated ? '…' : '') : null;
  if (!row.trace_id) {
    return text
      ? <p className="min-w-[16rem] max-w-[26rem] whitespace-normal break-words text-gray-800" style={CLAMP_3}>{text}</p>
      : <span className="text-gray-500">{DASH}</span>;
  }
  return (
    <button
      type="button"
      onClick={(e) => onOpen({ row, opener: e.currentTarget })}
      aria-haspopup="dialog"
      title="Xem chi tiết câu hỏi và toàn bộ input gửi LLM"
      className="perf-keep-print group block min-w-[16rem] max-w-[26rem] rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
    >
      <span
        className={`block whitespace-normal break-words group-hover:text-red-700 group-hover:underline ${text ? 'text-gray-800' : 'font-medium text-red-600'}`}
        style={CLAMP_3}
      >
        {text || 'Xem chi tiết'}
      </span>
    </button>
  );
}

export default function InputTokenSection({ cost, traceUrlBase, hideIds }) {
  const top = cost?.top_input;
  const rows = list(top?.rows);
  const n = top?.limit || rows.length;
  const [selected, setSelected] = useState(null);
  const closeDialog = useCallback(() => setSelected(null), []);

  return (
    <Section
      id="perf-input-tokens"
      icon={FaSortAmountDown}
      title="Request tốn nhiều input token"
      subtitle={`${fmtInt(n)} request có nhiều input token nhất trong kỳ, xếp giảm dần. Input token = system prompt của môn + tin nhắn gửi model (lịch sử, tài liệu, câu hỏi, hướng dẫn).`}
    >
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-w-2xl">
        <Stat label="Input TB/request" value={fmtInt(cost?.forecast?.avg_input_tokens)} hint="cả kỳ" />
        <Stat label="Input lớn nhất" value={fmtInt(rows[0]?.input_tokens)} hint="tokens" />
        <Stat label={`Top ${fmtInt(n)} chiếm`} value={fmtPercent(top?.input_share)} hint="tổng input tokens của kỳ" />
      </div>

      {top?.available === false && rows.length > 0 && (
        <div className="mt-4 rounded-lg bg-gray-50 p-4 text-sm text-gray-600" role="status">
          Không lấy được nội dung prompt từ Langfuse khi tạo báo cáo; vẫn hiển thị số token. Bấm Làm mới để thử lại.
        </div>
      )}

      {top?.composition && (
        <Block
          title={`Thành phần prompt của ${fmtInt(top.composition.requests)} request này`}
          note={`Theo số ký tự của tin nhắn gửi model (${fmtCompact(top.composition.chars)} ký tự), không gồm system prompt.`}
        >
          <Composition composition={top.composition} />
        </Block>
      )}

      <Block title="Chi tiết" note="Bấm vào câu hỏi để xem đầy đủ câu hỏi, toàn bộ input gửi LLM và câu trả lời.">
        {rows.length === 0 ? <EmptyNote /> : (
          <div className="perf-table-wrap">
            <table className="perf-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Thời gian</th>
                  <th>User</th>
                  <th>Môn</th>
                  <th className="num">Input</th>
                  <th className="num">Output</th>
                  <th>Câu hỏi</th>
                  <th>Thành phần prompt</th>
                  <th>Langfuse</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.trace_id || i}>
                    <td className="text-gray-500">{i + 1}</td>
                    <td className="whitespace-nowrap">{fmtDateTime(r.time)}</td>
                    <td><UserId row={r} hideIds={hideIds} /></td>
                    <td className="text-xs text-gray-700 whitespace-nowrap">{r.course || DASH}</td>
                    <td className="num font-semibold">{fmtInt(r.input_tokens)}</td>
                    <td className="num">{fmtInt(r.output_tokens)}</td>
                    <td><QuestionCell row={r} onOpen={setSelected} /></td>
                    <td><PromptCell prompt={r.prompt} /></td>
                    <td><TraceLink base={traceUrlBase} traceId={r.trace_id} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Block>

      {selected && (
        <QuestionDialog
          row={selected.row}
          returnFocusTo={selected.opener}
          traceUrlBase={traceUrlBase}
          hideIds={hideIds}
          onClose={closeDialog}
        />
      )}
    </Section>
  );
}
