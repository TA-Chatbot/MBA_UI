import React, { useId } from "react";
import { FaCheckCircle, FaComments } from "react-icons/fa";

// The visual room: the group's bots sit round a table, each with its latest line from the current question above it,
// and the lead's board on the table. It only reads the messages GroupChat already holds.

const plain = (text = "") => text.replace(/[*_#>`]/g, "").replace(/\s+/g, " ").trim();

const clamp = (lines) => ({ display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical", overflow: "hidden" });

// Seats on an arc behind the table, the lead first on the left; percentages of the scene.
const seat = (i, count) => {
  const angle = ((200 + (count > 1 ? (i * 140) / (count - 1) : 70)) * Math.PI) / 180;
  return { left: `${50 + 37 * Math.cos(angle)}%`, top: `${73 + 26 * Math.sin(angle)}%` };
};

const Robot = ({ color, label, star, speaking }) => {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 120 140" className="w-24 h-28 xl:w-28 xl:h-32" aria-hidden="true"
      style={{ filter: speaking ? `drop-shadow(0 0 14px ${color})` : "drop-shadow(0 8px 12px rgba(0,0,0,.45))",
        animation: speaking ? "groupRoomBob 1.1s ease-in-out infinite" : undefined }}>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c9d1e1" />
        </linearGradient>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1e293b" />
          <stop offset="1" stopColor="#020617" />
        </linearGradient>
      </defs>
      <rect x="24" y="84" width="12" height="28" rx="6" fill={`url(#${id}s)`} transform="rotate(14 30 86)" />
      <rect x="84" y="84" width="12" height="28" rx="6" fill={`url(#${id}s)`}
        transform={speaking ? "rotate(-150 90 88)" : "rotate(-14 90 86)"} />
      <rect x="36" y="80" width="48" height="44" rx="18" fill={`url(#${id}s)`} />
      <circle cx="60" cy="101" r="12" fill={color} />
      {star ? (
        <path d="M60 93l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill="#fff" />
      ) : (
        <text x="60" y="104.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#fff" fontFamily="system-ui, sans-serif">{label}</text>
      )}
      <circle cx="22" cy="46" r="10" fill={`url(#${id}s)`} stroke={color} strokeWidth="4" />
      <circle cx="98" cy="46" r="10" fill={`url(#${id}s)`} stroke={color} strokeWidth="4" />
      <rect x="26" y="12" width="68" height="64" rx="30" fill={`url(#${id}s)`} />
      <rect x="33" y="24" width="54" height="40" rx="17" fill={`url(#${id}v)`} />
      <path d="M44 45q6-7 12 0M64 45q6-7 12 0" stroke={color} strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d={speaking ? "M54 53q6 7 12 0z" : "M54 54q6 5 12 0"} stroke={color} strokeWidth="2.5" strokeLinecap="round"
        fill={speaking ? color : "none"} />
    </svg>
  );
};

const Seat = ({ position, look, name, text, speaking, dim, onOpen }) => (
  <div className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center" style={position}>
    {text && (
      <button
        type="button"
        onClick={onOpen}
        className="relative mb-2 w-44 xl:w-52 text-left rounded-2xl border border-white/15 bg-slate-900/75 backdrop-blur px-3 py-2 shadow-lg hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
        title="Xem đầy đủ trong chế độ chat"
      >
        <span className="block text-[12px] font-semibold mb-0.5" style={{ color: look.light }}>{name}</span>
        <span className="block text-[13px] leading-5 text-slate-100" style={clamp(4)}>{text}</span>
        <span className="absolute left-1/2 -bottom-1.5 w-3 h-3 -translate-x-1/2 rotate-45 border-b border-r border-white/15 bg-slate-900/75" />
      </button>
    )}
    <div className={dim ? "opacity-60" : ""}>
      <Robot color={look.hex} label={look.label} star={look.star} speaking={speaking} />
    </div>
  </div>
);

const GroupRoom = ({ members, messages, busy, styleOf, labelOf, shortName, leadName, onAsk, onOpenChat }) => {
  const lastUser = messages.map((m) => m.role).lastIndexOf("user");
  const run = lastUser >= 0 ? messages.slice(lastUser + 1) : [];
  const question = lastUser >= 0 ? messages[lastUser].text : "";
  const latest = (source) =>
    [...run].reverse().find((m) => m.source === source && (m.role === "bot" || (m.role === "backstage" && m.kind === "note")));
  const plan = run.find((m) => m.role === "backstage" && m.kind === "step");
  const summary = latest("lead");
  const board = [...run].reverse().find((m) => m.role === "board");

  const leadText = summary?.text
    || (plan ? `Phân công: ${plan.text}` : busy ? "Để mình xem câu này giao cho ai…" : !question ? "Nhắn một câu để cả nhóm bàn nhé." : "");
  const seats = [
    { source: "lead", name: leadName, text: plain(leadText), speaking: Boolean(summary?.streaming) || (busy && !plan), look: { ...styleOf("lead"), star: true } },
    ...members.map((m) => {
      const line = latest(m.source);
      return {
        source: m.source,
        name: shortName(m.name),
        text: line ? plain(line.text) || "…" : "",
        speaking: Boolean(line?.streaming),
        dim: Boolean(question) && !line,
        look: { ...styleOf(m.source), label: labelOf(m.name) },
      };
    }),
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-950">
      <style>{"@keyframes groupRoomBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}"
        + "@media (prefers-reduced-motion: reduce){[style*=groupRoomBob]{animation:none!important}}"}</style>
      <section
        aria-label="Phòng họp của nhóm"
        className="relative flex-1 min-h-[520px] overflow-hidden bg-[radial-gradient(ellipse_at_50%_85%,rgba(220,38,38,0.22),transparent_55%),radial-gradient(ellipse_at_20%_10%,rgba(99,102,241,0.18),transparent_45%),linear-gradient(to_bottom,#0f172a,#020617)]"
      >
        {question && (
          <p className="absolute top-3 left-4 max-w-[30%] truncate rounded-full bg-white/10 px-4 py-1.5 text-sm text-slate-200" title={question}>
            Bạn hỏi: {question}
          </p>
        )}
        {seats.map((s, i) => (
          <Seat key={s.source} position={seat(i, seats.length)} look={s.look} name={s.name} text={s.text}
            speaking={s.speaking} dim={s.dim} onOpen={onOpenChat} />
        ))}
        <div className="absolute left-1/2 bottom-[4%] -translate-x-1/2 w-[72%] h-[30%] rounded-[50%] bg-gradient-to-b from-slate-700 to-slate-900 ring-1 ring-white/10 shadow-[0_0_60px_rgba(220,38,38,0.35)]" />
        <div className="absolute left-1/2 bottom-[9%] -translate-x-1/2 w-[34%] min-w-[260px] rounded-xl border border-white/20 bg-white/10 backdrop-blur px-4 py-3 text-slate-100">
          {board ? (
            <>
              <p className="font-semibold mb-1.5">{board.text}</p>
              <ul className="space-y-1 text-sm">
                {(board.points || []).map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <FaCheckCircle className="mt-0.5 shrink-0 text-red-400" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-slate-300">
              {busy ? "Nhóm đang thảo luận…" : question ? "Cuộc trao đổi nằm trong chế độ chat." : "Bảng kế hoạch của nhóm sẽ hiện ở đây."}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenChat}
          className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/20"
        >
          <FaComments aria-hidden="true" /> Đọc đầy đủ
        </button>
      </section>
      {board?.next?.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-white/10" aria-label="Câu hỏi gợi ý tiếp theo">
          {board.next.map((q) => (
            <button
              key={q}
              type="button"
              disabled={busy}
              onClick={() => onAsk(q)}
              className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-slate-100 hover:bg-white/15 disabled:opacity-40"
            >
              {q}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default GroupRoom;
