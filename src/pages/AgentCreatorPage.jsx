import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import {
  FaArchive,
  FaEdit,
  FaCheckCircle,
  FaCodeBranch,
  FaEye,
  FaGlobe,
  FaPlus,
  FaRobot,
  FaSave,
  FaTimes,
} from "react-icons/fa";
import Navbar from "./Navbar";
import Footer from "./Footer";
import useAgentWorkspaces from "../hooks/useAgentWorkspaces";
import {
  archiveAgent,
  archiveAgentVersion,
  createAgent,
  createAgentVersion,
  hardDeleteAgent,
  listArchivedAgents,
  listAgents,
  listAgentVersions,
  listModules,
  publishAgentVersion,
  restoreAgent,
  setGlobalDefaultAgentVersion,
  updateAgent,
} from "../services/agentModulesApi";

const DEFAULT_CONFIGS = {
  chat: {
    retrieval_top_k: 6,
    retrieval_mode: "hybrid",
    temperature: 0.2,
    tone: "gần gũi, dễ hiểu, động viên",
    answer_style: "giải thích từng bước",
    require_citations: true,
    audience: "student",
  },
  teaching_scenario: {
    retrieval_top_k: 8,
    retrieval_mode: "hybrid",
    temperature: 0.45,
    tone: "sáng tạo, gợi mở, thực tế lớp học",
    output_sections: ["lesson_flow", "main_questions", "follow_up_questions", "expected_answers", "estimated_time"],
    include_interactive_activity: true,
    include_minigame_suggestion: true,
    audience: "lecturer",
  },
  seminar: {
    max_turns: 4,
    active_roles: ["moderator", "expert", "devils_advocate", "socratic"],
    include_arxiv: false,
    include_semantic_scholar: false,
    max_research_results: 10,
    temperature: 0.4,
  },
  debate: {
    max_rounds: 3,
    retrieval_top_k: 8,
  },
  argument_review: {
    retrieval_top_k: 8,
    retrieval_mode: "hybrid",
    temperature: 0.15,
    tone: "sắc sảo, kiểm định, nghiêm túc",
    review_dimensions: ["logic", "evidence", "assumptions", "counterarguments", "clarity"],
    require_citations: true,
    output_format: "strengths_weaknesses_recommendations",
  },
  evidence_audit: {
    retrieval_top_k: 12,
    retrieval_mode: "hybrid",
    temperature: 0.05,
    tone: "trung lập, kiểm chứng, chính xác",
    audit_items: ["unsupported_claims", "missing_citations", "contradictions", "source_relevance"],
    verdict_required: true,
  },
  discussion_generator: {
    retrieval_top_k: 8,
    retrieval_mode: "hybrid",
    temperature: 0.5,
    output_sections: ["opening_questions", "deepening_questions", "wrap_up_questions"],
    audience: "lecturer",
  },
  interactive_case_generator: {
    retrieval_top_k: 8,
    retrieval_mode: "hybrid",
    temperature: 0.55,
    case_sections: ["context", "roles", "decision_points", "debrief_questions"],
    audience: "lecturer",
  },
  mindmap_generator: {
    retrieval_top_k: 7,
    retrieval_mode: "hybrid",
    temperature: 0.35,
    output_format: "tree",
    max_depth: 3,
  },
  minigame_generator: {
    retrieval_top_k: 6,
    retrieval_mode: "hybrid",
    temperature: 0.6,
    game_types: ["quiz", "matching", "role_play"],
    estimated_time_minutes: 10,
  },
  rubric_evaluation: {
    retrieval_top_k: 8,
    retrieval_mode: "hybrid",
    temperature: 0.1,
    rubric_scale: 5,
    dimensions: ["accuracy", "logic", "evidence", "clarity", "application"],
    require_feedback: true,
  },
};

const STATUS_LABELS = {
  draft: "Bản nháp",
  review: "Chờ duyệt",
  published: "Đang áp dụng",
  archived: "Đã lưu trữ",
};

const STATUS_STYLES = {
  draft: "bg-amber-100 text-amber-800",
  review: "bg-sky-100 text-sky-800",
  published: "bg-emerald-100 text-emerald-800",
  archived: "bg-slate-100 text-slate-600",
};

const MODULE_HINTS = {
  chat: "Học cùng Ami trả lời sinh viên dựa trên tài liệu môn học.",
  debate: "Ami Review tổ chức tranh biện có hướng dẫn, phản biện và chấm cuối phiên.",
  teaching_scenario: "Ami Creator sinh kịch bản giảng dạy, câu hỏi và hoạt động lớp học.",
  seminar: "Ami Seminar tổ chức thảo luận học thuật chuyên sâu.",
  argument_review: "Ami Review kiểm tra logic, giả định, điểm mạnh/yếu của lập luận.",
  evidence_audit: "Ami Review kiểm chứng câu trả lời có bám nguồn và dẫn chứng không.",
  discussion_generator: "Ami Creator sinh bộ câu hỏi thảo luận cho lớp học.",
  interactive_case_generator: "Ami Creator sinh tình huống/case study tương tác.",
  mindmap_generator: "Ami Creator sinh bản đồ tư duy số từ nội dung bài học.",
  minigame_generator: "Ami Creator sinh minigame/quiz nhanh cho lớp.",
  rubric_evaluation: "Ami Review đánh giá bài làm theo rubric/tiêu chí.",
};

