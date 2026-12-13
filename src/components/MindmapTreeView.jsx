import { useMemo } from "react";
import SourceRefChips from "./SourceRefChips";

function byTreeOrder(a, b) {
  if ((a.level || 0) !== (b.level || 0)) return (a.level || 0) - (b.level || 0);
  return String(a.label || "").localeCompare(String(b.label || ""), "vi");
}

function buildTree(nodes = []) {
  const cleanNodes = nodes.filter((node) => node?.id);
  const root = cleanNodes.find((node) => node.level === 0 && !node.parent_id)
    || cleanNodes.find((node) => !node.parent_id)
    || cleanNodes[0];
  const childrenByParent = cleanNodes.reduce((map, node) => {
    if (root && node.id === root.id) return map;
    const parentId = node.parent_id && cleanNodes.some((item) => item.id === node.parent_id)
      ? node.parent_id
      : root?.id;
    if (parentId) (map[parentId] ||= []).push(node);
    return map;
  }, {});
  Object.values(childrenByParent).forEach((children) => children.sort(byTreeOrder));
  return { root, childrenByParent };
}

function MindmapNodeCard({ node, root = false, sources = [] }) {
  return (
    <article className={`min-w-0 rounded-lg border p-4 ${root ? "border-red-200 bg-red-50" : "border-slate-200 bg-white shadow-sm"}`}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <h4 className={`min-w-0 break-words font-semibold ${root ? "text-red-950" : "text-slate-900"}`}>{node.label}</h4>
        <div className="flex shrink-0 items-center gap-1">
          {node.citation && <span className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-500">{node.citation}</span>}
          <SourceRefChips sourceRefs={node.source_refs} sources={sources} />
        </div>
      </div>
      <p className={`mt-2 text-sm leading-6 ${root ? "text-red-900" : "text-slate-600"}`}>{node.description}</p>
    </article>
  );
}

function TreeBranch({ node, childrenByParent, sources, depth = 0, trail = new Set() }) {
  const children = childrenByParent[node.id] || [];
  const cyclic = trail.has(node.id);
  const nextTrail = new Set(trail);
  nextTrail.add(node.id);

  return (
    <div className="min-w-0">
      <MindmapNodeCard node={node} root={depth === 0} sources={sources} />
      {cyclic && <p className="mt-2 text-xs font-medium text-red-700">Nhánh này có liên kết lặp nên đã được dừng hiển thị.</p>}
      {!cyclic && children.length > 0 && (
        <div className={`mt-4 space-y-3 border-l pl-4 ${depth === 0 ? "border-red-200" : "border-slate-200"}`}>
          {children.map((child) => (
            <div key={child.id} className="relative min-w-0">
              <span className={`absolute -left-4 top-6 h-px w-4 ${depth === 0 ? "bg-red-200" : "bg-slate-200"}`} />
              <TreeBranch node={child} childrenByParent={childrenByParent} sources={sources} depth={depth + 1} trail={nextTrail} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MindmapTreeView({ output, sources = [], title = "Mindmap tổng kết", className = "" }) {
  const nodes = output?.nodes || [];
  const { root, childrenByParent } = useMemo(() => buildTree(nodes), [nodes]);
  if (!root) return null;

  return (
    <section className={`overflow-hidden rounded-lg border border-slate-200 bg-slate-50 ${className}`}>
      <header className="border-b border-slate-200 bg-white p-5">
        <div className="text-xs font-semibold uppercase text-red-700">{title}</div>
        <h3 className="mt-2 break-words text-2xl font-bold text-slate-950">{output?.title || output?.central_topic || root.label}</h3>
        {output?.central_topic && <p className="mt-1 text-sm font-medium text-slate-500">{output.central_topic}</p>}
      </header>
      <div className="p-5">
        <TreeBranch node={root} childrenByParent={childrenByParent} sources={sources} />
      </div>
    </section>
  );
}
