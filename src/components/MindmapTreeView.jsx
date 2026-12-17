import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FaCompress, FaExpand, FaProjectDiagram, FaSearchMinus, FaSearchPlus, FaUndoAlt } from "react-icons/fa";

const ROOT_COLOR = "#d61f2c";
const BRANCH_COLORS = ["#5b9bff", "#34d3a8", "#f7b32b", "#ab8cff", "#f472b6", "#2dd4ee", "#a8e048", "#fb7185"];
const FIRST_RING = 270; // distance of the main branches from the centre
const RING_STEP = 220; // each deeper level sits this much further out
const SLOT = 150; // room one node needs along its ring
const SQUASH = 1.4; // the rings are ellipses, wider than tall, because the nodes are wider than tall
const ZOOM_MIN = 0.3;
const ZOOM_MAX = 2.5;
const DRAG_START_PX = 4;
const TOOL = "inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2b4a85] bg-[#182d52] px-2 text-xs font-semibold text-slate-100 hover:border-amber-300 disabled:opacity-40";

function buildTree(nodes = []) {
  const cleanNodes = nodes.filter((node) => node?.id);
  const root = cleanNodes.find((node) => node.level === 0 && !node.parent_id)
    || cleanNodes.find((node) => !node.parent_id)
    || cleanNodes[0];
  // Nodes whose parent is missing hang from the root; siblings keep the order they were given in.
  const childrenByParent = cleanNodes.reduce((map, node) => {
    if (root && node === root) return map;
    const parentId = node.parent_id && cleanNodes.some((item) => item.id === node.parent_id)
      ? node.parent_id
      : root?.id;
    if (parentId) (map[parentId] ||= []).push(node);
    return map;
  }, {});
  return { root, childrenByParent };
}

/** Radial layout of the open branches. The root is at (0, 0); every main branch gets a wedge of the circle
 * as wide as the number of ideas under it, and deeper ideas fan out inside their parent's wedge.
 * `offsets` are the distances the reader dragged nodes by; a dragged node takes its sub-branch along. */
export function layout(root, childrenByParent, expanded, offsets = {}) {
  const grow = (node, depth, trail) => {
    const nextTrail = new Set(trail).add(node.id);
    const children = (childrenByParent[node.id] || []).filter((child) => !nextTrail.has(child.id));
    const open = depth === 0 || expanded.has(node.id);
    const kids = open ? children.map((child) => grow(child, depth + 1, nextTrail)) : [];
    return { node, depth, childCount: children.length, open, kids, weight: Math.max(1, kids.reduce((sum, kid) => sum + kid.weight, 0)) };
  };
  const tree = grow(root, 0, new Set());

  const perDepth = [];
  const count = (item) => { perDepth[item.depth] = (perDepth[item.depth] || 0) + 1; item.kids.forEach(count); };
  count(tree);
  const radius = [0];
  for (let depth = 1; depth < perDepth.length; depth += 1) {
    const needed = (perDepth[depth] * SLOT) / (2 * Math.PI * 1.2);
    radius[depth] = Math.max(radius[depth - 1] + (depth === 1 ? FIRST_RING : RING_STEP), needed);
  }

  const placed = [];
  const links = [];
  const place = (item, from, to, color, parent, shiftX, shiftY) => {
    const angle = (from + to) / 2;
    const own = offsets[item.node.id] || { x: 0, y: 0 };
    const dx = shiftX + own.x;
    const dy = shiftY + own.y;
    const row = {
      node: item.node, depth: item.depth, color, childCount: item.childCount, open: item.open, angle,
      x: Math.cos(angle) * radius[item.depth] * SQUASH + dx,
      y: Math.sin(angle) * radius[item.depth] + dy,
    };
    placed.push(row);
    if (parent) links.push({ from: parent, to: row });
    let cursor = from;
    item.kids.forEach((kid, index) => {
      const span = ((to - from) * kid.weight) / item.weight;
      place(kid, cursor, cursor + span, item.depth === 0 ? BRANCH_COLORS[index % BRANCH_COLORS.length] : color, row, dx, dy);
      cursor += span;
    });
  };
  place(tree, -Math.PI / 2, (3 * Math.PI) / 2, ROOT_COLOR, null, 0, 0);
  return { placed, links };
}