const MODULE_DISPLAY_NAMES = {
  chat: "Học cùng Ami - Chat có căn cứ",
  debate: "Ami Review - Tranh biện có hướng dẫn",
  teaching_scenario: "Ami Creator - Kịch bản giảng dạy",
  seminar: "Ami Seminar - Seminar nghiên cứu",
  argument_review: "Ami Review - Phản biện lập luận",
  evidence_audit: "Ami Review - Kiểm chứng dẫn chứng",
  discussion_generator: "Ami Creator - Câu hỏi thảo luận",
  interactive_case_generator: "Ami Creator - Tình huống tương tác",
  mindmap_generator: "Ami Creator - Bản đồ tư duy",
  minigame_generator: "Ami Creator - Minigame lớp học",
  rubric_evaluation: "Ami Review - Chấm theo rubric",
};

const PROFILE_PRESETS = {
  ami_chat: {
    label: "Học cùng Ami",
    shortLabel: "Hỗ trợ sinh viên",
    description: "Trợ giảng thân thiện, giải thích dễ hiểu và bám tài liệu.",
    modes: ["chat"],
    starterName: "Học cùng Ami",
    starterDescription: "Trợ giảng AI hỗ trợ sinh viên học bài, giải thích từng bước và trả lời có căn cứ tài liệu.",
  },
  ami_creator: {
    label: "Ami Creator",
    shortLabel: "Sinh nội dung",
    description: "Hỗ trợ giảng viên tạo kịch bản, câu hỏi, case, mind-map và minigame.",
    modes: ["teaching_scenario", "discussion_generator", "interactive_case_generator", "mindmap_generator", "minigame_generator"],
    starterName: "Ami Creator",
    starterDescription: "Agent sinh nội dung dạy học mức 2 cho giảng viên: kịch bản, câu hỏi thảo luận, tình huống, mind-map và minigame.",
  },
  ami_seminar: {
    label: "Ami Seminar",
    shortLabel: "Học thuật chuyên sâu",
    description: "Phân tích học thuật, nghiên cứu và seminar chuyên sâu.",
    modes: ["seminar"],
    starterName: "Ami Seminar",
    starterDescription: "Agent học thuật chuyên sâu hỗ trợ seminar, nghiên cứu và phân tích có dẫn chứng.",
  },
  ami_review: {
    label: "Ami Review",
    shortLabel: "Phản biện - đánh giá",
    description: "Kiểm tra logic, dẫn chứng và đánh giá theo tiêu chí.",
    modes: ["argument_review", "evidence_audit", "rubric_evaluation"],
    starterName: "Ami Review",
    starterDescription: "Agent phản biện và đánh giá chất lượng: kiểm tra lập luận, dẫn chứng, rubric và đề xuất cải thiện.",
  },
};

// "ami_chat" and the "debate" mode are not offered: this system keeps its own course chat and debate.
const PROFILE_ORDER = ["ami_creator", "ami_seminar", "ami_review"];

const CONFIG_FIELD_LABELS = {
  retrieval_top_k: "Số đoạn tài liệu lấy làm ngữ cảnh",
  retrieval_mode: "Kiểu truy xuất tài liệu",
  temperature: "Mức sáng tạo",
  tone: "Giọng điệu",
  answer_style: "Cách trả lời",
  require_citations: "Yêu cầu dẫn chứng",
  audience: "Đối tượng sử dụng",
  output_sections: "Các phần đầu ra",
  include_interactive_activity: "Gợi ý hoạt động tương tác",
  include_minigame_suggestion: "Gợi ý minigame",
  max_turns: "Số lượt trao đổi tối đa (0 = không giới hạn)",
  active_roles: "Vai trò tham gia",
  include_arxiv: "Tìm thêm arXiv",
  include_semantic_scholar: "Tìm thêm Semantic Scholar",
  max_research_results: "Số kết quả nghiên cứu tối đa",
  max_rounds: "Giới hạn số vòng tranh biện tối đa",
  debate_roles: "Vai tranh biện",
  review_dimensions: "Tiêu chí phản biện",
  output_format: "Định dạng đầu ra",
  audit_items: "Hạng mục kiểm chứng",
  verdict_required: "Yêu cầu kết luận kiểm chứng",
  case_sections: "Các phần tình huống",
  max_depth: "Độ sâu tối đa",
  game_types: "Loại minigame",
  estimated_time_minutes: "Thời lượng dự kiến",
  rubric_scale: "Thang điểm rubric",
  dimensions: "Tiêu chí đánh giá",
  require_feedback: "Yêu cầu nhận xét cải thiện",
};

const SEMINAR_ROLE_OPTIONS = [
  { key: "moderator", label: "Điều phối viên" },
  { key: "expert", label: "Chuyên gia phân tích" },
  { key: "devils_advocate", label: "Người phản biện giả định" },
  { key: "socratic", label: "Người đặt câu hỏi gợi mở" },
];

