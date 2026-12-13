const LABEL_BREAK_PATTERN = /\s+(?=(Tiêu đề|Mô tả|Tài nguyên|Bước\s+\d+|Chủ đề|Mục tiêu hoạt động|Nhóm chia|Câu hỏi thảo luận|Tranh biện|Giảng viên kết luận|Đầu ra|Vai trò giảng viên|Vai trò sinh viên)\s*:)/g;

function splitActivityText(activity) {
  return String(activity || "")
    .replace(LABEL_BREAK_PATTERN, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function ActivityLine({ line }) {
  const match = line.match(/^((?:Hoạt động\s+\d+|Tiêu đề|Mô tả|Tài nguyên|Bước\s+\d+|Chủ đề|Mục tiêu hoạt động|Nhóm chia|Câu hỏi thảo luận|Tranh biện|Giảng viên kết luận|Đầu ra|Vai trò giảng viên|Vai trò sinh viên)\s*:)\s*(.*)$/);
  if (!match) return <p>{line}</p>;
  return (
    <p>
      <span className="font-semibold text-slate-800">{match[1]}</span>
      {match[2] ? <span> {match[2]}</span> : null}
    </p>
  );
}

export default function TeachingActivityList({ activities = [] }) {
  if (!activities.length) return null;
  return (
    <ul className="mt-3 space-y-3 text-sm text-slate-700">
      {activities.map((activity, activityIndex) => (
        <li key={`${activityIndex}-${String(activity).slice(0, 40)}`} className="rounded-md bg-white/70 px-3 py-2 leading-6 shadow-sm">
          <div className="space-y-1">
            {splitActivityText(activity).map((line, lineIndex) => (
              <ActivityLine key={`${lineIndex}-${line}`} line={line} />
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
