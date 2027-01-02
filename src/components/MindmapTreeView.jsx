import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FaChevronDown, FaCompress, FaExpand, FaProjectDiagram, FaSearchMinus, FaSearchPlus, FaUndoAlt } from "react-icons/fa";

const ROOT_COLOR = "#b91c1c";
// Every colour is dark enough for white text on it and for coloured text on white (4.5:1).
const BRANCH_COLORS = ["#1d4ed8", "#0f766e", "#b45309", "#7c3aed", "#be185d", "#0e7490", "#4d7c0f", "#c2410c"];
const UNASSIGNED_ID = "__unassigned";
const UNASSIGNED_COLOR = "#526078";
const NODE_WIDTH = [230, 210, 230]; // root, main branch, deeper ideas
const COLUMN_GAP = 60; // between the edges of a parent and its children
const ROW_GAP = 18;
const ZOOM_MIN = 0.3;
const ZOOM_MAX = 2.5;
const READABLE_ZOOM = 0.8; // a map never opens smaller than this; the reader can still zoom out
const DRAG_START_PX = 4;
const TOUCH_DRAG_START_PX = 10;
// Widths of the component itself, not of the screen: it also lives in a dialog and in a narrow page.
const OUTLINE_BELOW = 640;
const SIDE_PANEL_FROM = 1080;
const TOOL = "inline-flex h-9 min-w-[2.25rem] items-center justify-center gap-1.5 rounded-md border border-[#d6dce6] bg-white px-2.5 text-[13px] font-semibold text-[#26344b] hover:border-[#d61d28] hover:text-[#b91c1c] disabled:opacity-40";
const FOCUS = "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#b91c1c] focus-visible:ring-offset-2";

const nodeWidth = (depth) => NODE_WIDTH[Math.min(depth, NODE_WIDTH.length - 1)];
// Used until the browser has measured the node.
const estimateHeight = (label, depth) => Math.ceil(String(label || "").length / ((nodeWidth(depth) - 36) / 8.5)) * 22 + 24;

/** One tree out of the flat node list. Ideas whose parent does not exist, or that point at each other in a
 * loop, go under a separate "Chưa phân nhánh" branch instead of passing for main branches. */
export function buildTree(nodes = []) {
  const byId = new Map();
  nodes.forEach((node) => { if (node?.id && !byId.has(node.id)) byId.set(node.id, node); });
  const all = [...byId.values()];
  const root = all.find((node) => node.level === 0 && !node.parent_id) || all.find((node) => !node.parent_id) || all[0];
  const childrenByParent = Object.create(null);
  if (!root) return { root, childrenByParent, byId };

  const unassigned = [];
  all.forEach((node) => {
    if (node === root) return;
    if (node.parent_id && !byId.has(node.parent_id)) unassigned.push(node);
    else (childrenByParent[node.parent_id || root.id] ||= []).push(node);
  });
  const reached = new Set();
  const visit = (node) => {
    if (reached.has(node.id)) return;
    reached.add(node.id);
    (childrenByParent[node.id] || []).forEach(visit);
  };
  visit(root);
  unassigned.forEach(visit);
  all.forEach((node) => {
    if (reached.has(node.id)) return; // what is left belongs to a loop: cut it at its first idea
    childrenByParent[node.parent_id] = childrenByParent[node.parent_id].filter((item) => item !== node);
    unassigned.push(node);
    visit(node);
  });
  if (unassigned.length) {
    const group = { id: UNASSIGNED_ID, parent_id: root.id, label: "Chưa phân nhánh", description: "Các ý này chưa xác định được nhánh cha trong dữ liệu của bản đồ." };
    byId.set(group.id, group);
    (childrenByParent[root.id] ||= []).push(group);
    childrenByParent[group.id] = unassigned;
  }
  return { root, childrenByParent, byId };
}

const branchColor = (node, index) => (node.id === UNASSIGNED_ID ? UNASSIGNED_COLOR : BRANCH_COLORS[index % BRANCH_COLORS.length]);

/** Two-sided tree of the open branches. The root is at (0, 0), the first half of the main branches is on its
 * left and the rest on its right, and each level has its own column: opening a branch only moves ideas up or
 * down. `offsets` are the distances the reader dragged nodes by (a node takes its sub-branch along);
 * `heights` are the measured node heights. */
