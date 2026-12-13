import { useMemo } from "react";
import { sourceForCitation } from "../utils/citations";

export default function SourceRefChips({ sourceRefs = [], sources = [] }) {
  const refs = useMemo(() => {
    const uniqueRefs = [...new Set((Array.isArray(sourceRefs) ? sourceRefs : [])
      .map(Number)
      .filter((ref) => Number.isInteger(ref) && ref > 0))];
    return uniqueRefs.filter((ref) => sourceForCitation(sources, ref));
  }, [sourceRefs, sources]);

  if (!refs.length) return null;

  return (
    <span className="ml-1 inline-flex items-center gap-1 align-baseline" aria-label="Nguồn trích dẫn">
      {refs.map((ref) => (
        <a
          key={ref}
          href={`#source-${ref}`}
          className="rounded bg-blue-50 px-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 hover:underline"
          title={`Xem nguồn [${ref}]`}
        >
          [{ref}]
        </a>
      ))}
    </span>
  );
}