function inferProfileKey(agent) {
  const text = `${agent?.name || ""} ${agent?.description || ""}`.toLowerCase();
  if (text.includes("review") || text.includes("phản biện") || text.includes("phan bien") || text.includes("rubric") || text.includes("debate") || text.includes("tranh biện")) return "ami_review";
  if (text.includes("seminar") || text.includes("hoc thuat") || text.includes("học thuật")) return "ami_seminar";
  if (text.includes("creator") || text.includes("kịch bản") || text.includes("kich ban") || text.includes("sinh nội dung") || text.includes("giảng dạy")) return "ami_creator";
  if (text.includes("chat") || text.includes("học cùng") || text.includes("hoc cung") || text.includes("sinh viên") || text.includes("tro giang") || text.includes("trợ giảng")) return "ami_chat";
  return "ami_creator";
}

function buildConfigTemplate(moduleKey, config = {}) {
  return {
    ...(DEFAULT_CONFIGS[moduleKey] || {}),
    ...(config || {}),
  };
}

function configToForm(config = {}) {
  return Object.fromEntries(
    Object.entries(config).map(([key, value]) => {
      if (key === "active_roles" && Array.isArray(value)) return [key, value];
      if (Array.isArray(value)) return [key, value.join(", ")];
      if (value && typeof value === "object") return [key, JSON.stringify(value, null, 2)];
      return [key, value];
    }),
  );
}

function formToConfig(form = {}, template = {}) {
  return Object.fromEntries(
    Object.entries(form).map(([key, value]) => {
      const sample = template[key];
      if (Array.isArray(sample)) {
        if (key === "active_roles") {
          const selected = Array.isArray(value) ? value : String(value || "").split(",");
          const allowed = new Set(SEMINAR_ROLE_OPTIONS.map((item) => item.key));
          return [
            key,
            selected
              .map((item) => String(item).trim())
              .filter((item) => allowed.has(item)),
          ];
        }
        return [
          key,
          String(value || "")
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
        ];
      }
      if (typeof sample === "number") {
        const numberValue = Number(value);
        return [key, Number.isFinite(numberValue) ? numberValue : sample];
      }
      if (typeof sample === "boolean") {
        return [key, Boolean(value)];
      }
      if (sample && typeof sample === "object") {
        try {
          return [key, JSON.parse(value || "{}")];
        } catch {
          return [key, sample];
        }
      }
      return [key, value ?? ""];
    }),
  );
}

