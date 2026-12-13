import { useEffect, useState } from "react";
import { API_ENDPOINTS } from "../config/api";

function headers() {
  return { Authorization: `Bearer ${localStorage.getItem("access_token") || ""}` };
}

export default function useAgentWorkspaces() {
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const response = await fetch(API_ENDPOINTS.CHATBOTS, { headers: headers() });
        if (!response.ok) throw new Error("Không thể tải danh sách môn học");
        const data = await response.json();
        let items = (data.chatbots || []).filter((item) => item.is_active !== false);

        if (localStorage.getItem("user_role") === "teacher") {
          const topicResponse = await fetch(API_ENDPOINTS.TEACHER_MY_TOPICS, {
            headers: headers(),
          });
          if (topicResponse.ok) {
            const topicData = await topicResponse.json();
            const assigned = new Set((topicData.assigned_topics || []).map(String));
            items = items.filter((item) =>
              assigned.has(String(item.source)) || assigned.has(String(item.quizTopic))
            );
          }
        }
        if (active) {
          setWorkspaces(items.map((item) => ({
            id: String(item.source),
            name: item.name || String(item.source),
          })));
          setError("");
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  return { workspaces, loading, error };
}