// The curve leaves a node along its own outward direction and enters the next one along its direction.
function linkPath({ from, to }) {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const pull = length * 0.38;
  const out = (row) => (row.depth === 0 ? { x: Math.cos(to.angle), y: Math.sin(to.angle) } : { x: Math.cos(row.angle), y: Math.sin(row.angle) });
  const a = out(from);
  const b = { x: Math.cos(to.angle), y: Math.sin(to.angle) };
  return `M${from.x},${from.y} C${from.x + a.x * pull},${from.y + a.y * pull} ${to.x - b.x * pull},${to.y - b.y * pull} ${to.x},${to.y}`;
}

const clampZoom = (value) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
const roundZoom = (value) => Math.round(value * 100) / 100;

/** `onExpandNode(node)`, when given, asks the AI for deeper sub-ideas of a node (once per node: a node with
 * `expanded_at` already has them) and resolves to how many were added, or null when saved ones were reused. */
export default function MindmapTreeView({ output, title = "Mindmap tổng kết", className = "", onExpandNode }) {
  const nodes = output?.nodes || [];
  const { root, childrenByParent } = useMemo(() => buildTree(nodes), [nodes]);
  // The root and its main branches show first; a branch opens with its +/− button.
  const [expanded, setExpanded] = useState(() => new Set());
  const [offsets, setOffsets] = useState({});
  const diagram = useMemo(() => (root ? layout(root, childrenByParent, expanded, offsets) : null), [root, childrenByParent, expanded, offsets]);
  const [selectedId, setSelectedId] = useState(null);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [full, setFull] = useState(false);
  const [deepening, setDeepening] = useState(false);
  const [notice, setNotice] = useState(null);
  const boxRef = useRef(null);
  const gesture = useRef(null);
  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;
  const viewRef = useRef(view);
  viewRef.current = view;
  const suppressClick = useRef(false);

  const boxSize = () => {
    const box = boxRef.current;
    return { width: box?.clientWidth || 900, height: box?.clientHeight || 560 };
  };

  // Zoom and move so that every open node is in view, never zooming in past 100%.
  const fit = useCallback(() => {
    const { placed } = diagramRef.current || { placed: [] };
    if (!placed.length) return;
    const { width, height } = boxSize();
    const xs = placed.map((row) => row.x);
    const ys = placed.map((row) => row.y);
    const left = Math.min(...xs) - 110;
    const right = Math.max(...xs) + 110;
    const top = Math.min(...ys) - 50;
    const bottom = Math.max(...ys) + 50;
    const zoom = roundZoom(Math.min(1, clampZoom(Math.min(width / (right - left), height / (bottom - top)))));
    setView({ zoom, x: width / 2 - ((left + right) / 2) * zoom, y: height / 2 - ((top + bottom) / 2) * zoom });
  }, []);

  // A new map opens centred, and so does the map when it goes full screen or back.
  useLayoutEffect(() => {
    if (root) { setOffsets({}); fit(); }
  }, [root?.id, full]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!full) return undefined;
    const leave = (event) => { if (event.key === "Escape") setFull(false); };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [full]);

  // The mouse wheel zooms around the pointer, so it must stop the page from scrolling.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const wheel = (event) => {
      event.preventDefault();
      const rect = box.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      setView((current) => {
        const zoom = roundZoom(clampZoom(current.zoom * Math.exp(-event.deltaY * 0.0015)));
        const ratio = zoom / current.zoom;
        return { zoom, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio };
      });
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
  }, [root?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!root) return null;
  const selected = nodes.find((node) => node.id === selectedId) || root;
  const toggle = (id) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const zoomBy = (factor) => setView((current) => {
    const { width, height } = boxSize();
    const zoom = roundZoom(clampZoom(current.zoom * factor));
    const ratio = zoom / current.zoom;
    return { zoom, x: width / 2 - (width / 2 - current.x) * ratio, y: height / 2 - (height / 2 - current.y) * ratio };
  });
  const rearrange = () => { setOffsets({}); window.requestAnimationFrame(fit); };

  async function deepen() {
    const node = selected;
    setDeepening(true);
    setNotice(null);
    try {
      const added = await onExpandNode(node);
      setExpanded((current) => new Set(current).add(node.id));
      setNotice({ tone: "ok", text: added == null ? `"${node.label}" đã được đào sâu trước đó.` : added ? `Đã thêm ${added} ý con cho "${node.label}".` : "Tài liệu của môn không có thêm ý nào cho ý này." });
    } catch (error) {
      setNotice({ tone: "error", text: error.message || "Không thể đào sâu ý này" });
    } finally {
      setDeepening(false);
    }
  }

  // One gesture at a time: dragging a node moves it and its sub-branch, dragging the background moves the whole map.
  const begin = (event, nodeId) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (event.target.closest?.("[data-no-drag]")) return;
    event.stopPropagation?.();
    const current = viewRef.current;
    gesture.current = {
      nodeId, startX: event.clientX, startY: event.clientY, moved: false,
      view: current, offset: nodeId ? (offsets[nodeId] || { x: 0, y: 0 }) : null,
    };
    const move = (moveEvent) => {
      const g = gesture.current;
      if (!g) return;
      const dx = moveEvent.clientX - g.startX;
      const dy = moveEvent.clientY - g.startY;
      if (!g.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
      g.moved = true;
      if (g.nodeId) {
        setOffsets((all) => ({ ...all, [g.nodeId]: { x: g.offset.x + dx / g.view.zoom, y: g.offset.y + dy / g.view.zoom } }));
      } else {
        setView({ zoom: g.view.zoom, x: g.view.x + dx, y: g.view.y + dy });
      }
    };
    const end = () => {
      suppressClick.current = Boolean(gesture.current?.moved && gesture.current.nodeId);
      gesture.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (suppressClick.current) setTimeout(() => { suppressClick.current = false; }, 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const select = (id) => { if (!suppressClick.current) setSelectedId(id); };

  return (
    <section className={full ? "fixed inset-0 z-[1000] flex flex-col bg-[#0d1a33]" : `overflow-hidden rounded-2xl border border-[#1a3260] bg-[#0d1a33] shadow-lg ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1a3260] bg-[#10213f] px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1a3260] text-amber-300"><FaProjectDiagram aria-hidden="true" /></span>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-300">{title}</div>
            <h3 className="break-words text-xl font-bold leading-tight text-white">{output?.title || output?.central_topic || root.label}</h3>
          </div>
        </div>
        <div role="toolbar" aria-label="Điều khiển sơ đồ" className="flex flex-wrap items-center gap-1">
          <button type="button" className={TOOL} onClick={() => zoomBy(1 / 1.25)} disabled={view.zoom <= ZOOM_MIN} aria-label="Thu nhỏ" title="Thu nhỏ"><FaSearchMinus aria-hidden="true" /></button>
          <button type="button" className={`${TOOL} w-14 justify-center`} onClick={fit} aria-label={`Cỡ ${Math.round(view.zoom * 100)}%, bấm để vừa khung`} title="Vừa khung">{Math.round(view.zoom * 100)}%</button>
          <button type="button" className={TOOL} onClick={() => zoomBy(1.25)} disabled={view.zoom >= ZOOM_MAX} aria-label="Phóng to" title="Phóng to"><FaSearchPlus aria-hidden="true" /></button>
          <button type="button" className={TOOL} onClick={rearrange} disabled={!Object.keys(offsets).length} title="Đưa các ý đã kéo về vị trí ban đầu"><FaUndoAlt aria-hidden="true" /> Sắp xếp lại</button>
          <button type="button" className={TOOL} onClick={() => setFull((current) => !current)} aria-pressed={full}>
            {full ? <><FaCompress aria-hidden="true" /> Thoát toàn màn hình</> : <><FaExpand aria-hidden="true" /> Toàn màn hình</>}
          </button>
        </div>
      </header>
      <div className={full ? "grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-1" : "lg:grid lg:grid-cols-[minmax(0,1fr)_22rem]"}>
        <div
          ref={boxRef}
          role="group"
          aria-label="Sơ đồ tư duy"
          onPointerDown={(event) => begin(event, null)}
          className={`relative cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing ${full ? "min-h-0" : "h-[calc(100vh-18rem)] min-h-[30rem]"}`}
          style={{ backgroundColor: "#0d1a33", backgroundImage: "radial-gradient(#27406e 1px, transparent 1px)", backgroundSize: "24px 24px" }}
        >
          <div className="absolute left-0 top-0" style={{ transform: `translate(${view.x}px, ${view.y}px)` }}>
            <div data-testid="mindmap-canvas" className="relative origin-top-left" style={{ width: 0, height: 0, transform: `scale(${view.zoom})` }}>
              <svg className="absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden="true">
                {diagram.links.map((link, index) => (
                  <path key={index} d={linkPath(link)} fill="none" stroke={link.to.color} strokeLinecap="round" strokeWidth={link.from.depth === 0 ? 4 : link.from.depth === 1 ? 3 : 2} strokeOpacity={link.from.depth === 0 ? 0.9 : 0.7} />
                ))}
              </svg>
              {diagram.placed.map(({ node, depth, color, x, y, childCount, open, angle }, index) => {
                const isSelected = selected.id === node.id;
                const look = depth === 0
                  ? "max-w-[15rem] rounded-2xl px-6 py-4 text-base font-bold text-white shadow-[0_0_28px_rgba(214,31,44,0.55)]"
                  : depth === 1
                    ? "max-w-[12rem] rounded-full px-4 py-2.5 text-sm font-bold text-[#0d1a33] shadow-md"
                    : "max-w-[11rem] rounded-xl border-2 bg-[#14264a] px-3 py-2 text-[13px] font-medium text-slate-100 shadow-sm";
                // The +/− button sits on the outer side of the node it belongs to.
                const badgeX = Math.cos(angle) * 0.5;
                const badgeY = Math.sin(angle) * 0.5;
                return (
                  <div key={`${node.id}-${index}`} className="absolute" style={{ left: x, top: y }}>
                    <button
                      type="button"
                      onPointerDown={(event) => begin(event, node.id)}
                      onClick={() => select(node.id)}
                      aria-pressed={isSelected}
                      title={node.label}
                      className={`absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-pointer text-center leading-snug transition-shadow hover:shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1a33] ${look} ${isSelected ? "ring-2 ring-amber-300 ring-offset-2 ring-offset-[#0d1a33]" : ""}`}
                      style={{ backgroundColor: depth === 0 || depth === 1 ? color : undefined, borderColor: depth > 1 ? color : undefined, width: "max-content" }}
                    >
                      <span className="line-clamp-3 break-words">{node.label}</span>
                    </button>
                    {depth > 0 && childCount > 0 && (
                      <button
                        type="button"
                        data-no-drag
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => toggle(node.id)}
                        aria-expanded={open}
                        aria-label={`${open ? "Thu gọn" : "Mở"} nhánh ${node.label}`}
                        title={open ? "Thu gọn nhánh" : `Mở ${childCount} ý con`}
                        className="absolute flex h-6 min-w-[1.5rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 bg-[#0d1a33] px-1 text-xs font-bold shadow-sm hover:brightness-125"
                        style={{ left: badgeX * (depth === 1 ? 190 : 170), top: badgeY * (depth === 1 ? 70 : 62), borderColor: color, color }}
                      >
                        {open ? "−" : `+${childCount}`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className={`border-t border-[#1a3260] bg-[#10213f] p-5 text-slate-200 lg:border-l lg:border-t-0 ${full ? "max-h-[40vh] overflow-auto lg:max-h-none" : ""}`} aria-live="polite">
          <h4 className="min-w-0 break-words text-lg font-bold text-white">{selected.label}</h4>
          {selected.description && <p className="mt-2 text-sm leading-6 text-slate-300">{selected.description}</p>}
          {Array.isArray(selected.points) && selected.points.length > 0 && (
            <ul aria-label="Ý chính" className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-200">
              {selected.points.map((point, index) => <li key={index}>{point}</li>)}
            </ul>
          )}
          {selected.example && <p className="mt-3 rounded-lg bg-amber-300/15 p-3 text-sm leading-6 text-amber-100"><strong>Ví dụ:</strong> {selected.example}</p>}
          {onExpandNode && (selected.expanded_at
            ? <p className="mt-4 text-xs font-medium text-slate-400">Ý này đã được đào sâu bằng AI: các ý con nằm trong nhánh của nó.</p>
            : <button type="button" onClick={deepen} disabled={deepening} className="mt-4 rounded-lg border border-amber-300/60 px-3 py-1.5 text-sm font-semibold text-amber-200 hover:bg-white/10 disabled:opacity-50">
              {deepening ? "AI đang đào sâu…" : "Đào sâu ý này bằng AI"}
            </button>)}
          {notice && <p role={notice.tone === "error" ? "alert" : "status"} className={`mt-2 text-sm ${notice.tone === "error" ? "text-red-300" : "text-emerald-300"}`}>{notice.text}</p>}
          <p className="mt-5 border-t border-[#1a3260] pt-3 text-xs leading-5 text-slate-400">
            Bấm một ý để xem chi tiết. Kéo một ý để sắp xếp lại (các ý con đi theo), kéo nền để di chuyển, cuộn chuột để phóng to, bấm +/− để mở hoặc thu gọn nhánh.
          </p>
        </div>
      </div>
    </section>
  );
}
