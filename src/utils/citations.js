const CITATION_PATTERN = /\[(\d{1,4})\](?!\()/g;

export function sourceForCitation(sources, citationIndex) {
  if (!Array.isArray(sources)) return null;
  return sources.find((source, position) => {
    if (!source || typeof source === "string") return position + 1 === citationIndex;
    return Number(source.citation_id ?? source.index ?? position + 1) === citationIndex;
  }) || null;
}

export function linkifyInlineCitations(markdown, sources) {
  if (!markdown || !Array.isArray(sources) || !sources.length) return markdown || "";
  // Odd segments are fenced/inline code and must remain byte-for-byte unchanged.
  return String(markdown)
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((segment, segmentIndex) => {
      if (segmentIndex % 2 === 1) return segment;
      return segment.replace(CITATION_PATTERN, (match, rawIndex) => {
        const index = Number(rawIndex);
        return sourceForCitation(sources, index) ? `[${index}](#source-${index})` : match;
      });
    })
    .join("");
}

// Text read aloud: citations and the trailing source list are noise.
const SOURCE_SECTION_PATTERN = /(?:^|\n)\s*(?:#{1,6}\s*)?(?:ngu[oồ]n tham kh[aả]o|ngu[oồ]n t[aà]i li[eệ]u|t[aà]i li[eệ]u tham kh[aả]o|nguon tham khao|nguon tai lieu|tai lieu tham khao|sources?|references?)\s*:?\s*[\s\S]*$/iu;

export function preprocessTextForTTS(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[\d{1,4}]\(#source-\d+\)/g, " ")
    .replace(/\[([^\]]+)]\(#source-\d+\)/g, "$1")
    .replace(/\[([^\]]+)]\((?:https?:\/\/|\/)[^)]*\)/g, "$1")
    .replace(SOURCE_SECTION_PATTERN, " ")
    .replace(CITATION_PATTERN, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?;:])/g, "$1")
    .trim();
}
