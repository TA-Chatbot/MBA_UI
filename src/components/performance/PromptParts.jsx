// The four parts of the user message mba_api sends to the LLM, in prompt order,
// and a proportion bar for them. Shared by the top input-token table and its popup.
import React from 'react';
import { isNum } from './format';
import { SERIES } from './common';

export const PROMPT_PARTS = [
  { key: 'history', label: 'Lịch sử hội thoại', color: SERIES[1] },
  { key: 'context', label: 'Tài liệu truy xuất', color: SERIES[0] },
  { key: 'question', label: 'Câu hỏi', color: SERIES[2] },
  { key: 'other', label: 'Hướng dẫn trả lời', color: SERIES[3] },
];

/** `values` in PROMPT_PARTS order. */
export function StackBar({ values, label, className = 'h-2.5 w-full' }) {
  const total = values.reduce((s, v) => s + (isNum(v) && v > 0 ? v : 0), 0);
  return (
    <div className={`flex overflow-hidden rounded-full bg-gray-100 ${className}`} role="img" aria-label={label}>
      {total > 0 && PROMPT_PARTS.map((p, i) => (isNum(values[i]) && values[i] > 0 ? (
        <span key={p.key} className="h-full" style={{ width: `${(values[i] * 100) / total}%`, background: p.color }} />
      ) : null))}
    </div>
  );
}
