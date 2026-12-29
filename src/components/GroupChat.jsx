import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { FaChevronRight, FaComments, FaPaperPlane, FaStar, FaTrash, FaUsers } from "react-icons/fa";
import { API_ENDPOINTS } from "../config/api";
import GroupRoom from "./GroupRoom";

const MAX_MEMBERS = 4;

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("access_token")}`,
  "Content-Type": "application/json",
});

const errorDetail = async (response, fallback) => {
  const data = await response.json().catch(() => ({}));
  return typeof data.detail === "string" ? data.detail : fallback;
};

export const CreateGroupModal = ({ chatbots, onClose, onCreated }) => {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const toggle = (source) =>
    setPicked((prev) =>
      prev.includes(source) ? prev.filter((s) => s !== source) : prev.length >= MAX_MEMBERS ? prev : [...prev, source]
    );

  const submit = async () => {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(API_ENDPOINTS.BOT_GROUPS, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ name, members: picked }),
      });
      if (!response.ok) throw new Error(await errorDetail(response, "Không tạo được nhóm."));
      onCreated(await response.json());
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const q = query.trim().toLowerCase();
  const visible = chatbots.filter((b) => `${b.source} ${b.name}`.toLowerCase().includes(q));

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50" role="dialog" aria-modal="true" aria-labelledby="create-group-title">
      <div className="bg-white rounded-lg w-full max-w-md m-4 p-5 flex flex-col max-h-[85vh]">
        <h3 id="create-group-title" className="text-lg font-semibold mb-3">Tạo nhóm chatbot</h3>
        <label htmlFor="group-name" className="text-sm text-gray-600 mb-1">Tên nhóm (không bắt buộc)</label>
        <input
          id="group-name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          className="border border-gray-300 rounded-lg px-3 py-2 mb-3 focus:outline-none focus:ring-2 focus:ring-red-500"
        />
        <p className="text-sm text-gray-600 mb-1">Chọn từ 2 đến {MAX_MEMBERS} chatbot ({picked.length}/{MAX_MEMBERS})</p>
        <input
          placeholder="Tìm môn..."
          aria-label="Tìm môn"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="border border-gray-300 rounded-lg px-3 py-2 mb-2 focus:outline-none focus:ring-2 focus:ring-red-500"
        />
        <div className="overflow-y-auto flex-1 border border-gray-200 rounded-lg min-h-[8rem]">
          {visible.map((b) => {
            const checked = picked.includes(b.source);
            return (
              <label key={b.source} className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50 cursor-pointer">
                <input type="checkbox" checked={checked} disabled={!checked && picked.length >= MAX_MEMBERS} onChange={() => toggle(b.source)} />
                <span className="truncate">{b.source} - {b.name}</span>
              </label>
            );
          })}
        </div>
        {error && <p className="text-sm text-red-600 mt-2" role="alert">{error}</p>}
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-gray-700 hover:bg-gray-100">Huỷ</button>
          <button
            type="button"
            onClick={submit}
            disabled={picked.length < 2 || saving}
            className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
          >
            {saving ? "Đang tạo..." : "Tạo nhóm"}
          </button>
        </div>
      </div>
    </div>
  );
};

// One identity per member, carried by the avatar and the name; bubbles stay neutral like a messaging app.
// hex / light: the same colours for the robots of the visual room (light reads on its dark background).
const MEMBER_STYLES = [
  { avatar: "bg-blue-600", name: "text-blue-700", hex: "#2563eb", light: "#60a5fa" },
  { avatar: "bg-emerald-600", name: "text-emerald-700", hex: "#059669", light: "#34d399" },
  { avatar: "bg-amber-500", name: "text-amber-700", hex: "#f59e0b", light: "#fbbf24" },
  { avatar: "bg-violet-600", name: "text-violet-700", hex: "#7c3aed", light: "#a78bfa" },
];
const LEAD_STYLE = { avatar: "bg-red-700", name: "text-red-700", hex: "#dc2626", light: "#f87171" };
const LEAD_NAME = "Trưởng nhóm";

const shortName = (name = "") => name.replace(/\s*\([^)]*\)/g, "").trim() || name;

const initials = (name) =>
  shortName(name)
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

const markdownParts = {
  p: (props) => <p className="my-0.5" {...props} />,
  ul: (props) => <ul className="list-disc pl-5 my-1" {...props} />,
  ol: (props) => <ol className="list-decimal pl-5 my-1" {...props} />,
};

// Bubble geometry after OpenMausBot's Simple mode: 15/22 text, 18px corners, at most 560px or 80% of the column.
const BUBBLE_SHAPE = "w-fit max-w-full rounded-[18px] px-3 py-[7px] text-[15px] leading-[22px] break-words";
const BUBBLE_MAX = "max-w-[min(560px,80%)]";
const BLOCK_MARKDOWN = /^ {0,3}(?:[-*+]|\d{1,3}[.)]) \S|^ {0,3}#{1,6} \S|^ {0,3}(?:```|~~~)|^ {0,3}> ?\S|\| *:?-{3,}/m;

