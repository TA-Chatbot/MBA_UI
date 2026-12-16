import { useEffect, useMemo, useRef, useState } from "react";
import SourceRefChips from "./SourceRefChips";

const COL = 240; // distance between levels
const ROW = 60; // distance between leaves
const NODE_W = 200;
const NODE_H = 48;
const PAD = 12;
const ROOT_COLOR = "#b91c1c";
const BRANCH_COLORS = ["#2563eb", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#65a30d", "#dc2626"];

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

// Left-to-right tidy tree: each leaf takes a row, a parent sits midway between its first and last child.
function layout(root, childrenByParent) {
  const placed = [];
  const links = [];
  let rows = 0;
  let depthMax = 0;
  const visit = (node, depth, color, trail) => {
    const item = { node, depth, color, x: PAD + depth * COL };
    placed.push(item);
    depthMax = Math.max(depthMax, depth);
    const nextTrail = new Set(trail).add(node.id);
    const kids = (childrenByParent[node.id] || [])
      .filter((child) => !nextTrail.has(child.id))
      .map((child, index) => visit(child, depth + 1, depth === 0 ? BRANCH_COLORS[index % BRANCH_COLORS.length] : color, nextTrail));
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

export default function MindmapTreeView({ output, sources = [], title = "Mindmap tổng kết", className = "" }) {
  const nodes = output?.nodes || [];
  const { root, childrenByParent } = useMemo(() => buildTree(nodes), [nodes]);
  const diagram = useMemo(() => (root ? layout(root, childrenByParent) : null), [root, childrenByParent]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const boxRef = useRef(null);
  // A tall map opens with its root (vertically in the middle of the tree) in view.
  useEffect(() => {
    const box = boxRef.current;
    if (box && diagram) box.scrollTop = Math.max(0, diagram.placed[0].y + NODE_H / 2 - box.clientHeight / 2);
  }, [diagram]);
  if (!root) return null;
  const selected = diagram.placed[selectedIndex] || diagram.placed[0];

  return (
    <section className={`overflow-hidden rounded-lg border border-slate-200 bg-slate-50 ${className}`}>
      <header className="border-b border-slate-200 bg-white p-5">
        <div className="text-xs font-semibold uppercase text-red-700">{title}</div>
        <h3 className="mt-2 break-words text-2xl font-bold text-slate-950">{output?.title || output?.central_topic || root.label}</h3>
        {output?.central_topic && <p className="mt-1 text-sm font-medium text-slate-500">{output.central_topic}</p>}
      </header>
      {/* Bounded and scrollable, with the details beside it, so a click on a node shows its details on screen. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div ref={boxRef} role="group" aria-label="Sơ đồ tư duy" className="max-h-[70vh] overflow-auto bg-white">
        <div className="relative" style={{ width: diagram.width, height: diagram.height }}>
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
          {diagram.placed.map(({ node, depth, color, x, y }, index) => (
            <button
              type="button"
              key={`${node.id}-${index}`}
              onClick={() => setSelectedIndex(index)}
              aria-pressed={selected === diagram.placed[index]}
              title={node.label}
              className={`absolute flex items-center rounded-lg border-2 px-3 text-left text-sm leading-tight shadow-sm transition hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${depth === 0 ? "font-bold text-white" : "bg-white font-medium text-slate-800"} ${selected === diagram.placed[index] ? "ring-2 ring-slate-900 ring-offset-1" : ""}`}
              style={{ left: x, top: y, width: NODE_W, height: NODE_H, borderColor: color, backgroundColor: depth === 0 ? color : undefined }}
            >
              <span className="line-clamp-2 break-words">{node.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="border-t border-slate-200 p-5 lg:border-l lg:border-t-0" aria-live="polite">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <h4 className="min-w-0 break-words font-semibold text-slate-900">{selected.node.label}</h4>
          <div className="flex shrink-0 items-center gap-1">
            {selected.node.citation && <span className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-500">{selected.node.citation}</span>}
            <SourceRefChips sourceRefs={selected.node.source_refs} sources={sources} />
          </div>
        </div>
        {selected.node.description && <p className="mt-2 text-sm leading-6 text-slate-600">{selected.node.description}</p>}
        <p className="mt-3 text-xs text-slate-400">Bấm vào một ý trên sơ đồ để xem chi tiết.</p>
      </div>
      </div>
    </section>
  );
}
