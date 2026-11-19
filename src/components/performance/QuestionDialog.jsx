// Popup for one request of the top input-token table: the full question, the whole
// input sent to the LLM (the course system prompt, then the user message exactly as
// Langfuse logged it, cut into history / excerpts / question and rules) and the
// answer. Loaded on open from /admin/performance/trace/{id}; the report carries none of it.
import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { FaTimes, FaSpinner, FaCopy } from 'react-icons/fa';
import {
  fmtInt, fmtNum, fmtPercent, fmtUsd, fmtDateTime, isNum, DASH,
} from './format';
import {
  Stat, TraceLink, UserId, SERIES, list,
} from './common';
import { PROMPT_PARTS, StackBar } from './PromptParts';
import { fetchTraceDetail } from './perfApi';

const SEGMENTS = {
  history: { label: 'Lịch sử hội thoại', color: SERIES[1] },
  context: { label: 'Tài liệu truy xuất', color: SERIES[0] },
  other: { label: 'Câu hỏi và hướng dẫn trả lời', color: SERIES[3] },
};
const SYSTEM_COLOR = '#6b7280';
// Longer texts start folded to about 12 lines so the whole input stays scannable.
const FOLD_CHARS = 1200;

function TextBlock({ title, note, text, color }) {
  const long = typeof text === 'string' && text.length > FOLD_CHARS;
  const [open, setOpen] = useState(!long);
  return (
    <section
      className="rounded-lg border border-gray-200 overflow-hidden"
      style={color ? { borderLeft: `4px solid ${color}` } : undefined}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-gray-100 bg-gray-50 px-4 py-2">
        <h4 className="text-sm font-semibold text-gray-800">{title}</h4>
        {note && <span className="text-xs text-gray-500">{note}</span>}
      </div>
      <pre
        className={`whitespace-pre-wrap break-words px-4 py-3 font-sans text-sm leading-relaxed text-gray-800 ${open ? '' : 'max-h-72 overflow-hidden'}`}
        style={open ? undefined : { WebkitMaskImage: 'linear-gradient(to bottom, #000 70%, transparent)', maskImage: 'linear-gradient(to bottom, #000 70%, transparent)' }}
      >
        {text}
      </pre>
      {long && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="w-full border-t border-gray-100 px-4 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500"
        >
          {open ? 'Thu gọn' : `Xem toàn bộ (${fmtInt(text.length)} ký tự)`}
        </button>
      )}
    </section>
  );
}