// Each paragraph of a reply is its own chat bubble; a reply with a list, heading, code or table stays one block.
const chatParts = (text) =>
  BLOCK_MARKDOWN.test(text) ? [text] : text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);

const memberStyle = (members, source) => {
  if (source === "lead") return LEAD_STYLE;
  const index = members.findIndex((m) => m.source === source);
  return MEMBER_STYLES[Math.max(0, index) % MEMBER_STYLES.length];
};

const Avatar = ({ members, source, name, size = "w-8 h-8 text-xs" }) => (
  <div
    className={`${size} rounded-full ${memberStyle(members, source).avatar} text-white font-semibold flex items-center justify-center shrink-0 ring-2 ring-white`}
    aria-hidden="true"
  >
    {source === "lead" ? <FaStar className="w-1/2 h-1/2" /> : initials(name)}
  </div>
);

// Two overlapping member avatars and "+n", as a group shows in a contact list.
export const GroupAvatar = ({ members }) => (
  <div className="relative w-10 h-10 shrink-0" aria-hidden="true">
    {members.slice(0, 2).map((m, i) => (
      <div key={m.source} className={`absolute ${i === 0 ? "top-0 left-0" : "bottom-0 right-0"}`}>
        <Avatar members={members} source={m.source} name={m.name} size="w-6 h-6 text-[10px]" />
      </div>
    ))}
    {members.length > 2 && (
      <span className="absolute -bottom-1 -left-1 rounded-full bg-gray-700 text-white text-[10px] font-semibold px-1 ring-2 ring-white">
        +{members.length - 2}
      </span>
    )}
  </div>
);

const TypingDots = () => (
  <span className="inline-flex gap-0.5" aria-hidden="true">
    {[0, 150, 300].map((delay) => (
      <span key={delay} className="w-1 h-1 rounded-full bg-gray-400 motion-safe:animate-bounce" style={{ animationDelay: `${delay}ms` }} />
    ))}
  </span>
);