export function layout(root, childrenByParent, expanded, offsets = {}, heights = {}) {
  const grow = (node, depth) => {
    const children = childrenByParent[node.id] || [];
    const open = depth === 0 || expanded.has(node.id);
    const kids = open ? children.map((child) => grow(child, depth + 1)) : [];
    const height = heights[node.id] || estimateHeight(node.label, depth);
    return { node, depth, height, open, kids, childCount: children.length, block: Math.max(height, stack(kids)) };
  };
  const stack = (items) => items.reduce((sum, item) => sum + item.block, 0) + Math.max(0, items.length - 1) * ROW_GAP;

  const placed = [];
  const links = [];
  const placeAll = (items, side, parent, centerY, shift, colorOf) => {
    let top = centerY - stack(items) / 2;
    items.forEach((item) => {
      place(item, side, parent, top + item.block / 2, shift, colorOf(item));
      top += item.block + ROW_GAP;
    });
  };
  const place = (item, side, parent, y, shift, color) => {
    const own = offsets[item.node.id] || { x: 0, y: 0 };
    const moved = { x: shift.x + own.x, y: shift.y + own.y };
    const width = nodeWidth(item.depth);
    let column = 0;
    for (let depth = 1; depth <= item.depth; depth += 1) column += nodeWidth(depth - 1) / 2 + COLUMN_GAP + nodeWidth(depth) / 2;
    const row = {
      node: item.node, depth: item.depth, parentId: parent?.node.id, side, color, width, height: item.height,
      childCount: item.childCount, open: item.open, x: side * column + moved.x, y: y + moved.y,
    };
    placed.push(row);
    if (parent) links.push({ from: parent, to: row });
    if (item.depth > 0) { placeAll(item.kids, side, row, y, moved, () => color); return; }
    const colors = new Map(item.kids.map((kid, index) => [kid, branchColor(kid.node, index)]));
    const half = Math.floor(item.kids.length / 2);
    placeAll(item.kids.slice(0, half), -1, row, y, moved, (kid) => colors.get(kid));
    placeAll(item.kids.slice(half), 1, row, y, moved, (kid) => colors.get(kid));
  };
  place(grow(root, 0), 0, null, 0, { x: 0, y: 0 }, ROOT_COLOR);
  return { placed, links };
}

// From the outer edge of the parent to the inner edge of the child.
function linkPath({ from, to }) {
  const startX = from.x + (to.side * from.width) / 2;
  const endX = to.x - (to.side * to.width) / 2;
  const pull = to.side * Math.max(COLUMN_GAP / 2, Math.abs(endX - startX) / 2);
  return `M${startX},${from.y} C${startX + pull},${from.y} ${endX - pull},${to.y} ${endX},${to.y}`;
}

const clampZoom = (value) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
const roundZoom = (value) => Math.round(value * 100) / 100;

function bounds(rows) {
  return {
    left: Math.min(...rows.map((row) => row.x - row.width / 2)) - 40,
    right: Math.max(...rows.map((row) => row.x + row.width / 2)) + 40,
    top: Math.min(...rows.map((row) => row.y - row.height / 2)) - 24,
    bottom: Math.max(...rows.map((row) => row.y + row.height / 2)) + 24,
  };
}

// The smallest move that brings [start, end] into [0, size]; when it cannot fit, [keepStart, keepEnd] wins.
function nudge(start, end, size, keepStart, keepEnd) {
  let move = 0;
  if (end > size) move = size - end;
  if (start + move < 0) move = -start;
  if (keepEnd + move > size) move = size - keepEnd;
  if (keepStart + move < 0) move = -keepStart;
  return move;
}