function Composition({ parts }) {
  const values = PROMPT_PARTS.map((p) => parts[`${p.key}_chars`]);
  const label = PROMPT_PARTS.map((p, i) => `${p.label} ${fmtInt(values[i])} ký tự`).join(', ');
  return (
    <div className="rounded-lg bg-gray-50 p-4">
      <StackBar values={values} label={label} className="h-3 w-full" />
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-700">
        {PROMPT_PARTS.map((p, i) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} aria-hidden="true" />
            {p.label}
            <span className="font-semibold tabular-nums">{fmtInt(values[i])}</span>
            <span className="text-gray-500 tabular-nums">({fmtPercent(parts.chars ? (values[i] * 100) / parts.chars : null)})</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-gray-500">
        {parts.history_turns ? `${fmtInt(parts.history_turns)} lượt lịch sử` : 'Không có lịch sử'}
        {` · ${fmtInt(parts.chunks)} đoạn tài liệu`}
        {parts.question_repeats > 1 ? ` · câu hỏi lặp ${parts.question_repeats} lần` : ''}
      </p>
    </div>
  );
}

function Excerpts({ excerpts }) {
  return (
    <div className="perf-table-wrap">
      <table className="perf-table">
        <thead>
          <tr>
            <th>Đoạn</th>
            <th>Tài liệu</th>
            <th className="num">Score</th>
            <th className="num">Ký tự</th>
          </tr>
        </thead>
        <tbody>
          {excerpts.map((e, i) => (
            <tr key={`${e.n}-${i}`}>
              <td className="text-gray-500">{e.n}</td>
              <td className="whitespace-normal break-words min-w-[14rem]">{e.file || DASH}</td>
              <td className="num">{isNum(e.score) ? fmtNum(e.score, 3) : DASH}</td>
              <td className="num">{fmtInt(e.chars)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Detail({ row, detail }) {
  const segments = list(detail.prompt_segments);
  const parts = detail.prompt_parts;
  const excerpts = list(detail.excerpts);
  const question = detail.question || row.question;

  const copyInput = async () => {
    const message = segments.map((s) => s.text).join('');
    const text = detail.system_prompt ? `[SYSTEM]\n${detail.system_prompt}\n\n[USER]\n${message}` : message;
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Đã sao chép toàn bộ input.');
    } catch {
      toast.error('Trình duyệt không cho sao chép.');
    }
  };

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Stat label="Input tokens" value={fmtInt(row.input_tokens)} />
        <Stat label="Output tokens" value={fmtInt(row.output_tokens)} />
        <Stat label="Chi phí" value={fmtUsd(row.cost, { small: true })} />
        <Stat label="Tin nhắn gửi model" value={fmtInt(parts?.chars)} hint="ký tự, chưa gồm system prompt" />
      </div>

      <TextBlock title="Câu hỏi" note={question ? `${fmtInt(question.length)} ký tự` : null} text={question || DASH} color={SERIES[2]} />

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-gray-800">Toàn bộ input gửi cho LLM</h3>
          {segments.length > 0 && (
            <button type="button" onClick={copyInput} className="perf-btn-secondary text-xs">
              <FaCopy aria-hidden="true" /> Sao chép input
            </button>
          )}
        </div>
        {parts && <Composition parts={parts} />}
        <TextBlock
          title="System prompt của môn"
          note="Từ cấu hình chatbot hiện tại; MBA_API ghép thêm quy tắc chung khi gửi. Langfuse không lưu system prompt."
          text={detail.system_prompt || `Không tìm thấy system prompt của môn ${detail.source || ''}.`.trim()}
          color={SYSTEM_COLOR}
        />
        {segments.length === 0 ? (
          <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-600">Langfuse không có tin nhắn gửi model của request này.</p>
        ) : segments.map((s, i) => (
          <TextBlock
            // eslint-disable-next-line react/no-array-index-key
            key={i}
            title={(SEGMENTS[s.kind] || SEGMENTS.other).label}
            note={`${fmtInt(s.text.length)} ký tự`}
            text={s.text}
            color={(SEGMENTS[s.kind] || SEGMENTS.other).color}
          />
        ))}
      </section>

      {excerpts.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-base font-bold text-gray-800">Tài liệu truy xuất</h3>
          <Excerpts excerpts={excerpts} />
        </section>
      )}

      <TextBlock
        title="Câu trả lời của chatbot"
        note={detail.answer ? `${fmtInt(detail.answer.length)} ký tự` : null}
        text={detail.answer || DASH}
      />
    </>
  );
}

/** `returnFocusTo`: the control that opened the popup (a mouse click does not focus a button in Safari). */
export default function QuestionDialog({ row, returnFocusTo, traceUrlBase, hideIds, onClose }) {
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: true, error: '', detail: null });
  const traceId = row?.trace_id;

  useEffect(() => {
    let cancelled = false;
    setState({ loading: true, error: '', detail: null });
    fetchTraceDetail(traceId).then(
      (detail) => { if (!cancelled) setState({ loading: false, error: '', detail }); },
      (err) => { if (!cancelled) setState({ loading: false, error: err?.message || 'Không tải được chi tiết.', detail: null }); },
    );
    return () => { cancelled = true; };
  }, [traceId, attempt]);

  // Focus the panel, close on Escape, keep the page behind still; give focus back on close.
  useEffect(() => {
    const opener = returnFocusTo || document.activeElement;
    panelRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="perf-dialog fixed inset-0 z-[60] flex items-start sm:items-center justify-center p-2 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="perf-question-title"
    >
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative flex max-h-[calc(100vh-1rem)] sm:max-h-[90vh] w-full max-w-4xl flex-col rounded-lg bg-white shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="perf-question-title" className="text-lg font-bold text-gray-800">Chi tiết câu hỏi</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500">
              <span>{fmtDateTime(row.time)}</span>
              <span aria-hidden="true">·</span>
              <UserId row={row} hideIds={hideIds} />
              <span aria-hidden="true">·</span>
              <span>{row.course_name && row.course_name !== row.course ? `${row.course_name} (${row.course})` : row.course || DASH}</span>
              {row.model && (<><span aria-hidden="true">·</span><span className="font-mono">{row.model}</span></>)}
            </p>
          </div>
          <button type="button" onClick={onClose} className="perf-btn-ghost btn-square flex-none" aria-label="Đóng chi tiết câu hỏi">
            <FaTimes />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {state.loading && (
            <p className="flex items-center gap-2 text-sm text-gray-600" role="status">
              <FaSpinner className="animate-spin" aria-hidden="true" /> Đang tải chi tiết từ Langfuse...
            </p>
          )}
          {state.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
              {state.error}{' '}
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="underline font-semibold">Thử lại</button>
            </div>
          )}
          {state.detail && <Detail row={row} detail={state.detail} />}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-gray-200 px-5 py-3">
          <TraceLink base={traceUrlBase} traceId={row.trace_id} />
          <button type="button" onClick={onClose} className="perf-btn-secondary">Đóng</button>
        </div>
      </div>
    </div>
  );
}
