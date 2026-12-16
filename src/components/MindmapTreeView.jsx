import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { FaCompress, FaExpand, FaSearchMinus, FaSearchPlus } from "react-icons/fa";

const COL = 240; // distance between levels
const ROW = 60; // distance between leaves
const NODE_W = 200;
const NODE_H = 48;
const PAD = 12;
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const ROOT_COLOR = "#b91c1c";
const BRANCH_COLORS = ["#2563eb", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#65a30d", "#dc2626"];
const TOOL = "inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 hover:border-red-300 disabled:opacity-40";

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

// Left-to-right tidy tree of the open branches: each leaf takes a row, a parent sits midway between its first and last child.
function layout(root, childrenByParent, expanded) {
  const placed = [];
  const links = [];
  let rows = 0;
  let depthMax = 0;
  const visit = (node, depth, color, trail) => {
    const nextTrail = new Set(trail).add(node.id);
    const children = (childrenByParent[node.id] || []).filter((child) => !nextTrail.has(child.id));
    const open = depth === 0 || expanded.has(node.id);
    const item = { node, depth, color, x: PAD + depth * COL, childCount: children.length, open };
    placed.push(item);
    depthMax = Math.max(depthMax, depth);
    const kids = open
      ? children.map((child, index) => visit(child, depth + 1, depth === 0 ? BRANCH_COLORS[index % BRANCH_COLORS.length] : color, nextTrail))
      : [];
    item.y = kids.length ? (kids[0].y + kids[kids.length - 1].y) / 2 : PAD + (rows++) * ROW;
    kids.forEach((kid) => links.push({ from: item, to: kid }));
    return item;
  };
  visit(root, 0, ROOT_COLOR, new Set());
  return {
    placed,
    links,
    width: PAD * 2 + depthMax * COL + NODE_W,
    height: PAD * 2 + (rows - 1) * ROW + NODE_H,
  };
}

/** `onExpandNode(node)`, when given, asks the AI for deeper sub-ideas of a node (once per node: a node with
 * `expanded_at` already has them) and resolves to how many were added, or null when saved ones were reused. */
export default function MindmapTreeView({ output, title = "Mindmap tổng kết", className = "", onExpandNode }) {
  const nodes = output?.nodes || [];
  const { root, childrenByParent } = useMemo(() => buildTree(nodes), [nodes]);
  // The root and its main branches show first; a branch opens with its +/− button.
  const [expanded, setExpanded] = useState(() => new Set());
  const diagram = useMemo(() => (root ? layout(root, childrenByParent, expanded) : null), [root, childrenByParent, expanded]);
  const [selectedId, setSelectedId] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
  const [deepening, setDeepening] = useState(false);
  const [notice, setNotice] = useState(null);
  const boxRef = useRef(null);
  const drag = useRef(null);

  // A new map opens with its root (vertically in the middle of the tree) in view.
  useEffect(() => {
    const box = boxRef.current;
    if (box && diagram) box.scrollTop = Math.max(0, diagram.placed[0].y + NODE_H / 2 - box.clientHeight / 2);
  }, [root?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!full) return undefined;
    const leave = (event) => { if (event.key === "Escape") setFull(false); };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [full]);

  if (!root) return null;
  const selected = nodes.find((node) => node.id === selectedId) || root;
  const toggle = (id) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const zoomBy = (step) => setZoom((current) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(current) + step))]);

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

  // Drag the empty canvas to move around a large or zoomed-in map; nodes and buttons keep their clicks.
  const startDrag = (event) => {
    if (event.button !== 0 || event.target.closest("button")) return;
    const box = boxRef.current;
    drag.current = { x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop };
    box.setPointerCapture?.(event.pointerId);
  };
  const moveDrag = (event) => {
    if (!drag.current) return;
    boxRef.current.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
    boxRef.current.scrollTop = drag.current.top - (event.clientY - drag.current.y);
  };
  const endDrag = () => { drag.current = null; };

  return (
    <section className={full ? "fixed inset-0 z-[1000] flex flex-col bg-slate-50" : `overflow-hidden rounded-lg border border-slate-200 bg-slate-50 ${className}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-white p-5">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase text-red-700">{title}</div>
          <h3 className="mt-2 break-words text-2xl font-bold text-slate-950">{output?.title || output?.central_topic || root.label}</h3>
          {output?.central_topic && <p className="mt-1 text-sm font-medium text-slate-500">{output.central_topic}</p>}
        </div>
        <div role="toolbar" aria-label="Điều khiển sơ đồ" className="flex flex-wrap items-center gap-1">
          <button type="button" className={TOOL} onClick={() => zoomBy(-1)} disabled={zoom === ZOOMS[0]} aria-label="Thu nhỏ" title="Thu nhỏ"><FaSearchMinus aria-hidden="true" /></button>
          <button type="button" className={`${TOOL} w-14 justify-center`} onClick={() => setZoom(1)} aria-label={`Cỡ ${Math.round(zoom * 100)}%, bấm để về 100%`} title="Về 100%">{Math.round(zoom * 100)}%</button>
          <button type="button" className={TOOL} onClick={() => zoomBy(1)} disabled={zoom === ZOOMS[ZOOMS.length - 1]} aria-label="Phóng to" title="Phóng to"><FaSearchPlus aria-hidden="true" /></button>
          <button type="button" className={TOOL} onClick={() => setFull((current) => !current)} aria-pressed={full}>
            {full ? <><FaCompress aria-hidden="true" /> Thoát toàn màn hình</> : <><FaExpand aria-hidden="true" /> Toàn màn hình</>}
          </button>
        </div>
      </header>
      {/* Bounded and scrollable, with the details beside it, so a click on a node shows its details on screen. */}
      <div className={full ? "grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-1" : "lg:grid lg:grid-cols-[minmax(0,1fr)_22rem]"}>
        <div
          ref={boxRef}
          role="group"
          aria-label="Sơ đồ tư duy"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={`cursor-grab select-none overflow-auto bg-white active:cursor-grabbing ${full ? "min-h-0" : "max-h-[70vh]"}`}
        >
          <div style={{ width: diagram.width * zoom, height: diagram.height * zoom }}>
            <div data-testid="mindmap-canvas" className="relative origin-top-left" style={{ width: diagram.width, height: diagram.height, transform: `scale(${zoom})` }}>
              <svg className="absolute inset-0" width={diagram.width} height={diagram.height} aria-hidden="true">
                {diagram.links.map(({ from, to }, index) => {
                  const x1 = from.x + NODE_W;
                  const y1 = from.y + NODE_H / 2;
                  const x2 = to.x;
                  const y2 = to.y + NODE_H / 2;
                  const mid = (x1 + x2) / 2;
                  return <path key={index} d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`} fill="none" stroke={to.color} strokeWidth="2" strokeOpacity="0.55" />;
                })}
              </svg>
              {diagram.placed.map(({ node, depth, color, x, y, childCount, open }, index) => (
                <Fragment key={`${node.id}-${index}`}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(node.id)}
                    aria-pressed={selected.id === node.id}
                    title={node.label}
                    className={`absolute flex items-center rounded-lg border-2 px-3 text-left text-sm leading-tight shadow-sm transition hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${depth === 0 ? "font-bold text-white" : "bg-white font-medium text-slate-800"} ${selected.id === node.id ? "ring-2 ring-slate-900 ring-offset-1" : ""}`}
                    style={{ left: x, top: y, width: NODE_W, height: NODE_H, borderColor: color, backgroundColor: depth === 0 ? color : undefined }}
                  >
                    <span className="line-clamp-2 break-words">{node.label}</span>
                  </button>
                  {depth > 0 && childCount > 0 && (
                    <button
                      type="button"
                      onClick={() => toggle(node.id)}
                      aria-expanded={open}
                      aria-label={`${open ? "Thu gọn" : "Mở"} nhánh ${node.label}`}
                      title={open ? "Thu gọn nhánh" : `Mở ${childCount} ý con`}
                      className="absolute flex h-6 min-w-[1.5rem] items-center justify-center rounded-full border-2 bg-white px-1 text-xs font-bold shadow-sm hover:shadow-md"
                      style={{ left: x + NODE_W - 12, top: y + NODE_H / 2 - 12, borderColor: color, color }}
                    >
                      {open ? "−" : `+${childCount}`}
                    </button>
                  )}
                </Fragment>
              ))}
            </div>
          </div>
        </div>
        <div className={`border-t border-slate-200 bg-slate-50 p-5 lg:border-l lg:border-t-0 ${full ? "max-h-[40vh] overflow-auto lg:max-h-none" : ""}`} aria-live="polite">
          <h4 className="min-w-0 break-words font-semibold text-slate-900">{selected.label}</h4>
          {selected.description && <p className="mt-2 text-sm leading-6 text-slate-600">{selected.description}</p>}
          {Array.isArray(selected.points) && selected.points.length > 0 && (
            <ul aria-label="Ý chính" className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-700">
              {selected.points.map((point, index) => <li key={index}>{point}</li>)}
            </ul>
          )}
          {selected.example && <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm leading-6 text-amber-950"><strong>Ví dụ:</strong> {selected.example}</p>}
          {onExpandNode && (selected.expanded_at
            ? <p className="mt-4 text-xs font-medium text-slate-500">Ý này đã được đào sâu bằng AI: các ý con nằm trong nhánh của nó.</p>
            : <button type="button" onClick={deepen} disabled={deepening} className="mt-4 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
              {deepening ? "AI đang đào sâu…" : "Đào sâu ý này bằng AI"}
            </button>)}
          {notice && <p role={notice.tone === "error" ? "alert" : "status"} className={`mt-2 text-sm ${notice.tone === "error" ? "text-red-700" : "text-green-700"}`}>{notice.text}</p>}
          <p className="mt-3 text-xs text-slate-400">Bấm vào một ý để xem chi tiết, bấm +/− để mở hoặc thu gọn nhánh, kéo nền để di chuyển sơ đồ.</p>
        </div>
      </div>
    </section>
  );
}