export default function AgentCreatorPage() {
  const navigate = useNavigate();
  const { workspaces, loading: workspaceLoading, error: workspaceError } = useAgentWorkspaces();
  const [workspaceId, setWorkspaceId] = useState("");
  const [modules, setModules] = useState([]);
  const [agents, setAgents] = useState([]);
  const [archivedAgents, setArchivedAgents] = useState([]);
  const [showArchivedAgents, setShowArchivedAgents] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [versions, setVersions] = useState([]);
  const [profilePresetKey, setProfilePresetKey] = useState(PROFILE_ORDER[1]);
  const [name, setName] = useState(PROFILE_PRESETS.ami_creator.starterName);
  const [description, setDescription] = useState(PROFILE_PRESETS.ami_creator.starterDescription);
  const [editingAgent, setEditingAgent] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [moduleKey, setModuleKey] = useState("teaching_scenario");
  const [configForm, setConfigForm] = useState(configToForm(DEFAULT_CONFIGS.teaching_scenario));
  const [viewingVersion, setViewingVersion] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const role = localStorage.getItem("user_role");
    if (role !== "admin") navigate("/");
  }, [navigate]);

  useEffect(() => {
    if (!workspaceId && workspaces.length) setWorkspaceId(workspaces[0].id);
  }, [workspaceId, workspaces]);

  useEffect(() => {
    listModules()
      .then((data) => setModules(data.modules || []))
      .catch((err) => toast.error(err.message));
  }, []);

  async function reloadAgents(targetWorkspace = workspaceId) {
    if (!targetWorkspace) return;
    const data = await listAgents(targetWorkspace);
    setAgents(data || []);
    if (!data?.some((item) => item.id === selectedAgentId)) {
      setSelectedAgentId(data?.[0]?.id || "");
    }
  }

  async function reloadArchivedAgents(targetWorkspace = workspaceId) {
    if (!targetWorkspace) return;
    const data = await listArchivedAgents(targetWorkspace);
    setArchivedAgents(data || []);
  }

  useEffect(() => {
    setSelectedAgentId("");
    setVersions([]);
    setViewingVersion(null);
    setArchivedAgents([]);
    reloadAgents(workspaceId).catch((err) => toast.error(err.message));
    if (showArchivedAgents) {
      reloadArchivedAgents(workspaceId).catch((err) => toast.error(err.message));
    }
    // selectedAgentId is intentionally reset when workspace changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  useEffect(() => {
    if (!showArchivedAgents) return;
    reloadArchivedAgents(workspaceId).catch((err) => toast.error(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showArchivedAgents]);

  useEffect(() => {
    if (!selectedAgentId) {
      setVersions([]);
      return;
    }
    listAgentVersions(selectedAgentId)
      .then(setVersions)
      .catch((err) => toast.error(err.message));
  }, [selectedAgentId]);

  const selectedAgent = useMemo(
    () => agents.find((item) => item.id === selectedAgentId),
    [agents, selectedAgentId],
  );

  const selectedProfileKey = useMemo(() => inferProfileKey(selectedAgent), [selectedAgent]);
  const selectedProfile = PROFILE_PRESETS[selectedProfileKey];

  useEffect(() => {
    setEditingAgent(false);
    setViewingVersion(null);
    if (selectedAgent) {
      setEditName(selectedAgent.name || "");
      setEditDescription(selectedAgent.description || "");
      const profileKey = inferProfileKey(selectedAgent);
      const firstAllowedMode = PROFILE_PRESETS[profileKey]?.modes?.[0];
      if (firstAllowedMode) {
        setModuleKey(firstAllowedMode);
        setConfigForm(configToForm(DEFAULT_CONFIGS[firstAllowedMode] || {}));
      }
    } else {
      setEditName("");
      setEditDescription("");
    }
  }, [selectedAgent]);

  const moduleByKey = useMemo(() => {
    const entries = modules.map((item) => [item.key, item]);
    return Object.fromEntries(entries);
  }, [modules]);

  const groupedVersions = useMemo(() => {
    const groups = new Map();
    const allowedModes = new Set(selectedProfile?.modes || []);
    versions.filter((version) => allowedModes.has(version.module_key)).forEach((version) => {
      const key = `${version.module_key}@${version.module_version}`;
      if (!groups.has(key)) {
        const descriptor = moduleByKey[version.module_key] || {};
        groups.set(key, {
          key,
          moduleKey: version.module_key,
          moduleVersion: version.module_version,
          displayName: MODULE_DISPLAY_NAMES[version.module_key] || descriptor.display_name || version.module_key,
          description: descriptor.description || MODULE_HINTS[version.module_key] || "Module cấu hình Agent",
          versions: [],
        });
      }
      groups.get(key).versions.push(version);
    });
    return Array.from(groups.values()).sort((left, right) => {
      const leftActive = left.versions.some((item) => item.status === "published");
      const rightActive = right.versions.some((item) => item.status === "published");
      if (leftActive !== rightActive) return leftActive ? -1 : 1;
      return left.displayName.localeCompare(right.displayName);
    });
  }, [moduleByKey, selectedProfile, versions]);

  const allModuleOptions = useMemo(() => {
    const source = [
      ...modules,
      ...Object.keys(DEFAULT_CONFIGS).map((key) => ({ key, display_name: MODULE_DISPLAY_NAMES[key] || key })),
    ];
    const seen = new Set();
    return source
      .filter((item) => {
        if (!item?.key || seen.has(item.key)) return false;
        seen.add(item.key);
        return true;
      })
      .map((item) => ({
        ...item,
        display_name: MODULE_DISPLAY_NAMES[item.key] || item.display_name || item.key,
        description: item.description || MODULE_HINTS[item.key] || "Chế độ cấu hình Agent.",
      }));
  }, [modules]);

  const recommendedModuleOptions = useMemo(() => {
    const allowed = new Set(selectedProfile?.modes || []);
    return allModuleOptions.filter((item) => allowed.has(item.key));
  }, [allModuleOptions, selectedProfile]);

  const visibleModuleOptions = recommendedModuleOptions;

  const versionStatsByMode = useMemo(() => {
    const stats = {};
    groupedVersions.forEach((group) => {
      if (!stats[group.moduleKey]) {
        stats[group.moduleKey] = {
          total: 0,
          archived: 0,
          active: false,
        };
      }
      stats[group.moduleKey].total += group.versions.length;
      stats[group.moduleKey].archived += group.versions.filter((version) => version.status === "archived").length;
      stats[group.moduleKey].active = stats[group.moduleKey].active || group.versions.some((version) => version.status === "published");
    });
    return stats;
  }, [groupedVersions]);

  const selectedModeGroups = useMemo(
    () => groupedVersions.filter((group) => group.moduleKey === moduleKey),
    [groupedVersions, moduleKey],
  );

  const selectedModuleInfo = useMemo(() => {
    return allModuleOptions.find((item) => item.key === moduleKey) || {
      key: moduleKey,
      display_name: MODULE_DISPLAY_NAMES[moduleKey] || moduleKey,
      description: MODULE_HINTS[moduleKey] || "Chế độ cấu hình Agent.",
    };
  }, [allModuleOptions, moduleKey]);

  const configTemplate = useMemo(
    () => buildConfigTemplate(moduleKey, viewingVersion?.config),
    [moduleKey, viewingVersion],
  );

  useEffect(() => {
    if (!selectedAgent || viewingVersion) return;
    const allowed = selectedProfile?.modes || [];
    if (allowed.length && !allowed.includes(moduleKey)) {
      chooseModule(allowed[0]);
    }
    // chooseModule intentionally resets the editor when switching selected profile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleKey, selectedAgent, selectedProfile, viewingVersion]);

  function chooseModule(value) {
    setModuleKey(value);
    setConfigForm(configToForm(DEFAULT_CONFIGS[value] || {}));
    setViewingVersion(null);
  }

  function handleViewVersion(version) {
    setModuleKey(version.module_key);
    setConfigForm(configToForm(buildConfigTemplate(version.module_key, version.config)));
    setViewingVersion(version);
  }

  function applyProfilePreset(profileKey) {
    const preset = PROFILE_PRESETS[profileKey];
    if (!preset) return;
    setProfilePresetKey(profileKey);
    setName(preset.starterName);
    setDescription(preset.starterDescription);
  }

  function updateConfigField(key, value) {
    setConfigForm((current) => ({ ...current, [key]: value }));
  }

  function toggleSeminarRole(roleKey) {
    setConfigForm((current) => {
      const selected = Array.isArray(current.active_roles)
        ? current.active_roles
        : String(current.active_roles || "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
      const next = selected.includes(roleKey)
        ? selected.filter((item) => item !== roleKey)
        : [...selected, roleKey];
      return { ...current, active_roles: next };
    });
  }

  async function handleCreateAgent(event) {
    event.preventDefault();
    if (!workspaceId || !name.trim()) return;
    try {
      setBusy(true);
      const created = await createAgent({
        workspace_id: workspaceId,
        name: name.trim(),
        description: description.trim() || null,
      });
      setName("");
      setDescription("");
      await reloadAgents();
      setSelectedAgentId(created.id);
      toast.success("Đã tạo hồ sơ Agent.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function startEditAgent() {
    if (!selectedAgent) return;
    setEditName(selectedAgent.name || "");
    setEditDescription(selectedAgent.description || "");
    setEditingAgent(true);
  }

  async function handleUpdateAgent(event) {
    event.preventDefault();
    if (!selectedAgentId || !editName.trim()) return;
    try {
      setBusy(true);
      const updated = await updateAgent(selectedAgentId, {
        name: editName.trim(),
        description: editDescription.trim() || null,
      });
      const data = await listAgents(workspaceId);
      setAgents(data || []);
      setSelectedAgentId(updated.id);
      setEditingAgent(false);
      toast.success("Đã cập nhật thông tin hồ sơ Agent.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateVersion(event) {
    event.preventDefault();
    if (!selectedAgentId) return;
    try {
      setBusy(true);
      const config = formToConfig(configForm, buildConfigTemplate(moduleKey, viewingVersion?.config));
      const created = await createAgentVersion(selectedAgentId, {
        module_key: moduleKey,
        schema_version: "1.0.0",
        config,
      });
      setVersions(await listAgentVersions(selectedAgentId));
      setViewingVersion(created);
      toast.success("Đã tạo bản cấu hình nháp.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish(versionId) {
    try {
      setBusy(true);
      await publishAgentVersion(versionId);
      setVersions(await listAgentVersions(selectedAgentId));
      toast.success("Đã áp dụng phiên bản mới. Phiên bản cũ đã được lưu trữ.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleGlobalDefault(version) {
    const enabled = !version.is_global_default;
    if (enabled) {
      const confirmed = window.confirm(
        "Dùng cấu hình này làm mặc định cho mọi môn chưa có cấu hình riêng? Cấu hình riêng của từng môn vẫn được ưu tiên.",
      );
      if (!confirmed) return;
    }
    try {
      setBusy(true);
      await setGlobalDefaultAgentVersion(version.id, enabled);
      setVersions(await listAgentVersions(selectedAgentId));
      toast.success(
        enabled
          ? "Đã đặt làm cấu hình mặc định toàn hệ thống cho chế độ này."
          : "Đã bỏ cấu hình mặc định toàn hệ thống.",
      );
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveAgent() {
    if (!selectedAgentId || !selectedAgent) return;
    const confirmed = window.confirm(
      `Lưu trữ hồ sơ "${selectedAgent.name}"? Hồ sơ sẽ bị ẩn khỏi danh sách và các version bên dưới cũng được lưu trữ.`,
    );
    if (!confirmed) return;
    try {
      setBusy(true);
      await archiveAgent(selectedAgentId);
      toast.success("Đã lưu trữ hồ sơ Agent.");
      setSelectedAgentId("");
      setVersions([]);
      await reloadAgents();
      if (showArchivedAgents) await reloadArchivedAgents();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleHardDeleteAgent(agent) {
    if (!agent?.id) return;
    const confirmed = window.confirm(
      `XÓA CỨNG hồ sơ "${agent.name}"?\n\nThao tác này sẽ xóa vĩnh viễn hồ sơ đã lưu trữ và các version cấu hình bên dưới, giúp bạn tạo lại hồ sơ cùng tên. Không thể hoàn tác.`,
    );
    if (!confirmed) return;
    try {
      setBusy(true);
      await hardDeleteAgent(agent.id);
      toast.success(`Đã xóa vĩnh viễn hồ sơ "${agent.name}".`);
      await reloadArchivedAgents();
      await reloadAgents();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreAgent(agent) {
    if (!agent?.id) return;
    const confirmed = window.confirm(
      `Bỏ lưu trữ hồ sơ "${agent.name}"?\n\nHồ sơ sẽ quay lại danh sách Hồ sơ Ami đang hoạt động.`,
    );
    if (!confirmed) return;
    try {
      setBusy(true);
      const restored = await restoreAgent(agent.id);
      toast.success(`Đã khôi phục hồ sơ "${agent.name}".`);
      await reloadArchivedAgents();
      await reloadAgents();
      setSelectedAgentId(restored.id);
      setShowArchivedAgents(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveVersion(version) {
    const confirmed = window.confirm(
      "Lưu trữ bản cấu hình này? Bản đã lưu trữ sẽ không còn được dùng làm bản áp dụng.",
    );
    if (!confirmed) return;
    try {
      setBusy(true);
      await archiveAgentVersion(version.id);
      setVersions(await listAgentVersions(selectedAgentId));
      toast.success("Đã lưu trữ bản cấu hình.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 pt-24">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 py-8">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 text-3xl font-bold text-slate-900">
              <FaRobot className="text-red-600" /> Quản lý Ami / Agent (Admin)
            </h1>
            <p className="mt-2 text-slate-600">
              Cấu hình từng vai Ami: hỗ trợ sinh viên, sinh nội dung, seminar học thuật và phản biện đánh giá.
            </p>
          </div>
        </div>

        <label className="mb-6 block max-w-xl text-sm font-medium text-slate-700">
          Môn học / workspace
          <select
            value={workspaceId}
            onChange={(event) => setWorkspaceId(event.target.value)}
            disabled={workspaceLoading}
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
          >
            {!workspaces.length && <option value="">Chưa có môn học khả dụng</option>}
            {workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {workspaceError && <span className="mt-2 block text-sm font-medium text-red-700">{workspaceError}</span>}
        </label>

        <div className="grid gap-6 lg:grid-cols-3">
          <section className="rounded-xl bg-white p-5 shadow-sm">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold"><FaPlus /> Hồ sơ Ami mới</h2>
            <form onSubmit={handleCreateAgent} className="space-y-4">
              <label className="block text-sm font-medium text-slate-700">
                Loại Ami
                <select
                  value={profilePresetKey}
                  onChange={(event) => applyProfilePreset(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3"
                >
                  {PROFILE_ORDER.map((profileKey) => {
                    const preset = PROFILE_PRESETS[profileKey];
                    return <option key={profileKey} value={profileKey}>{preset.label} - {preset.shortLabel}</option>;
                  })}
                </select>
              </label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên hồ sơ, ví dụ: Ami Review" maxLength={150} required className="w-full rounded-lg border p-3" />
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Mô tả mục đích" rows={4} className="w-full rounded-lg border p-3" />
              <button disabled={busy || !workspaceId} className="w-full rounded-lg bg-slate-900 p-3 font-medium text-white disabled:opacity-50">Tạo hồ sơ Ami</button>
            </form>

            <h2 className="mb-3 mt-8 text-lg font-semibold">Hồ sơ Ami</h2>
            <div className="space-y-2">
              {agents.map((agent) => (
                <button key={agent.id} onClick={() => setSelectedAgentId(agent.id)} className={`w-full rounded-lg border p-3 text-left ${agent.id === selectedAgentId ? "border-red-500 bg-red-50" : "border-slate-200"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{agent.name}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                      {PROFILE_PRESETS[inferProfileKey(agent)]?.shortLabel}
                    </span>
                  </div>
                </button>
              ))}
              {!agents.length && <p className="text-sm text-slate-500">Chưa có hồ sơ Ami nào.</p>}
            </div>

            <div id="agent-archive-panel" className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900">Hồ sơ đã lưu trữ</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Có thể bỏ lưu trữ hoặc xóa cứng nếu cần tạo lại cùng tên.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || !workspaceId}
                  onClick={() => setShowArchivedAgents((value) => !value)}
                  className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {showArchivedAgents ? "Ẩn" : "Xem hồ sơ đã lưu trữ"}
                </button>
              </div>

              {showArchivedAgents && (
                <div className="mt-4 space-y-2">
                  {archivedAgents.map((agent) => (
                    <div key={agent.id} className="rounded-lg border border-slate-200 bg-white p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-medium text-slate-900">{agent.name}</div>
                          <div className="mt-1 text-xs text-slate-500">{agent.description || "Không có mô tả"}</div>
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRestoreAgent(agent)}
                            className="rounded-lg border border-emerald-500 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            Bỏ lưu trữ
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleHardDeleteAgent(agent)}
                            className="rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            Xóa cứng
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {!archivedAgents.length && (
                    <p className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-sm text-slate-500">
                      Chưa có hồ sơ Ami nào trong kho lưu trữ.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-xl bg-white p-5 shadow-sm lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><FaCodeBranch /> Cấu hình đang lưu</h2>
              {selectedAgent && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={startEditAgent}
                    className="inline-flex items-center gap-2 rounded-lg border border-blue-300 px-3 py-2 text-sm text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                  >
                    <FaEdit /> Chỉnh sửa thông tin
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleArchiveAgent}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <FaArchive /> Lưu trữ hồ sơ
                  </button>
                </div>
              )}
            </div>
            <div className="mb-5">
              {!selectedAgent && <p className="text-sm text-slate-500">Chọn một hồ sơ Ami</p>}
              {selectedAgent && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                  <div className="font-semibold text-slate-900">{selectedProfile.label}</div>
                  <div className="mt-1">{selectedAgent.description || selectedProfile.description}</div>
                </div>
              )}
            </div>

            {selectedAgent && editingAgent && (
              <form onSubmit={handleUpdateAgent} className="mb-6 rounded-xl border border-blue-100 bg-blue-50 p-4">
                <div className="mb-3 font-semibold text-blue-950">Chỉnh sửa thông tin hồ sơ Agent</div>
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="text-sm font-medium text-slate-700">
                    Tên Agent
                    <input
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      maxLength={150}
                      required
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3"
                    />
                  </label>
                  <label className="text-sm font-medium text-slate-700 md:row-span-2">
                    Mô tả mục đích
                    <textarea
                      value={editDescription}
                      onChange={(event) => setEditDescription(event.target.value)}
                      maxLength={5000}
                      rows={4}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3"
                    />
                  </label>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    disabled={busy || !editName.trim()}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
                  >
                    <FaSave /> Lưu thay đổi
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setEditingAgent(false)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-slate-700 disabled:opacity-50"
                  >
                    <FaTimes /> Hủy
                  </button>
                </div>
              </form>
            )}

            <form onSubmit={handleCreateVersion} className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <label className="text-sm font-semibold text-slate-900">Chế độ hoạt động</label>
                    <p className="mt-1 text-xs text-slate-500">
                      Chỉ hiển thị các chế độ thuộc {selectedProfile.label}.
                    </p>
                  </div>
                </div>
                <select value={moduleKey} onChange={(e) => chooseModule(e.target.value)} className="w-full rounded-lg border border-slate-300 p-3 sm:hidden">
                  {visibleModuleOptions.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.display_name} ({versionStatsByMode[item.key]?.total || 0})
                    </option>
                  ))}
                </select>
                <div className="hidden grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 sm:grid xl:grid-cols-3">
                  {visibleModuleOptions.map((item) => {
                    const isSelected = item.key === moduleKey;
                    const stats = versionStatsByMode[item.key] || { total: 0, active: false };
                    const totalVersions = stats?.total || 0;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => chooseModule(item.key)}
                        className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                          isSelected
                            ? "bg-white text-red-700 shadow-sm ring-1 ring-red-200"
                            : "text-slate-600 hover:bg-white hover:text-slate-900"
                        }`}
                      >
                        <span className="min-w-0 truncate">{item.display_name.replace(/^Ami [^-]+ - /, "")}</span>
                        <span className="sr-only">Số phiên bản</span>
                        <span className="shrink-0">
                          <span className={`rounded-full px-2 py-0.5 text-[11px] ${stats.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
                            {totalVersions}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                  <div className="font-semibold text-slate-900">{selectedModuleInfo.display_name}</div>
                  <p className="mt-1">{selectedModuleInfo.description}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    Key kỹ thuật: <code className="rounded bg-white px-1 py-0.5">{selectedModuleInfo.key}</code>
                  </p>
                </div>
              </div>
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-sm font-semibold text-slate-900">Thông số cấu hình</label>
                    {viewingVersion && <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"><FaEye /> Đang xem bản đã lưu · {STATUS_LABELS[viewingVersion.status] || viewingVersion.status}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfigForm(configToForm(DEFAULT_CONFIGS[moduleKey] || {}))}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Nạp cấu hình mẫu
                  </button>
                </div>
                <p className="mb-2 text-xs text-slate-500">
                  Chỉnh các tham số bằng form. Danh sách nhập nhiều giá trị bằng dấu phẩy, ví dụ: logic, evidence, clarity.
                </p>
                <div className="grid gap-4 md:grid-cols-2">
                  {Object.entries(configForm).map(([key, value]) => {
                    const sample = configTemplate[key];
                    const label = CONFIG_FIELD_LABELS[key] || key;
                    if (typeof sample === "boolean") {
                      return (
                        <label key={key} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm font-medium text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(value)}
                            onChange={(event) => updateConfigField(key, event.target.checked)}
                            className="h-4 w-4"
                          />
                          <span>{label}</span>
                        </label>
                      );
                    }
                    if (Array.isArray(sample) || (sample && typeof sample === "object")) {
                      if (key === "active_roles") {
                        const selectedRoles = Array.isArray(value)
                          ? value
                          : String(value || "")
                            .split(",")
                            .map((item) => item.trim())
                            .filter(Boolean);
                        return (
                          <fieldset key={key} className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700 md:col-span-2">
                            <legend className="px-1 font-medium text-slate-700">{label}</legend>
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              {SEMINAR_ROLE_OPTIONS.map((role) => (
                                <label key={role.key} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-medium">
                                  <input
                                    type="checkbox"
                                    checked={selectedRoles.includes(role.key)}
                                    onChange={() => toggleSeminarRole(role.key)}
                                    className="h-4 w-4"
                                  />
                                  <span>{role.label}</span>
                                </label>
                              ))}
                            </div>
                            {/* <p className="mt-2 text-xs text-slate-500">
                              Hệ thống vẫn lưu key kỹ thuật tương ứng: {selectedRoles.join(", ") || "chưa chọn"}.
                            </p> */}
                          </fieldset>
                        );
                      }
                      return (
                        <label key={key} className="block text-sm font-medium text-slate-700">
                          {label}
                          <textarea
                            value={value}
                            onChange={(event) => updateConfigField(key, event.target.value)}
                            rows={2}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3"
                          />
                        </label>
                      );
                    }
                    return (
                      <label key={key} className="block text-sm font-medium text-slate-700">
                        {label}
                        <input
                          type={typeof sample === "number" ? "number" : "text"}
                          step={key === "temperature" ? "0.05" : "1"}
                          min={typeof sample === "number" ? "0" : undefined}
                          value={value}
                          onChange={(event) => updateConfigField(key, event.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
              <button disabled={busy || !selectedAgentId} className="rounded-lg bg-red-600 px-5 py-3 font-medium text-white disabled:opacity-50">Tạo phiên bản nháp</button>
            </form>

            <div className="mt-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Phiên bản đã lưu</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Đang xem: {selectedModuleInfo.display_name}
                  </p>
                </div>
                <select value={moduleKey} onChange={(event) => chooseModule(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm md:hidden">
                  {visibleModuleOptions.map((item) => (
                    <option key={item.key} value={item.key}>{item.display_name}</option>
                  ))}
                </select>
              </div>

              {selectedModeGroups.map((group) => {
                const activeVersion = group.versions.find((version) => version.status === "published");
                const draftCount = group.versions.filter((version) => ["draft", "review"].includes(version.status)).length;
                const archivedCount = group.versions.filter((version) => version.status === "archived").length;
                return (
                  <section key={group.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b bg-slate-50 p-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-900">{group.displayName}</h3>
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                            {group.moduleKey}@{group.moduleVersion}
                          </span>
                          {activeVersion && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                              Đang áp dụng
                            </span>
                          )}
                          {activeVersion?.is_global_default && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">
                              <FaGlobe /> Mặc định toàn hệ thống
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm text-slate-500">{group.description}</p>
                      </div>
                      <div className="flex gap-2 text-xs text-slate-600">
                        <span className="rounded-full bg-white px-2 py-1">Tổng {group.versions.length}</span>
                        {!!draftCount && <span className="rounded-full bg-amber-50 px-2 py-1 text-amber-700">Nháp {draftCount}</span>}
                        {!!archivedCount && <span className="rounded-full bg-slate-100 px-2 py-1">Lưu trữ {archivedCount}</span>}
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {group.versions.map((version) => (
                        <div key={version.id} className={`grid gap-3 p-4 text-sm md:grid-cols-[1fr_auto] md:items-center ${version.status === "published" ? "bg-emerald-50/40" : ""}`}>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`rounded-full px-3 py-1 text-xs ${STATUS_STYLES[version.status] || "bg-slate-100 text-slate-700"}`}>
                              {STATUS_LABELS[version.status] || version.status}
                            </span>
                            <span className="text-xs text-slate-500">
                              Tạo bởi {version.created_by || "không rõ"}
                            </span>
                          </div>
                          <div className="flex flex-wrap justify-start gap-2 md:justify-end">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleViewVersion(version)}
                              className="inline-flex items-center gap-2 rounded-lg border border-blue-300 px-3 py-2 text-blue-700 disabled:opacity-50"
                            >
                              <FaEye /> Xem cấu hình
                            </button>
                            {["draft", "review"].includes(version.status) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handlePublish(version.id)}
                                className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 px-3 py-2 text-emerald-700 disabled:opacity-50"
                              >
                                <FaCheckCircle /> Đặt áp dụng
                              </button>
                            )}
                            {version.status === "published" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleGlobalDefault(version)}
                                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 disabled:opacity-50 ${
                                  version.is_global_default
                                    ? "border-blue-600 bg-blue-50 text-blue-700"
                                    : "border-slate-300 text-slate-700"
                                }`}
                              >
                                <FaGlobe />
                                {version.is_global_default
                                  ? "Bỏ mặc định toàn hệ thống"
                                  : "Đặt mặc định toàn hệ thống"}
                              </button>
                            )}
                            {version.status !== "archived" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleArchiveVersion(version)}
                                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-slate-600 disabled:opacity-50"
                              >
                                <FaArchive /> Lưu trữ
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
              {!selectedModeGroups.length && (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                  Chế độ này chưa có version cấu hình nào.
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