function NodeDetails({ node, onDeepen, deepeningId, notice }) {
  return <>
    {node.description && <p className="break-words text-[15px] leading-7 text-[#3a4760]">{node.description}</p>}
    {Array.isArray(node.points) && node.points.length > 0 && (
      <ul aria-label="Ý chính" className="mt-3 list-disc space-y-1.5 break-words pl-5 text-[15px] leading-7 text-[#26344b]">
        {node.points.map((point, index) => <li key={index}>{point}</li>)}
      </ul>
    )}
    {node.example && <p className="mt-3 break-words rounded-lg bg-[#fffaf0] p-3 text-[15px] leading-7 text-[#5c3d0a]"><strong>Ví dụ:</strong> {node.example}</p>}
    {onDeepen && node.id !== UNASSIGNED_ID && (node.expanded_at
      ? <p className="mt-4 text-[13px] font-medium text-[#53617a]">Ý này đã được đào sâu bằng AI: các ý con nằm trong nhánh của nó.</p>
      : <button type="button" onClick={() => onDeepen(node)} disabled={Boolean(deepeningId)} className={`mt-4 min-h-[2.75rem] rounded-lg border border-[#d61d28] px-3 py-1.5 text-sm font-semibold text-[#b91c1c] hover:bg-[#fff2f4] disabled:opacity-50 ${FOCUS}`}>
        {deepeningId === node.id ? "AI đang đào sâu…" : "Đào sâu ý này bằng AI"}
      </button>)}
    {notice?.id === node.id && <p role={notice.tone === "error" ? "alert" : "status"} className={`mt-2 text-sm ${notice.tone === "error" ? "text-red-700" : "text-emerald-700"}`}>{notice.text}</p>}
  </>;
}

/** The map on a phone: the same tree read from top to bottom. Details and sub-ideas open right under the
 * idea that was tapped, so nothing above it moves and the page scrolls as usual. */