// The bots' work before they answer: the lead's assignment and their private notes to each other.
const Backstage = ({ members, items, open, done, seconds, onToggle }) => {
  const noteCount = items.filter((x) => x.kind === "note").length;
  const finished = noteCount ? `Nhóm đã trao đổi · ${noteCount} tin` : "Nhóm đã chuẩn bị";
  const label = done ? `${finished}${seconds ? ` · ${seconds}s` : ""}` : "Nhóm đang làm việc";
  return (
    <div className="mt-3 w-fit max-w-[min(560px,90%)] rounded-xl bg-gray-50 ring-1 ring-black/5 text-[13px] leading-5 text-gray-600">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex items-center gap-2 px-3 py-1.5 text-left font-medium text-gray-600 hover:text-gray-900"
      >
        <FaChevronRight className={`w-2.5 h-2.5 motion-safe:transition-transform ${open ? "rotate-90" : ""}`} aria-hidden="true" />
        <span>{label}</span>
        {!done && <TypingDots />}
      </button>
      {open && (
        <ul className="px-3 pb-2.5 space-y-1.5">
          {items.map((x, j) =>
            x.kind === "note" ? (
              <li key={j} className="flex items-start gap-2">
                <Avatar members={members} source={x.source} name={x.name} size="w-5 h-5 text-[9px]" />
                <div className="min-w-0">
                  <span className={`font-semibold ${memberStyle(members, x.source).name}`}>
                    {x.name} → {x.to}
                  </span>
                  <p className="whitespace-pre-wrap break-words text-gray-700">{x.text || (x.streaming && <TypingDots />)}</p>
                </div>
              </li>
            ) : (
              <li key={j} className="flex items-start gap-2 text-gray-500">
                <span className="w-5 shrink-0 flex justify-center pt-2" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
                </span>
                <span>{x.text}</span>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  );
};

// A step event replaces the line with the same key in the current run (after the last question), else adds one.
const upsertStep = (messages, { key, text }) => {
  const runStart = messages.map((m) => m.role).lastIndexOf("user") + 1;
  const index = messages.findIndex((m, i) => i >= runStart && m.role === "backstage" && m.key === key);
  if (index < 0) return [...messages, { role: "backstage", kind: "step", key, text }];
  const next = [...messages];
  next[index] = { ...next[index], text };
  return next;
};

const GroupChat = ({ group, onDeleted }) => {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [openSources, setOpenSources] = useState(() => new Set());
  const [panels, setPanels] = useState({}); // backstage panel index -> open, once the student toggles it
  // The visual room needs the width of a desktop; phones stay in chat.
  const [view, setView] = useState(() => (window.innerWidth >= 1024 ? "room" : "chat"));
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const runStart = useRef(null);
  const members = group.members;

  const mention = (source) => {
    setInput((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}@${source} `);
    inputRef.current?.focus();
  };

  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setPanels({});
    setError("");
    fetch(`${API_ENDPOINTS.BOT_GROUPS}/${group.id}/messages`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => !cancelled && setMessages(data.messages || []))
      .catch(() => !cancelled && setError("Không tải được tin nhắn của nhóm."));
    return () => {
      cancelled = true;
    };
  }, [group.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const patchLast = (patch) =>
    setMessages((prev) => {
      const next = [...prev];
      next[next.length - 1] = { ...next[next.length - 1], ...patch(next[next.length - 1]) };
      return next;
    });

  const handleEvent = (ev) => {
    if (ev.type === "board") {
      const { title, points, next } = ev;
      setMessages((prev) => [...prev, { role: "board", text: title, points, next }]);
    } else if (ev.type === "message") {
      setMessages((prev) => [...prev, ev.message]);
    } else if (ev.type === "step") {
      setMessages((prev) => upsertStep(prev, ev));
    } else if (ev.type === "bot_start" && ev.kind === "note") {
      const { source, name, to } = ev;
      setMessages((prev) => [...prev, { role: "backstage", kind: "note", source, name, to, text: "", streaming: true }]);
    } else if (ev.type === "bot_start") {
      const { source, name, kind } = ev;
      const seconds = runStart.current ? Math.round((Date.now() - runStart.current) / 1000) : null;
      runStart.current = null;
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        // The first public reply closes the backstage: stamp how long the bots worked on it.
        if (seconds !== null && last?.role === "backstage") next[next.length - 1] = { ...last, seconds };
        return [...next, { role: "bot", source, name, kind, text: "", streaming: true }];
      });
    } else if (ev.type === "delta") {
      patchLast((m) => ({ text: m.text + ev.text }));
    } else if (ev.type === "bot_end") {
      patchLast(() => ({ streaming: false, sources: ev.sources || [] }));
    } else if (ev.type === "error") {
      setError(ev.message);
    }
  };

  const send = async (preset) => {
    const text = (typeof preset === "string" ? preset : input).trim();
    if (!text || busy) return;
    setInput("");
    setBusy(true);
    setError("");
    runStart.current = Date.now();
    setMessages((prev) => [...prev, { role: "user", text }]);
    try {
      const response = await fetch(`${API_ENDPOINTS.BOT_GROUPS}/${group.id}/chat`, {
        method: "POST",
        headers: { ...authHeaders(), Accept: "text/event-stream" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok || !response.body) throw new Error(await errorDetail(response, `Lỗi ${response.status}`));
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, "\n");
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const line = part.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          try {
            handleEvent(JSON.parse(line.slice(5)));
          } catch {
            // ignore a malformed event, keep reading the stream
          }
        }
      }
    } catch (e) {
      setError(e.message || "Không gửi được tin nhắn.");
    } finally {
      // A turn cut off by an error never gets bot_end: drop its empty row and stop the rest from looking live.
      setMessages((prev) => prev.filter((m) => !(m.streaming && !m.text)).map((m) => (m.streaming ? { ...m, streaming: false } : m)));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Xoá nhóm "${group.name}" và toàn bộ tin nhắn?`)) return;
    const response = await fetch(`${API_ENDPOINTS.BOT_GROUPS}/${group.id}`, { method: "DELETE", headers: authHeaders() });
    if (response.ok) onDeleted(group.id);
    else setError("Không xoá được nhóm.");
  };

  const toggleSources = (index) =>
    setOpenSources((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  // Who is writing right now, shown above the input like a messaging app's typing line.
  const writer = [...messages].reverse().find((m) => m.streaming);
  const lastStep = messages
    .slice(messages.map((m) => m.role).lastIndexOf("user") + 1)
    .reverse()
    .find((m) => m.role === "backstage" && m.kind === "step");
  const idleStatus = lastStep?.text.endsWith("…")
    ? lastStep.text.slice(0, -1)
    : lastStep
      ? "Nhóm đang làm việc"
      : `${LEAD_NAME} đang phân công`;
  const writerStatus = writer?.kind === "note" ? `${writer.name} đang nhắn riêng cho nhóm` : `${writer?.name} đang trả lời`;
  const status = busy ? (writer ? writerStatus : idleStatus) : "";

  const renderBackstage = (i) => {
    let end = i;
    while (messages[end + 1]?.role === "backstage") end += 1;
    const items = messages.slice(i, end + 1);
    const done = end + 1 < messages.length || !busy;
    const open = panels[i] ?? !done;
    return (
      <Backstage
        key={i}
        members={members}
        items={items}
        open={open}
        done={done}
        seconds={items[items.length - 1].seconds}
        onToggle={() => setPanels((prev) => ({ ...prev, [i]: !open }))}
      />
    );
  };

  const renderBot = (m, i) => {
    if (m.streaming && !m.text) return null;
    const style = memberStyle(members, m.source);
    const next = messages[i + 1];
    const prev = messages[i - 1];
    const sameAsPrev = prev?.role === "bot" && prev.source === m.source;
    const sameAsNext = next?.role === "bot" && next.source === m.source && (next.text || !next.streaming);
    const parts = chatParts(m.text);
    return (
      <div key={i} className={`flex items-end gap-2 ${sameAsPrev ? "mt-1" : "mt-4"}`}>
        {sameAsNext ? <div className="w-8 shrink-0" /> : <Avatar members={members} source={m.source} name={m.name} />}
        <div className={`min-w-0 flex flex-col items-start gap-1 ${BUBBLE_MAX}`}>
          {!sameAsPrev && <div className={`text-[13px] font-semibold px-1 ${style.name}`}>{m.name}</div>}
          {parts.map((part, j) => {
            const inRun = parts.length > 1 || sameAsPrev || sameAsNext;
            const lastPart = j === parts.length - 1;
            return (
              <div
                key={j}
                className={`${BUBBLE_SHAPE} ${inRun ? "rounded-bl-[6px]" : ""} ${
                  m.source === "lead" ? "bg-red-50 ring-1 ring-red-100" : "bg-gray-100 ring-1 ring-black/5"
                } text-gray-900`}
              >
                <ReactMarkdown components={markdownParts}>{part}</ReactMarkdown>
                {/* Inside the last bubble so the avatar lines up with its bottom edge. */}
                {lastPart && !m.streaming && m.sources?.length > 0 && (
                  <div className="mt-0.5">
                    <button
                      type="button"
                      onClick={() => toggleSources(i)}
                      className="text-xs text-gray-400 hover:text-gray-600 hover:underline underline-offset-2"
                      aria-expanded={openSources.has(i)}
                    >
                      Nguồn ({m.sources.length})
                    </button>
                    {openSources.has(i) && (
                      <ul className="mt-1 space-y-0.5 text-xs text-gray-500">
                        {m.sources.map((src) => (
                          <li key={src} className="truncate" title={src}>
                            {/^https?:\/\//.test(src) ? (
                              <a href={src} target="_blank" rel="noopener noreferrer" className="hover:underline">
                                {src.split("/")[2].replace(/^www\./, "")}
                              </a>
                            ) : (
                              src
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const memberButton = (m) => (
    <button
      type="button"
      key={m.source}
      onClick={() => mention(m.source)}
      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-100 w-full"
      title={`Hỏi riêng ${shortName(m.name)} (@${m.source})`}
    >
      <Avatar members={members} source={m.source} name={m.name} size="w-7 h-7 text-[11px]" />
      <span className="min-w-0">
        <span className="block truncate">{shortName(m.name)}</span>
        <span className="block text-xs text-gray-400">@{m.source}</span>
      </span>
    </button>
  );

  return (
    <div className="flex-1 flex min-h-0 bg-white">
      <div className="flex-1 flex flex-col min-w-0">
        <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto px-3 py-2 border-b border-gray-200">
          {members.map((m) => (
            <button
              type="button"
              key={m.source}
              onClick={() => mention(m.source)}
              className="flex items-center gap-1.5 rounded-full border border-gray-200 pl-0.5 pr-2.5 py-0.5 text-sm text-gray-700 whitespace-nowrap"
              title={`Hỏi riêng ${shortName(m.name)} (@${m.source})`}
            >
              <Avatar members={members} source={m.source} name={m.name} size="w-6 h-6 text-[10px]" />
              {shortName(m.name)}
            </button>
          ))}
          <button type="button" onClick={remove} className="ml-auto p-2 text-gray-400 hover:text-red-600" aria-label="Xoá nhóm" title="Xoá nhóm">
            <FaTrash />
          </button>
        </div>

        <div className="hidden lg:flex items-center justify-end gap-1 px-4 pt-2 pb-1" role="group" aria-label="Cách xem nhóm">
          {[["room", "Trực quan", FaUsers], ["chat", "Chat", FaComments]].map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              aria-pressed={view === key}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ${
                view === key ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        {view === "room" && (
          <div className="hidden lg:flex flex-1 min-h-0">
            <GroupRoom
              members={members}
              messages={messages}
              busy={busy}
              styleOf={(source) => memberStyle(members, source)}
              labelOf={initials}
              shortName={shortName}
              leadName={LEAD_NAME}
              onAsk={send}
              onOpenChat={() => setView("chat")}
            />
          </div>
        )}

        <div className={`flex-1 overflow-y-auto px-4 pb-4 ${view === "room" ? "lg:hidden" : ""}`} aria-live="polite">
          <div className="max-w-3xl mx-auto">
            {messages.length === 0 && !error && (
              <p className="text-center text-gray-500 text-sm mt-12">
                Nhắn một câu cho cả nhóm. Các trợ giảng sẽ bàn riêng với nhau (bạn xem được họ bàn gì) rồi trả lời. Muốn
                hỏi riêng một bạn thì gõ @mã môn.
              </p>
            )}
            {messages.map((m, i) => {
              if (m.role === "board") {
                if (i !== messages.map((x) => x.role).lastIndexOf("board") || !m.next?.length) return null;
                return (
                  <div key={i} className="flex flex-wrap gap-2 mt-3 ml-10" aria-label="Câu hỏi gợi ý tiếp theo">
                    {m.next.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={busy}
                        onClick={() => send(q)}
                        className="rounded-full border border-gray-200 px-3 py-1 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                );
              }
              if (m.role === "note") {
                return <p key={i} className="text-center text-xs text-gray-400 mt-4">{m.text}</p>;
              }
              if (m.role === "backstage") {
                return messages[i - 1]?.role === "backstage" ? null : renderBackstage(i);
              }
              if (m.role === "user") {
                return (
                  <div key={i} className="flex justify-end mt-4">
                    <div className={`${BUBBLE_SHAPE} ${BUBBLE_MAX} bg-red-600 text-white whitespace-pre-wrap`}>
                      {m.text}
                    </div>
                  </div>
                );
              }
              return renderBot(m, i);
            })}
            {error && <p className="text-sm text-red-600 text-center mt-4" role="alert">{error}</p>}
            <div ref={endRef} />
          </div>
        </div>

        <div className="px-4 pb-3">
          <div className="max-w-3xl mx-auto">
            <div className="h-5 flex items-center gap-2 text-xs text-gray-500 ml-1" aria-live="polite">
              {status && (
                <>
                  <span>{status}</span>
                  <TypingDots />
                </>
              )}
            </div>
            <form
              className="flex items-center gap-2 rounded-full border border-gray-300 bg-white pl-4 pr-1.5 py-1.5 focus-within:ring-2 focus-within:ring-red-500"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                maxLength={2000}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder={`Nhắn cho ${group.name}`}
                aria-label="Tin nhắn cho nhóm"
                className="flex-1 resize-none bg-transparent py-1 text-sm focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="bg-red-600 text-white rounded-full w-9 h-9 flex items-center justify-center hover:bg-red-700 disabled:opacity-40"
                aria-label="Gửi"
              >
                <FaPaperPlane className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>

      <aside className={`hidden ${view === "room" ? "" : "lg:flex"} w-64 flex-col border-l border-gray-200 px-3 py-5`} aria-label="Thành viên nhóm">
        <div className="flex flex-col items-center text-center mb-5">
          <GroupAvatar members={members} />
          <h3 className="mt-2 font-semibold text-gray-800">{group.name}</h3>
          <p className="text-xs text-gray-500">{members.length} trợ giảng và {LEAD_NAME}</p>
        </div>
        <p className="text-xs font-medium text-gray-500 px-2 mb-1">Thành viên</p>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 px-2 py-1.5 text-sm text-gray-700">
            <Avatar members={members} source="lead" name={LEAD_NAME} size="w-7 h-7 text-[11px]" />
            <span className="min-w-0">
              <span className="block">{LEAD_NAME}</span>
              <span className="block text-xs text-gray-400">phân công, tóm lại khi cần</span>
            </span>
          </div>
          {members.map(memberButton)}
        </div>
        <p className="text-xs text-gray-400 px-2 mt-3">Bấm vào một trợ giảng để hỏi riêng.</p>
        <button
          type="button"
          onClick={remove}
          className="mt-auto flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-gray-500 hover:text-red-600 hover:bg-red-50"
        >
          <FaTrash className="w-3.5 h-3.5" /> Xoá nhóm
        </button>
      </aside>
    </div>
  );
};

export default GroupChat;