function Outline({ root, childrenByParent, expanded, onToggle, details }) {
  const [shown, setShown] = useState(() => new Set([root.id]));
  const toggleDetails = (id) => setShown((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const item = (node, depth, color) => {
    const children = childrenByParent[node.id] || [];
    const open = depth === 0 || expanded.has(node.id);
    const filled = depth < 2;
    return (
      <li key={node.id} className="min-w-0">
        <div className={`flex items-stretch overflow-hidden rounded-xl border ${filled ? "text-white" : "bg-white text-[#17233a]"}`} style={{ borderColor: color, backgroundColor: filled ? color : undefined }}>
          <button type="button" onClick={() => toggleDetails(node.id)} aria-expanded={shown.has(node.id)} className={`min-h-[3rem] min-w-0 flex-1 break-words px-3.5 py-2.5 text-left text-base leading-snug focus-visible:underline focus:outline-none ${depth === 0 ? "font-bold" : depth === 1 ? "font-semibold" : "font-medium"}`}>
            {node.label}
          </button>
          {depth > 0 && children.length > 0 && (
            <button type="button" onClick={() => onToggle(node.id)} aria-expanded={open} aria-label={`${open ? "Thu gọn" : "Mở"} nhánh ${node.label}`}
              className="flex min-w-[3.5rem] shrink-0 items-center justify-center gap-1.5 border-l px-2 text-sm font-bold focus-visible:underline focus:outline-none" style={{ borderColor: filled ? "rgba(255,255,255,.35)" : color, color: filled ? "#fff" : color }}>
              {children.length}<FaChevronDown aria-hidden="true" className={`text-xs ${open ? "rotate-180" : ""}`} />
            </button>
          )}
        </div>
        {shown.has(node.id) && <div className="px-1 pb-1 pt-3 empty:hidden">{details(node)}</div>}
        {open && children.length > 0 && (
          <ul className={`mt-2.5 space-y-2.5 ${depth === 0 ? "" : "ml-1.5 border-l-2 pl-3"}`} style={{ borderColor: depth === 0 ? undefined : color }}>
            {children.map((child, index) => item(child, depth + 1, depth === 0 ? branchColor(child, index) : color))}
          </ul>
        )}
      </li>
    );
  };
  return <ul aria-label="Sơ đồ tư duy" className="bg-[#fcfafb] p-3">{item(root, 0, ROOT_COLOR)}</ul>;
}

/** `onExpandNode(node)`, when given, asks the AI for deeper sub-ideas of a node (once per node: a node with
 * `expanded_at` already has them) and resolves to how many were added, or null when saved ones were reused. */
export default function MindmapTreeView({ output, title = "Mindmap tổng kết", className = "", onExpandNode }) {
  const nodes = output?.nodes;
  const { root, childrenByParent, byId } = useMemo(() => buildTree(nodes || []), [nodes]);
  // Root ids repeat between maps ("n0"), so a map is told apart by its names as well.
  const mapKey = root ? JSON.stringify([root.id, root.label, output?.title]) : "";
  return root
    ? <Mindmap key={mapKey} root={root} childrenByParent={childrenByParent} byId={byId} heading={output?.title || output?.central_topic || root.label} title={title} className={className} onExpandNode={onExpandNode} />
    : null;
}

function Mindmap({ root, childrenByParent, byId, heading, title, className, onExpandNode }) {
  // The root and its main branches show first; a branch opens with its +/− button.
  const [expanded, setExpanded] = useState(() => new Set());
  const [offsets, setOffsets] = useState({});
  const [heights, setHeights] = useState({});
  const diagram = useMemo(() => layout(root, childrenByParent, expanded, offsets, heights), [root, childrenByParent, expanded, offsets, heights]);
  const [selectedId, setSelectedId] = useState(null);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [full, setFull] = useState(false);
  const [deepeningId, setDeepeningId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [width, setWidth] = useState(SIDE_PANEL_FROM);
  const mode = width < OUTLINE_BELOW ? "outline" : width < SIDE_PANEL_FROM ? "stacked" : "side";
  const sectionRef = useRef(null);
  const boxRef = useRef(null);
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  const reveal = useRef(null); // the branch just opened or closed, and where it was on the canvas
  const fitted = useRef("");

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const measure = () => { if (section.clientWidth) setWidth(section.clientWidth); };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const boxSize = () => ({ width: boxRef.current?.clientWidth || 900, height: boxRef.current?.clientHeight || 560 });

  // Zoom and move so that every open node is in view, never zooming in past 100%. With `smallest` the map
  // stays at least that large, and is centred on the root when it then no longer fits.
  const fit = useCallback((rows, smallest = ZOOM_MIN) => {
    const box = boxSize();
    const { left, right, top, bottom } = bounds(rows);
    const wanted = Math.min(box.width / (right - left), box.height / (bottom - top));
    const zoom = roundZoom(Math.min(1, Math.max(smallest, wanted)));
    const middle = (from, to, size) => size / 2 - ((to - from) * zoom > size + 1 ? 0 : ((from + to) / 2) * zoom);
    setView({ zoom, x: middle(left, right, box.width), y: middle(top, bottom, box.height) });
  }, []);

  // Runs before the browser paints: measure the nodes, then place the view on the final layout.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measured = {};
    box.querySelectorAll("[data-node]").forEach((element) => {
      if (element.offsetHeight && element.offsetHeight !== heights[element.dataset.node]) measured[element.dataset.node] = element.offsetHeight;
    });
    if (Object.keys(measured).length) { setHeights((current) => ({ ...current, ...measured })); return; }
    const frame = `${mode}-${full}`;
    if (fitted.current !== frame) {
      fitted.current = frame;
      reveal.current = null;
      fit(diagram.placed, READABLE_ZOOM);
      return;
    }
    const target = reveal.current;
    const row = target && diagram.placed.find((item) => item.node.id === target.id);
    reveal.current = null;
    if (!row) return;
    // The branch stays under the pointer, then the map moves only as far as its sub-ideas need.
    const size = boxSize();
    const family = bounds([row, ...diagram.placed.filter((item) => item.parentId === row.node.id)]);
    const own = bounds([row]);
    setView(({ zoom, x, y }) => {
      const nextX = x + (target.x - row.x) * zoom;
      const nextY = y + (target.y - row.y) * zoom;
      return {
        zoom,
        x: nextX + nudge(nextX + family.left * zoom, nextX + family.right * zoom, size.width, nextX + own.left * zoom, nextX + own.right * zoom),
        y: nextY + nudge(nextY + family.top * zoom, nextY + family.bottom * zoom, size.height, nextY + own.top * zoom, nextY + own.bottom * zoom),
      };
    });
  }, [diagram, mode, full]); // eslint-disable-line react-hooks/exhaustive-deps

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
  }, [mode === "outline"]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = byId.get(selectedId) || root;
  const keepInPlace = (id) => {
    const row = diagram.placed.find((item) => item.node.id === id);
    if (row) reveal.current = { id, x: row.x, y: row.y };
  };
  const toggle = (id) => {
    keepInPlace(id);
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };
  const zoomBy = (factor) => setView((current) => {
    const box = boxSize();
    const zoom = roundZoom(clampZoom(current.zoom * factor));
    const ratio = zoom / current.zoom;
    return { zoom, x: box.width / 2 - (box.width / 2 - current.x) * ratio, y: box.height / 2 - (box.height / 2 - current.y) * ratio };
  });
  const rearrange = () => {
    setOffsets({});
    fit(layout(root, childrenByParent, expanded, {}, heights).placed, READABLE_ZOOM);
  };

  async function deepen(node) {
    setDeepeningId(node.id);
    setNotice(null);
    try {
      const added = await onExpandNode(node);
      setExpanded((current) => new Set(current).add(node.id));
      setNotice({ id: node.id, tone: "ok", text: added == null ? `"${node.label}" đã được đào sâu trước đó.` : added ? `Đã thêm ${added} ý con cho "${node.label}".` : "Tài liệu của môn không có thêm ý nào cho ý này." });
    } catch (error) {
      setNotice({ id: node.id, tone: "error", text: error.message || "Không thể đào sâu ý này" });
    } finally {
      setDeepeningId(null);
    }
  }

  // One gesture at a time: dragging a node moves it and its sub-branch, dragging the background moves the whole map.
  const begin = (event, nodeId) => {
    if (gesture.current || (event.button !== 0 && event.pointerType === "mouse")) return;
    event.stopPropagation();
    const threshold = event.pointerType === "touch" ? TOUCH_DRAG_START_PX : DRAG_START_PX;
    gesture.current = {
      nodeId, startX: event.clientX, startY: event.clientY, moved: false,
      view, offset: nodeId ? (offsets[nodeId] || { x: 0, y: 0 }) : null,
    };
    const move = (moveEvent) => {
      const g = gesture.current;
      if (!g) return;
      const dx = moveEvent.clientX - g.startX;
      const dy = moveEvent.clientY - g.startY;
      if (!g.moved && Math.hypot(dx, dy) < threshold) return;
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

  const details = (node) => <NodeDetails node={node} onDeepen={onExpandNode ? deepen : undefined} deepeningId={deepeningId} notice={notice} />;
  const outline = mode === "outline";
  const body = mode === "side"
    ? `grid grid-cols-[minmax(0,1fr)_20rem] ${full ? "min-h-0 flex-1" : "h-[calc(100vh-18rem)] min-h-[32rem]"}`
    : full ? "grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,40%)]" : "";

  return (
    <section ref={sectionRef} className={full ? "fixed inset-0 z-[1000] flex flex-col overflow-y-auto bg-white" : `overflow-hidden rounded-2xl border border-[#eee4e8] bg-white shadow-[0_3px_10px_#3217290b] ${className}`}>
      <header className={`flex flex-wrap items-center justify-between gap-3 border-b border-[#eee4e8] bg-[#fff9fa] ${outline ? "px-3 py-3" : "px-5 py-4"}`}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ffe8ec] text-[#b91c1c]"><FaProjectDiagram aria-hidden="true" /></span>
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-[#53617a]">{title}</div>
            <h3 className={`break-words font-bold leading-tight text-[#17233a] ${outline ? "text-lg" : "text-xl"}`}>{heading}</h3>
          </div>
        </div>
        {(!outline || full) && <div role="toolbar" aria-label="Điều khiển sơ đồ" className="flex flex-wrap items-center gap-1.5">
          {!outline && <>
            <button type="button" className={TOOL} onClick={() => zoomBy(1 / 1.25)} disabled={view.zoom <= ZOOM_MIN} aria-label="Thu nhỏ" title="Thu nhỏ"><FaSearchMinus aria-hidden="true" /></button>
            <button type="button" className={`${TOOL} w-16`} onClick={() => fit(diagram.placed)} aria-label={`Cỡ ${Math.round(view.zoom * 100)}%, bấm để vừa khung`} title="Vừa khung">{Math.round(view.zoom * 100)}%</button>
            <button type="button" className={TOOL} onClick={() => zoomBy(1.25)} disabled={view.zoom >= ZOOM_MAX} aria-label="Phóng to" title="Phóng to"><FaSearchPlus aria-hidden="true" /></button>
            <button type="button" className={TOOL} onClick={rearrange} disabled={!Object.keys(offsets).length} title="Đưa các ý đã kéo về vị trí ban đầu"><FaUndoAlt aria-hidden="true" /> Sắp xếp lại</button>
          </>}
          <button type="button" className={TOOL} onClick={() => setFull((current) => !current)} aria-pressed={full}>
            {full ? <><FaCompress aria-hidden="true" /> Thoát toàn màn hình</> : <><FaExpand aria-hidden="true" /> Toàn màn hình</>}
          </button>
        </div>}
      </header>
      {outline ? <Outline root={root} childrenByParent={childrenByParent} expanded={expanded} onToggle={toggle} details={details} /> : <div className={body}>
        <div
          ref={boxRef}
          role="group"
          aria-label="Sơ đồ tư duy"
          onPointerDown={(event) => begin(event, null)}
          className={`relative cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing ${mode === "side" || full ? "h-full min-h-0" : "h-[28rem]"}`}
          style={{ backgroundColor: "#fcfafb", backgroundImage: "radial-gradient(#eadde2 1px, transparent 1px)", backgroundSize: "24px 24px" }}
        >
          <div className="absolute left-0 top-0" style={{ transform: `translate(${view.x}px, ${view.y}px)` }}>
            <div data-testid="mindmap-canvas" className="relative origin-top-left" style={{ width: 0, height: 0, transform: `scale(${view.zoom})` }}>
              <svg className="absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden="true">
                {diagram.links.map((link) => (
                  <path key={link.to.node.id} d={linkPath(link)} fill="none" stroke={link.to.color} strokeLinecap="round" strokeWidth={link.from.depth === 0 ? 3 : 2} strokeOpacity={link.from.depth === 0 ? 0.85 : 0.6} />
                ))}
              </svg>
              {diagram.placed.map(({ node, depth, side, color, x, y, width: nodeW, childCount, open }) => {
                const isSelected = selected.id === node.id;
                const look = depth === 0
                  ? "rounded-2xl px-5 py-4 text-lg font-bold text-white"
                  : depth === 1
                    ? "rounded-xl px-4 py-2.5 text-base font-semibold text-white"
                    : "rounded-xl border-2 bg-white px-3.5 py-2 text-[15px] font-medium text-[#17233a]";
                return (
                  <div key={node.id} className="absolute" style={{ left: x, top: y }}>
                    <button
                      type="button"
                      data-node={node.id}
                      onPointerDown={(event) => begin(event, node.id)}
                      onClick={() => select(node.id)}
                      aria-pressed={isSelected}
                      className={`absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-pointer break-words text-center leading-snug shadow-sm transition-shadow hover:shadow-md ${FOCUS} ${look}`}
                      style={{ width: nodeW, backgroundColor: depth < 2 ? color : undefined, borderColor: depth > 1 ? color : undefined, boxShadow: isSelected ? `0 0 0 3px #fff, 0 0 0 6px ${color}` : undefined }}
                    >
                      {node.label}
                    </button>
                    {depth > 0 && childCount > 0 && (
                      <button
                        type="button"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => toggle(node.id)}
                        aria-expanded={open}
                        aria-label={`${open ? "Thu gọn" : "Mở"} nhánh ${node.label}`}
                        title={open ? "Thu gọn nhánh" : `Mở ${childCount} ý con`}
                        className={`absolute flex h-8 min-w-[2rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 bg-white px-1 text-sm font-bold shadow-sm hover:bg-[#f4f6fa] ${FOCUS}`}
                        style={{ left: side * (nodeW / 2 + 14), top: 0, borderColor: color, color }}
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
        {/* As tall as the canvas and scrolling on its own, so a long explanation never resizes the map. */}
        <div key={selected.id} className={`border-[#eee4e8] bg-white p-5 ${mode === "side" ? "min-h-0 overflow-y-auto border-l" : "border-t"} ${full ? "min-h-0 overflow-y-auto" : ""}`} aria-live="polite">
          <h4 className="mb-2 min-w-0 break-words text-lg font-bold leading-snug text-[#17233a]">{selected.label}</h4>
          {details(selected)}
          <p className="mt-5 border-t border-[#eee4e8] pt-3 text-[13px] leading-6 text-[#53617a]">
            Bấm một ý để xem chi tiết. Kéo một ý để sắp xếp lại (các ý con đi theo), kéo nền để di chuyển, cuộn chuột để phóng to, bấm +/− để mở hoặc thu gọn nhánh.
          </p>
        </div>
      </div>}
    </section>
  );
}
