import React, { useState, useEffect, useRef, useCallback, useMemo, memo } from "react";
import { FaMicrophone, FaPaperPlane, FaQuestionCircle, FaVolumeMute, FaVolumeUp, FaHistory, FaTrash } from "react-icons/fa";
import { v4 as uuidv4 } from 'uuid';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { API_ENDPOINTS } from '../config/api';
import QuizPopup from './QuizPopup';
import { jwtDecode } from 'jwt-decode';
import { Info, Minus, Plus, X, PanelLeftClose, PanelLeftOpen, MessageSquarePlus, MoreHorizontal, Pencil, Trash2, Check, X as CancelIcon, Palette, BookOpen, Lightbulb, Swords } from 'lucide-react';

const timestamp = `${Date.now()}-${uuidv4()}`;
const CHAT_MODES = [
  { id: "default", label: "Trả lời trực tiếp" },
  { id: "socratic", label: "Socratic" },
  { id: "debate", label: "Debate" },
];
const CHAT_MODE_GUIDE = [
  { id: "default", title: "Trả lời trực tiếp", description: "Hỏi nhanh về kiến thức, khái niệm và tài liệu môn học.", example: "Giải thích ngắn gọn khái niệm định vị thương hiệu.", Icon: BookOpen },
  { id: "socratic", title: "Socratic", description: "Trợ giảng hỏi gợi mở để bạn tự phân tích và tìm lời giải.", example: "Cùng mình phân tích vì sao khách hàng chọn sản phẩm này.", Icon: Lightbulb },
  { id: "debate", title: "Debate", description: "AI giữ lập trường đối lập để bạn luyện lập luận và phản biện.", example: "Mình cho rằng giảm giá luôn giúp tăng doanh thu.", Icon: Swords },
];

// Convert các delimiter LaTeX không chuẩn sang $...$ / $$...$$ để remark-math nhận được
const preprocessMath = (text) => {
  if (!text) return text;

  // \[...\] → $$...$$ (display/block math)
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_, m) => `\n$$\n${m.trim()}\n$$\n`);

  // \(...\) → $...$ (inline math)
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => `$${m}$`);

  // Bare [ ... ] trên dòng riêng có chứa lệnh LaTeX → $$...$$
  text = text.replace(/^[ \t]*\[([^\[\]\n]*\\[a-zA-Z][^\[\]\n]*)\][ \t]*$/gm, (_, m) => `$$${m.trim()}$$`);

  // Bare ( ... ) inline có chứa lệnh LaTeX (vd: \times, \sigma) → $...$
  text = text.replace(/(?<![a-zA-Z\d])\(([^()]*(?:\([^()]*\)[^()]*)*)\)(?![a-zA-Z\d])/g, (match, inner) => {
    if (/\\[a-zA-Z]/.test(inner)) {
      return `$${inner.trim()}$`;
    }
    return match;
  });

  return text;
};

const REMARK_PLUGINS = [remarkGfm, remarkMath];
const REHYPE_PLUGINS = [rehypeKatex];

// Hoisted ra module scope: nếu khai báo inline trong JSX thì mỗi render tạo
// object mới, ReactMarkdown không bail-out được và parse lại toàn bộ markdown.
const MD_COMPONENTS = {
  h1: ({node, ...props}) => <h1 className="text-xl font-bold mt-5 mb-2" {...props} />,
  h2: ({node, ...props}) => <h2 className="text-lg font-bold mt-4 mb-2" {...props} />,
  h3: ({node, ...props}) => <h3 className="text-base font-semibold mt-3 mb-1.5" {...props} />,
  p: ({node, ...props}) => <p className="mb-3 last:mb-0 leading-7" {...props} />,
  ul: ({node, ...props}) => <ul className="list-disc pl-5 mb-3 space-y-1" {...props} />,
  ol: ({node, ...props}) => <ol className="list-decimal pl-5 mb-3 space-y-1" {...props} />,
  li: ({node, ...props}) => <li className="leading-relaxed" {...props} />,
  strong: ({node, ...props}) => <strong className="font-semibold" {...props} />,
  em: ({node, ...props}) => <em className="italic" {...props} />,
  pre: ({node, ...props}) => <pre className="bg-gray-900 text-gray-100 rounded p-3 my-2 overflow-x-auto text-xs font-mono" {...props} />,
  code: ({node, className, children, ...props}) => {
    const isBlock = /language-(\w+)/.test(className || '');
    return isBlock
      ? <code className={`${className} text-xs font-mono`} {...props}>{children}</code>
      : <code className="bg-gray-100 text-gray-800 px-1 py-0.5 rounded text-xs font-mono" {...props}>{children}</code>;
  },
  blockquote: ({node, ...props}) => <blockquote className="border-l-2 border-gray-400 pl-3 italic text-gray-500 my-1" {...props} />,
  a: ({node, ...props}) => <a className="text-blue-500 underline hover:text-blue-700" target="_blank" rel="noopener noreferrer" {...props} />,
  hr: ({node, ...props}) => <hr className="my-2 border-gray-300" {...props} />,
  table: ({node, ...props}) => <div className="overflow-x-auto my-2"><table className="border-collapse text-xs w-full" {...props} /></div>,
  thead: ({node, ...props}) => <thead className="bg-gray-50" {...props} />,
  th: ({node, ...props}) => <th className="border border-gray-300 px-2 py-1 font-semibold text-left" {...props} />,
  td: ({node, ...props}) => <td className="border border-gray-300 px-2 py-1" {...props} />,
  tr: ({node, ...props}) => <tr className="even:bg-gray-50" {...props} />,
};

// Một row là hàm thuần của `message`. memo() so sánh shallow prop `message`:
// khi stream token, applyBotUpdate chỉ thay object của bubble đang chạy nên
// các tin nhắn còn lại giữ nguyên identity và bỏ qua được re-render.
const ChatMessageRow = memo(function ChatMessageRow({ message, onShowSources }) {
  const mdText = useMemo(() => preprocessMath(message.text || ''), [message.text]);
  const isUser = message.sender === "user";

  return (
    <div className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`${isUser ? "chat-user-bubble max-w-[min(88%,42rem)] rounded-3xl bg-[#f4f4f4] px-5 py-3.5 text-gray-900" : "w-full max-w-3xl py-2 text-gray-800"} break-words ${message.historyId ? "opacity-90" : ""}`}>
        <ReactMarkdown
          className="text-[15px] whitespace-normal"
          remarkPlugins={REMARK_PLUGINS}
          rehypePlugins={REHYPE_PLUGINS}
          components={MD_COMPONENTS}
        >{mdText}</ReactMarkdown>
        {message.streaming && (
          <span
            className="inline-block w-1.5 h-4 ml-0.5 bg-blue-500 align-middle"
            style={{ animation: 'pulse 1s ease-in-out infinite' }}
            aria-hidden
          />
        )}
        <div className={`flex items-center mt-2 text-[11px] ${isUser ? "justify-end text-gray-500" : "justify-start text-gray-400"}`}>
          <p>
            {message.historyId && <span className="text-xs opacity-70">📜 </span>}
            {message.streaming ? 'Đang trả lời...' : message.timestamp}
          </p>
          {!isUser && Array.isArray(message.sources) && message.sources.length > 0 && <button
            type="button"
            onClick={() => onShowSources?.(message.sources)}
            className="ml-3 rounded-full px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
            aria-label={`Xem ${message.sources.length} nguồn tài liệu`}
          ><BookOpen size={13} className="mr-1 inline" />Nguồn ({message.sources.length})</button>}
          {/* {message.sender === "bot" && (
            <div className="flex items-center space-x-2">
              <button
                onClick={() => handleToggleSpeaker(message.text)}
                className="text-gray-500 hover:text-gray-700 focus:outline-none"
              >
                {isSpeakerActive ? (
                  <FaVolumeUp className="w-4 h-4" />
                ) : (
                  <FaVolumeMute className="w-4 h-4" />
                )}
              </button>
              {message.sources && (
                <button
                  onClick={() => toggleSourcePopup(message.sources)}
                  className="text-blue-500 hover:underline focus:outline-none"
                >
                  View Sources
                </button>
              )}
            </div>
          )} */}
        </div>
      </div>
    </div>
  );
});

const UnifiedChatbot = ({
  chatbotConfig, // { id, name, source, quizTopic, avatar }
  isSpeakerActive,
  toggleSpeaker,
  speakText,
  toggleSourcePopup,
  isLoading,
  setIsLoading,
}) => {
  const [inputMessage, setInputMessage] = useState("");
  const [isVoiceInputActive, setIsVoiceInputActive] = useState(false);
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [apiUrl, setApiUrl] = useState("");
  const [showChapterSelector, setShowChapterSelector] = useState(false);
  const [availableChapters, setAvailableChapters] = useState([]);
  const [availableQuestionCount, setAvailableQuestionCount] = useState(0);
  const [selectedChapters, setSelectedChapters] = useState([]);
  const [quizSelectionMode, setQuizSelectionMode] = useState("random");
  const [quizQuestionCount, setQuizQuestionCount] = useState(10);
  const [quizRangeStart, setQuizRangeStart] = useState(1);
  const [answerDisplayMode, setAnswerDisplayMode] = useState("sequential");
  const [orderedPracticeScope, setOrderedPracticeScope] = useState(null);
  const [isLoadingChapters, setIsLoadingChapters] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [messages, setMessages] = useState([]);
  const [sessionId, setSessionId] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [selectedMode, setSelectedMode] = useState("default");
  const [chatTheme, setChatTheme] = useState(() => {
    try {
      const savedTheme = localStorage.getItem("mba-course-chat-theme");
      return ["light", "dark", "winter", "forest"].includes(savedTheme) ? savedTheme : "light";
    } catch {
      return "light";
    }
  });
  const [isModeFinished, setIsModeFinished] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);
  const [isMobileModeGuideOpen, setIsMobileModeGuideOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [sessionMenuId, setSessionMenuId] = useState(null);
  const [editingSessionId, setEditingSessionId] = useState(null);
  const [editingSessionTitle, setEditingSessionTitle] = useState("");
  const [deletingSessionId, setDeletingSessionId] = useState(null);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState("success"); // success, error
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const chatHistoryRef = useRef(null);
  const speechRecognition = useRef(null);
  const inactivityTimerRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem("mba-course-chat-theme", chatTheme);
    } catch {
      // Theme stays active for this session when browser storage is unavailable.
    }
  }, [chatTheme]);

  // Các tin nhắn loading thú vị (memoized)
  const loadingMessages = useMemo(() => [
    { text: "Trợ lý AI đang suy nghĩ...", emoji: "💭", subtitle: "Đang xử lý câu hỏi của bạn" },
    { text: "Đang tìm kiếm thông tin...", emoji: "🔍", subtitle: "Chờ chút nhé, sắp có kết quả rồi" },
    { text: "Đang phân tích dữ liệu...", emoji: "📊", subtitle: "Hệ thống đang làm việc chăm chỉ" },
    { text: "Chuẩn bị câu trả lời...", emoji: "✨", subtitle: "Sắp xong rồi, kiên nhẫn tí nha" },
    { text: "Đang kết nối với AI...", emoji: "🤖", subtitle: "Trí tuệ nhân tạo đang hoạt động" }
  ], []);

  // Trích xuất userId từ access_token
  const accessToken = localStorage.getItem('access_token');
  let username = null;

  if (accessToken) {
    try {
      const decodedToken = jwtDecode(accessToken);
      username = decodedToken.sub;
    } catch (error) {
      console.error('Failed to decode access token:', error);
    }
  }

  const sessionStorageKey = useMemo(
    () => `mba-course-session:${username || 'anonymous'}:${chatbotConfig.source || 'unknown'}`,
    [username, chatbotConfig.source]
  );

  const rememberSessionId = useCallback((value) => {
    const normalized = String(value || '').trim();
    if (!normalized) return null;
    sessionStorage.setItem(sessionStorageKey, normalized);
    setSessionId(normalized);
    return normalized;
  }, [sessionStorageKey]);

  const ensureSessionId = useCallback(() => {
    const existing = sessionStorage.getItem(sessionStorageKey);
    return rememberSessionId(existing || uuidv4());
  }, [rememberSessionId, sessionStorageKey]);

  // Function để format lịch sử chat từ API thành format message
  const formatChatHistoryToMessages = useCallback((chatHistoryData) => {
    const formattedMessages = [];

    chatHistoryData.forEach(chatItem => {
      // Thêm tin nhắn của user
      formattedMessages.push({
        id: `user-${chatItem._id}`,
        text: chatItem.message,
        sender: "user",
        timestamp: new Date(chatItem.timestamp).toLocaleTimeString(),
        historyId: chatItem._id,
        modeControl: Boolean(chatItem.mode_finished),
      });

      // Xử lý response của bot
      let botText = "";
      let sources = [];

      if (typeof chatItem.response === 'string') {
        botText = chatItem.response;
      } else if (chatItem.response && typeof chatItem.response === 'object') {
        if (chatItem.response.response) {
          botText = chatItem.response.response;
        } else {
          botText = JSON.stringify(chatItem.response);
        }

        if (chatItem.response.sources && Array.isArray(chatItem.response.sources)) {
          sources = chatItem.response.sources;
        }
      }

      // Thêm tin nhắn của bot
      formattedMessages.push({
        id: `bot-${chatItem._id}`,
        text: botText,
        sender: "bot",
        timestamp: new Date(chatItem.timestamp).toLocaleTimeString(),
        sources: sources,
        historyId: chatItem._id
      });
    });

    return formattedMessages;
  }, []);

  const loadCourseSessions = useCallback(async () => {
    if (!username || !chatbotConfig.source) return [];
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(API_ENDPOINTS.CHAT_SESSIONS(username, chatbotConfig.source, 50, 0), {
        headers: {
          "accept": "application/json",
          "Authorization": token ? `Bearer ${token}` : "",
          "ngrok-skip-browser-warning": "69420",
        },
      });
      if (!response.ok) throw new Error(`Sessions HTTP ${response.status}`);
      const data = await response.json();
      const fetched = data.sessions || [];
      setSessions(fetched);
      return fetched;
    } catch (error) {
      console.error('Error loading chat sessions:', error);
      setSessions([]);
      return [];
    }
  }, [username, chatbotConfig.source]);

  const loadSessionMessages = useCallback(async (selectedSessionId) => {
    if (!selectedSessionId) {
      setMessages([]);
      return;
    }
    setIsLoadingHistory(true);
    try {
      const token = localStorage.getItem('access_token');
      const response = await fetch(API_ENDPOINTS.CHAT_SESSION_DETAIL(selectedSessionId), {
        headers: {
          "accept": "application/json",
          "Authorization": token ? `Bearer ${token}` : "",
          "ngrok-skip-browser-warning": "69420",
        },
      });
      if (!response.ok) throw new Error(`Session HTTP ${response.status}`);
      const data = await response.json();
      const history = data.history || data.chat_history || [];
      const formatted = formatChatHistoryToMessages(history);
      setMessages(formatted);
      const savedMode = history.find((item) => ["default", "socratic", "debate"].includes(item.mode))?.mode || "default";
      setSelectedMode(savedMode);
      setIsModeFinished(Boolean(history[history.length - 1]?.mode_finished));
    } catch (error) {
      console.error('Error loading chat session:', error);
      setMessages([]);
    } finally {
      setIsLoadingHistory(false);
    }
  }, [formatChatHistoryToMessages]);

  const startNewChat = useCallback(() => {
    rememberSessionId(uuidv4());
    setMessages([]);
    setIsModeFinished(false);
  }, [rememberSessionId]);

  const changeChatMode = useCallback((nextMode) => {
    if (nextMode === selectedMode) return;
    if (messages.some((message) => message.sender === "user" && !message.modeControl)) {
      rememberSessionId(uuidv4());
      setMessages([]);
      setIsModeFinished(false);
    }
    setSelectedMode(nextMode);
  }, [messages, rememberSessionId, selectedMode]);

  const openChatSession = useCallback((selectedSessionId) => {
    setSessionMenuId(null);
    rememberSessionId(selectedSessionId);
    loadSessionMessages(selectedSessionId);
  }, [rememberSessionId, loadSessionMessages]);

  // Function để hiển thị toast notification
  const showToastNotification = useCallback((message, type = "success") => {
    setToastMessage(message);
    setToastType(type);
    setShowToast(true);
    setTimeout(() => {
      setShowToast(false);
    }, 3000);
  }, []);

  // Function để xóa lịch sử chat
  const clearChatHistory = useCallback(async () => {
    if (!username || !chatbotConfig.source) return;
    setShowDeleteConfirm(true);
  }, [username, chatbotConfig.source]);

  // Function để xác nhận xóa lịch sử chat
  const confirmClearHistory = useCallback(async () => {
    setShowDeleteConfirm(false);
    setIsLoadingHistory(true);

    try {
      const token = localStorage.getItem('access_token');
      const headers = {
        "accept": "application/json",
        "ngrok-skip-browser-warning": "69420",
      };

      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(
        API_ENDPOINTS.DELETE_CHAT_HISTORY(username, chatbotConfig.source),
        {
          method: "DELETE",
          headers: headers,
        }
      );

      if (response.ok) {
        const data = await response.json();
        if (data.status === "ok") {
          setMessages([]);
          setSessions([]);
          setIsModeFinished(false);
          rememberSessionId(uuidv4());
          showToastNotification(`🎉 Đã xóa thành công ${data.deleted_count} tin nhắn chat!`, "success");
        }
      } else {
        showToastNotification("❌ Có lỗi xảy ra khi xóa lịch sử chat. Vui lòng thử lại sau.", "error");
      }
    } catch (error) {
      console.error('Error clearing chat history:', error);
      showToastNotification("❌ Có lỗi xảy ra khi xóa lịch sử chat. Vui lòng thử lại sau.", "error");
    } finally {
      setIsLoadingHistory(false);
    }
  }, [username, chatbotConfig.source, rememberSessionId, showToastNotification]);

  const openQuizPractice = useCallback((chapters = [], mode = "random", count = 10, rangeStart = null, rangeEnd = null) => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
    if (mode === "ordered") {
      setOrderedPracticeScope({ topic: chatbotConfig.quizTopic, chapters, range_start: rangeStart, range_end: rangeEnd });
      setApiUrl(API_ENDPOINTS.ORDERED_PRACTICE_BATCH(chatbotConfig.quizTopic, chapters, count, rangeStart, rangeEnd));
    } else {
      setOrderedPracticeScope(null);
      setApiUrl(API_ENDPOINTS.RANDOM_QUESTIONS(chatbotConfig.quizTopic, chapters, mode, count, rangeStart, rangeEnd));
    }
    setIsQuizOpen(true);
  }, [chatbotConfig.quizTopic]);

  const selectedChapter = availableChapters.find((chapter) => chapter.value === selectedChapters[0]);
  const selectedQuestionTotal = selectedChapter?.count ?? availableQuestionCount;
  const maxQuestionCount = selectedQuestionTotal > 0 ? selectedQuestionTotal : 50;
  const enteredQuestionCount = Number(quizQuestionCount);
  const effectiveQuestionBatchSize = Number.isInteger(enteredQuestionCount) && enteredQuestionCount > 0
    ? Math.min(enteredQuestionCount, maxQuestionCount)
    : Math.min(50, maxQuestionCount);
  const selectedRangeEnd = selectedQuestionTotal > 0
    ? Math.min(quizRangeStart + effectiveQuestionBatchSize - 1, selectedQuestionTotal)
    : quizRangeStart + effectiveQuestionBatchSize - 1;
  const selectedRangeCount = selectedRangeEnd == null
    ? effectiveQuestionBatchSize
    : Math.max(0, selectedRangeEnd - quizRangeStart + 1);
  const questionCountError = quizQuestionCount === ""
    ? "Nhập số câu hỏi cần luyện tập."
    : !Number.isInteger(enteredQuestionCount) || enteredQuestionCount < 1
      ? "Số câu hỏi phải là số nguyên lớn hơn 0."
      : enteredQuestionCount > maxQuestionCount
        ? `Bạn nhập ${enteredQuestionCount} câu nhưng ${selectedChapter ? selectedChapter.label : "môn này"} chỉ có ${maxQuestionCount} câu. Hãy nhập số không vượt quá ${maxQuestionCount}.`
        : "";
  const questionCountPresets = [...new Set([10, 20, 40, 50, 100, maxQuestionCount])]
    .filter((count) => count <= maxQuestionCount && (count <= 100 || count === maxQuestionCount))
    .sort((a, b) => a - b);
  const questionRangeOptions = selectedQuestionTotal > 0
    ? Array.from({ length: Math.ceil(selectedQuestionTotal / effectiveQuestionBatchSize) }, (_, index) => ({
        start: index * effectiveQuestionBatchSize + 1,
        end: Math.min((index + 1) * effectiveQuestionBatchSize, selectedQuestionTotal),
      }))
    : [];

  const updateQuestionCount = (value) => {
    setQuizQuestionCount(value);
    const nextCount = Number(value);
    if (Number.isInteger(nextCount) && nextCount > 0) {
      setQuizRangeStart((currentStart) => selectedQuestionTotal > 0
        ? Math.floor((currentStart - 1) / nextCount) * nextCount + 1
        : 1);
    }
  };

  const handleStartQuizWithSelectedChapters = useCallback(() => {
    if (availableChapters.length > 0 && selectedChapters.length === 0) {
      showToastNotification("Vui lòng chọn ít nhất một chương để luyện tập.", "error");
      return;
    }
    const requestedCount = Number(quizQuestionCount);
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > maxQuestionCount) {
      showToastNotification(`Số câu phải từ 1 đến ${maxQuestionCount}.`, "error");
      return;
    }

    setShowChapterSelector(false);
    const hasQuestionRanges = quizSelectionMode !== "random" && (selectedChapter || availableQuestionCount > 0);
    const rangeEnd = hasQuestionRanges
      ? Math.min(quizRangeStart + requestedCount - 1, selectedChapter?.count ?? availableQuestionCount)
      : null;
    openQuizPractice(selectedChapters, quizSelectionMode, requestedCount, hasQuestionRanges ? quizRangeStart : null, rangeEnd);
  }, [availableChapters, availableQuestionCount, maxQuestionCount, openQuizPractice, quizQuestionCount, quizRangeStart, quizSelectionMode, selectedChapter, selectedChapters, showToastNotification]);

  const handleOpenQuiz = useCallback(async () => {
    if (!chatbotConfig.quizTopic || chatbotConfig.quizTopic === "tonghop") {
      setAvailableChapters([]);
      setAvailableQuestionCount(0);
      setSelectedChapters([]);
      setQuizSelectionMode("random");
      setQuizQuestionCount(10);
      setQuizRangeStart(1);
      setShowChapterSelector(true);
      return;
    }

    setIsLoadingChapters(true);
    try {
      const response = await fetch(API_ENDPOINTS.QUIZ_CHAPTERS(chatbotConfig.quizTopic));
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Không thể tải danh sách chương.");
      }

      const chapters = data.chapters || [];
      setAvailableChapters(chapters);
      setAvailableQuestionCount(data.total_questions || 0);
      setSelectedChapters(chapters.length ? [chapters[0].value] : []);
      setQuizSelectionMode("ordered");
      setQuizQuestionCount(Math.min(50, chapters[0]?.count || data.total_questions || 10));
      setQuizRangeStart(1);
      setAnswerDisplayMode("sequential");
      setShowChapterSelector(true);
    } catch (error) {
      console.error("Error loading quiz chapters:", error);
      showToastNotification(error.message || "Không thể tải danh sách chương.", "error");
      setAvailableChapters([]);
      setAvailableQuestionCount(0);
      setSelectedChapters([]);
      setShowChapterSelector(false);
    } finally {
      setIsLoadingChapters(false);
    }
  }, [chatbotConfig.quizTopic, showToastNotification]);

  const handleExplanationRequest = useCallback(async (explanationData) => {
    const dataToSend = { ...explanationData, source: chatbotConfig.source };
    setIsLoading(true);

    try {
      const response = await fetch(API_ENDPOINTS.MBA_EXPLANATION, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(dataToSend)
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Server Error: ${response.status}`);
      }

      const data = await response.json();
      if (data.explanations && data.explanations[0]) {
        let explanation = data.explanations[0].explanation;
        if (typeof explanation !== 'string') {
          if (explanation.text && typeof explanation.text === 'string') {
            explanation = explanation.text;
          } else {
            explanation = JSON.stringify(explanation);
          }
        }
        let parsedText;
        try {
          parsedText = JSON.parse(explanation);
        } catch (parseError) {
          parsedText = { response: explanation, sources: [] };
        }
        const extractedText = parsedText.response || explanation;
        const sources = parsedText.sources || [];
        const botMessage = {
          id: uuidv4(),
          text: extractedText,
          sender: "bot",
          timestamp: new Date().toLocaleTimeString(),
          sources: sources,
        };
        setMessages(prev => [...prev, botMessage]);
        if (isSpeakerActive) {
          speakText(botMessage.text);
        }
      }
    } catch (error) {
      const errorMessage = {
        id: uuidv4(),
        text: "Có lỗi xảy ra khi tải giải thích. Vui lòng thử lại sau.",
        sender: "bot",
        timestamp: new Date().toLocaleTimeString(),
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  }, [chatbotConfig.source, isSpeakerActive, speakText, setIsLoading]);

  const formatSourceLabels = useCallback((rawSources) => {
    if (!Array.isArray(rawSources)) return [];
    return rawSources.map((source) => {
      if (typeof source === 'string') return source;
      const name = source.file_name || source.file_path || 'Tài liệu';
      const snippet = source.text || source.section_summary || '';
      const short = String(snippet).length > 200 ? `${String(snippet).slice(0, 200)}...` : snippet;
      return short ? `${name}: ${short}` : name;
    });
  }, []);

  const handleSendMessage = useCallback(async (overrideText = null, options = {}) => {
    const questionText = String(overrideText ?? inputMessage).trim();
    const completedStudentTurns = messages.filter((message) => message.sender === "user" && !message.modeControl).length;
    const modeLimit = selectedMode === "socratic" ? 5 : selectedMode === "debate" ? 3 : Infinity;
    if (questionText && !isLoading && (options.modeFinish || completedStudentTurns < modeLimit)) {
      setIsLoading(true);
      setLoadingMessageIndex(0);

      const newMessage = {
        id: uuidv4(),
        text: questionText,
        sender: "user",
        timestamp: new Date().toLocaleTimeString(),
        modeControl: Boolean(options.modeFinish),
      };
      setMessages(prev => [...prev, newMessage]);
      setInputMessage("");
      const modeTurn = options.modeFinish
        ? Math.max(completedStudentTurns, 1)
        : completedStudentTurns + 1;

      try {
        const activeSessionId = sessionId || ensureSessionId();
        const token = localStorage.getItem('access_token');
        const headers = new Headers({
          "ngrok-skip-browser-warning": "69420",
        });

        // Chatbot tổng hợp (id === 0): giữ GET non-stream cũ
        if (chatbotConfig.id === 0) {
          const apiEndpoint = API_ENDPOINTS.MBA_RAG_TONGHOP(timestamp, questionText);
          const response = await fetch(apiEndpoint, { method: "GET", headers });
          const result = await response.json();
          const botResponse = {
            id: uuidv4(),
            text: result.text,
            sender: "bot",
            timestamp: new Date().toLocaleTimeString(),
            sources: Object.entries(result.source || {}).map(([key, value]) => `${key}: ${value}`),
          };
          setMessages(prev => [...prev, botResponse]);
          if (isSpeakerActive) speakText(botResponse.text);
          return;
        }

        // Chat thường: SSE streaming (1 bubble). Lỗi → fallback GET /rag/ cùng bubble.
        if (token) {
          headers.append('Authorization', `Bearer ${token}`);
        }

        const botId = uuidv4();
        let fullText = '';
        let gotFirstToken = false;
        let botBubbleCreated = false;

        // Chỉ tạo 1 bubble bot khi có token đầu (tránh 2 ô: ▋ + loading)
        const ensureBotBubble = () => {
          if (botBubbleCreated) return;
          botBubbleCreated = true;
          setIsLoading(false); // tắt spinner loading — chỉ còn bubble stream
          setMessages(prev => [...prev, {
            id: botId,
            text: '',
            sender: 'bot',
            timestamp: new Date().toLocaleTimeString(),
            sources: [],
            streaming: true,
          }]);
        };

        const applyBotUpdate = (patch) => {
          ensureBotBubble();
          setMessages(prev => prev.map((m) => (m.id === botId ? { ...m, ...patch } : m)));
        };

        const finishWithNonStream = async () => {
          const apiEndpoint = API_ENDPOINTS.RAG(
            username || 'anonymous',
            questionText,
            chatbotConfig.source,
            true,
            activeSessionId
          );
          const fallbackUrl = new URL(apiEndpoint, window.location.href);
          fallbackUrl.searchParams.set('mode', selectedMode);
          fallbackUrl.searchParams.set('modeTurn', String(modeTurn));
          fallbackUrl.searchParams.set('modeFinish', String(Boolean(options.modeFinish)));
          const h = new Headers({ "ngrok-skip-browser-warning": "69420" });
          if (token) h.append('Authorization', `Bearer ${token}`);
          const response = await fetch(fallbackUrl.toString(), { method: 'GET', headers: h });
          if (!response.ok) {
            throw new Error(`RAG HTTP ${response.status}`);
          }
          const result = await response.json();
          if (result.session_id) rememberSessionId(result.session_id);
          const answerPayload = result.answer || {};
          const text = answerPayload.response || (typeof answerPayload === 'string' ? answerPayload : '') || '';
          fullText = text;
          applyBotUpdate({
            text: text || 'Không nhận được phản hồi.',
            sources: formatSourceLabels(answerPayload.sources || []),
            streaming: false,
          });
          if (text && isSpeakerActive) speakText(text);
        };

        try {
          const streamHeaders = new Headers(headers);
          streamHeaders.append('Content-Type', 'application/json');
          streamHeaders.append('Accept', 'text/event-stream');

          // Chỉ hiện loading spinner (1 ô) cho đến token đầu
          const response = await fetch(API_ENDPOINTS.RAG_STREAMING, {
            method: 'POST',
            headers: streamHeaders,
            body: JSON.stringify({
              userId: username || 'anonymous',
              text: questionText,
              source: chatbotConfig.source,
              save: true,
              mode: selectedMode,
              sessionId: activeSessionId,
              metadata: {
                subjectName: chatbotConfig.name || '',
                modeTurn,
                modeFinish: Boolean(options.modeFinish),
              },
            }),
          });

          if (!response.ok) {
            throw new Error(`Stream HTTP ${response.status}`);
          }
          if (!response.body) {
            throw new Error('Stream body unavailable');
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            // Chuẩn hóa xuống dòng (proxy đôi khi dùng \r\n)
            buffer = buffer.replace(/\r\n/g, '\n');
            const parts = buffer.split('\n\n');
            buffer = parts.pop() || '';

            for (const part of parts) {
              const lines = part.split('\n');
              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith(':')) continue;
                if (!trimmed.startsWith('data:')) continue;
                const payload = trimmed.slice(5).trim();
                if (!payload || payload === '[DONE]') continue;

                let event;
                try {
                  event = JSON.parse(payload);
                } catch {
                  continue;
                }

                if (event.session_id) rememberSessionId(event.session_id);
                const stage = event.stage;
                if (stage === 'token' && event.content != null && event.content !== '') {
                  fullText += event.content;
                  gotFirstToken = true;
                  applyBotUpdate({ text: fullText, streaming: true });
                } else if (stage === 'sources' && Array.isArray(event.sources)) {
                  if (gotFirstToken) {
                    applyBotUpdate({ sources: formatSourceLabels(event.sources) });
                  }
                } else if (stage === 'complete') {
                  const finalText = event.response || fullText;
                  fullText = finalText || fullText;
                  if (fullText) {
                    applyBotUpdate({
                      text: fullText,
                      sources: formatSourceLabels(event.sources || []),
                      streaming: false,
                    });
                  }
                } else if (stage === 'error') {
                  throw new Error(event.message || 'Lỗi stream từ server');
                }
              }
            }
          }

          if (!fullText) {
            throw new Error('Stream rỗng');
          }
          applyBotUpdate({ streaming: false });
          if (options.modeFinish || (selectedMode !== "default" && modeTurn >= modeLimit)) {
            setIsModeFinished(true);
          }
          if (fullText && isSpeakerActive) speakText(fullText);
        } catch (streamErr) {
          console.warn('Stream failed, fallback non-stream:', streamErr);
          if (gotFirstToken && fullText) {
            applyBotUpdate({ streaming: false });
          } else {
            // Vẫn đang loading spinner → fallback non-stream vào 1 bubble
            await finishWithNonStream();
          }
        }
      } catch (error) {
        console.error('Chat send error:', error);
        setMessages(prev => [...prev, {
          id: uuidv4(),
          text: `Không kết nối được máy chủ${error?.message ? ` (${error.message})` : ''}. Thử lại sau.`,
          sender: 'bot',
          timestamp: new Date().toLocaleTimeString(),
        }]);
      } finally {
        setIsLoading(false);
        if (chatbotConfig.id !== 0) loadCourseSessions();
      }
    }
  }, [inputMessage, isLoading, messages, selectedMode, chatbotConfig.id, chatbotConfig.name, chatbotConfig.source, username, sessionId, ensureSessionId, rememberSessionId, isSpeakerActive, speakText, setIsLoading, formatSourceLabels, loadCourseSessions]);

  const handleKeyPress = useCallback((e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  }, [handleSendMessage]);

  const toggleVoiceInput = useCallback(() => {
    if (isVoiceInputActive) {
      speechRecognition.current.stop();
    } else {
      speechRecognition.current.start();
    }
    setIsVoiceInputActive(!isVoiceInputActive);
  }, [isVoiceInputActive]);

  const handleToggleSpeaker = useCallback((messageText) => {
    if (!isSpeakerActive) {
      speakText(messageText);
    }
    toggleSpeaker();
  }, [isSpeakerActive, speakText, toggleSpeaker]);

  useEffect(() => {
    if (chatHistoryRef.current) {
      chatHistoryRef.current.scrollTop = chatHistoryRef.current.scrollHeight;
    }
    if ("webkitSpeechRecognition" in window) {
      speechRecognition.current = new window.webkitSpeechRecognition();
      speechRecognition.current.continuous = true;
      speechRecognition.current.interimResults = true;
      speechRecognition.current.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map(result => result[0])
          .map(result => result.transcript)
          .join("");
        setInputMessage(transcript);
      };
      speechRecognition.current.onerror = (event) => {
        setIsVoiceInputActive(false);
      };
    }
    return () => {
      if (speechRecognition.current) {
        speechRecognition.current.stop();
      }
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (chatHistoryRef.current) {
      chatHistoryRef.current.scrollTop = chatHistoryRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setSessions([]);
    setIsModeFinished(false);
    if (!chatbotConfig?.source || !username) return undefined;

    (async () => {
      setIsLoadingHistory(true);
      const availableSessions = await loadCourseSessions();
      if (cancelled) return;
      const rememberedId = sessionStorage.getItem(sessionStorageKey);
      const currentSession = availableSessions.find((item) => item.session_id === rememberedId);
      const selectedId = currentSession?.session_id || availableSessions[0]?.session_id;
      if (selectedId) {
        rememberSessionId(selectedId);
        await loadSessionMessages(selectedId);
      } else {
        ensureSessionId();
      }
      if (!cancelled) setIsLoadingHistory(false);
    })();

    return () => { cancelled = true; };
  }, [chatbotConfig?.source, username, loadCourseSessions, loadSessionMessages, sessionStorageKey, rememberSessionId, ensureSessionId]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  }, [inputMessage]);

  // Effect để thay đổi loading message theo thời gian
  useEffect(() => {
    let interval;
    if (isLoading) {
      interval = setInterval(() => {
        setLoadingMessageIndex(prev => (prev + 1) % loadingMessages.length);
      }, 2000); // Thay đổi message mỗi 2 giây
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isLoading, loadingMessages.length]);

  const studentTurnCount = messages.filter((message) => message.sender === "user" && !message.modeControl).length;
  const modeTurnLimit = selectedMode === "socratic" ? 5 : selectedMode === "debate" ? 3 : Infinity;
  const modeLimitReached = selectedMode !== "default" && (isModeFinished || (!isLoading && studentTurnCount >= modeTurnLimit));
  const canEndModeEarly = selectedMode !== "default" && !modeLimitReached && studentTurnCount > 0 && !isLoading;

  const saveSessionTitle = async (item) => {
    const itemId = item.session_id || item._id;
    const title = editingSessionTitle.trim();
    if (!title) {
      setEditingSessionId(null);
      return;
    }
    try {
      const token = localStorage.getItem("access_token");
      const response = await fetch(API_ENDPOINTS.CHAT_SESSION_DETAIL(itemId), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": token ? `Bearer ${token}` : "",
          "ngrok-skip-browser-warning": "69420",
        },
        body: JSON.stringify({ title }),
      });
      if (!response.ok) throw new Error(`Rename HTTP ${response.status}`);
      setSessions((current) => current.map((session) =>
        (session.session_id || session._id) === itemId ? { ...session, title } : session
      ));
      setEditingSessionId(null);
      showToastNotification("Đã đổi tên cuộc trò chuyện.");
    } catch (error) {
      console.error("Error renaming chat session:", error);
      showToastNotification("Không thể đổi tên cuộc trò chuyện. Vui lòng thử lại.", "error");
    }
  };

  const deleteSingleSession = async () => {
    if (!deletingSessionId) return;
    const targetId = deletingSessionId;
    setIsLoadingHistory(true);
    try {
      const token = localStorage.getItem("access_token");
      const response = await fetch(API_ENDPOINTS.DELETE_CHAT_SESSION(targetId), {
        method: "DELETE",
        headers: {
          "Authorization": token ? `Bearer ${token}` : "",
          "ngrok-skip-browser-warning": "69420",
        },
      });
      if (!response.ok) throw new Error(`Delete session HTTP ${response.status}`);
      setSessions((current) => current.filter((session) => (session.session_id || session._id) !== targetId));
      setDeletingSessionId(null);
      setSessionMenuId(null);
      if (targetId === sessionId) startNewChat();
      showToastNotification("Đã xóa cuộc trò chuyện.");
    } catch (error) {
      console.error("Error deleting chat session:", error);
      setDeletingSessionId(null);
      showToastNotification("Không thể xóa cuộc trò chuyện. Vui lòng thử lại.", "error");
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const renderSessionRow = (item, mobile = false) => {
    const itemId = item.session_id || item._id;
    const title = item.title || item.first_message || item.last_message || "Cuộc trò chuyện mới";
    const modeLabel = CHAT_MODES.find((mode) => mode.id === item.mode)?.label;
    const active = itemId === sessionId;
    return (
      <div key={itemId} data-chat-session-row data-active={active ? "true" : "false"} className={`group relative flex items-center rounded-lg ${active ? "bg-gray-200" : "hover:bg-gray-100"}`}>
        {editingSessionId === itemId ? <input
          autoFocus
          maxLength={80}
          value={editingSessionTitle}
          onChange={(event) => setEditingSessionTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); saveSessionTitle(item); }
            if (event.key === "Escape") setEditingSessionId(null);
          }}
          aria-label="Tên cuộc trò chuyện"
          className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-gray-500"
        /> : <button
          type="button"
          onClick={() => { openChatSession(itemId); if (mobile) setIsMobileHistoryOpen(false); }}
          className={`min-w-0 flex-1 truncate px-3 py-2.5 text-left text-sm transition ${active ? "text-gray-900" : "text-gray-700"}`}
          title={title}
        >{modeLabel ? `${title} · ${modeLabel}` : title}</button>}
        {editingSessionId === itemId ? <div className="flex shrink-0 items-center pr-1">
          <button type="button" onClick={() => saveSessionTitle(item)} className="rounded p-1.5 text-gray-600 hover:bg-white" title="Lưu tên" aria-label="Lưu tên"><Check size={15} /></button>
          <button type="button" onClick={() => setEditingSessionId(null)} className="rounded p-1.5 text-gray-500 hover:bg-white" title="Hủy" aria-label="Hủy"><CancelIcon size={15} /></button>
        </div> : <button
          type="button"
          onClick={() => setSessionMenuId((current) => current === itemId ? null : itemId)}
          className={`mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-white ${sessionMenuId === itemId ? "visible" : "md:invisible md:group-hover:visible"}`}
          title="Tùy chọn cuộc trò chuyện"
          aria-label="Tùy chọn cuộc trò chuyện"
          aria-expanded={sessionMenuId === itemId}
        ><MoreHorizontal size={17} /></button>}
        {sessionMenuId === itemId && editingSessionId !== itemId && <div className="absolute right-1 top-10 z-30 w-40 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
          <button type="button" onClick={() => { setEditingSessionId(itemId); setEditingSessionTitle(title); setSessionMenuId(null); }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"><Pencil size={15} /> Đổi tên</button>
          <button type="button" onClick={() => { setDeletingSessionId(itemId); setSessionMenuId(null); }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-red-600 hover:bg-red-50"><Trash2 size={15} /> Xóa</button>
        </div>}
      </div>
    );
  };

  return (
    <div className="chat-theme-shell relative flex h-full min-h-0 overflow-hidden bg-white text-gray-900" data-theme={chatTheme}>
      {isMobileHistoryOpen && <div className="absolute inset-0 z-40 flex bg-black/30 md:hidden" onClick={() => setIsMobileHistoryOpen(false)}>
        <aside className="flex h-full w-[min(20rem,85vw)] flex-col bg-[#f9f9f9] p-3 shadow-xl" onClick={(event) => event.stopPropagation()}>
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="truncate text-sm font-semibold">{chatbotConfig.name || "Lịch sử chat"}</span>
            <button type="button" onClick={() => setIsMobileHistoryOpen(false)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-200" aria-label="Đóng lịch sử"><X size={18} /></button>
          </div>
          <button type="button" onClick={() => { startNewChat(); setIsMobileHistoryOpen(false); }} className="mb-3 flex min-h-10 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium hover:bg-gray-100"><MessageSquarePlus size={17} /> Chat mới</button>
          <label className="mb-3 flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700">
            <Palette size={16} className="shrink-0 text-gray-500" />
            <span className="shrink-0 text-xs font-medium">Chủ đề</span>
            <select value={chatTheme} onChange={(event) => setChatTheme(event.target.value)} className="min-w-0 flex-1 bg-transparent text-right text-xs outline-none" aria-label="Chọn giao diện chat">
              <option value="light">PTIT sáng</option><option value="dark">Cực quang</option><option value="winter">Hoàng hôn</option><option value="forest">Rừng sâu</option>
            </select>
          </label>
          <p className="px-2 pb-2 text-xs font-medium text-gray-500">Các phiên gần đây</p>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {sessions.map((item) => renderSessionRow(item, true))}
            {sessions.length === 0 && <p className="px-2 py-3 text-xs text-gray-500">Các cuộc trò chuyện của môn này sẽ xuất hiện ở đây.</p>}
          </div>
        </aside>
      </div>}
      <aside className={`${isSidebarOpen ? "w-72" : "w-14"} hidden shrink-0 flex-col border-r border-gray-200 bg-[#f9f9f9] transition-[width] duration-200 md:flex`}>
        <div className={`flex h-14 items-center ${isSidebarOpen ? "justify-between px-3" : "justify-center"}`}>
          {isSidebarOpen && <span className="truncate px-1 text-sm font-semibold text-gray-800">{chatbotConfig.name || "Lịch sử chat"}</span>}
          <button
            type="button"
            onClick={() => setIsSidebarOpen((open) => !open)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-200"
            title={isSidebarOpen ? "Thu gọn thanh bên" : "Mở thanh bên"}
            aria-label={isSidebarOpen ? "Thu gọn thanh bên" : "Mở thanh bên"}
          >
            {isSidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
        </div>
        {!isSidebarOpen && <button type="button" onClick={startNewChat} className="mx-auto mt-2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-200" title="Chat mới" aria-label="Chat mới"><MessageSquarePlus size={17} /></button>}
        {isSidebarOpen && <>
          <div className="px-3 pb-3">
            <button type="button" onClick={startNewChat} className="flex min-h-10 w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-800 shadow-sm transition hover:bg-gray-100">
              <MessageSquarePlus size={17} /> Chat mới
            </button>
          </div>
          <label className="mx-3 mb-3 flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700">
            <Palette size={16} className="shrink-0 text-gray-500" />
            <span className="shrink-0 text-xs font-medium">Chủ đề</span>
            <select value={chatTheme} onChange={(event) => setChatTheme(event.target.value)} className="min-w-0 flex-1 bg-transparent text-right text-xs outline-none" aria-label="Chọn giao diện chat">
              <option value="light">PTIT sáng</option><option value="dark">Cực quang</option><option value="winter">Hoàng hôn</option><option value="forest">Rừng sâu</option>
            </select>
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            <p className="px-2 pb-2 pt-1 text-xs font-medium text-gray-500">Các phiên gần đây</p>
            {sessions.length === 0 && <p className="px-2 py-3 text-xs leading-5 text-gray-500">Các cuộc trò chuyện của môn này sẽ xuất hiện ở đây.</p>}
            <div className="space-y-1">
              {sessions.map((item) => renderSessionRow(item))}
            </div>
          </div>
        </>}
      </aside>
      {isMobileModeGuideOpen && <div className="absolute inset-0 z-40 flex justify-end bg-black/30 xl:hidden" onClick={() => setIsMobileModeGuideOpen(false)}>
        <aside className="flex h-full w-[min(21rem,90vw)] flex-col overflow-y-auto bg-white p-4 shadow-xl" onClick={(event) => event.stopPropagation()}>
          <div className="mb-4 flex items-start justify-between gap-3">
            <div><h2 className="text-base font-semibold text-gray-900">Chọn cách học</h2><p className="mt-1 text-xs leading-5 text-gray-500">Đổi chế độ bất cứ lúc nào.</p></div>
            <button type="button" onClick={() => setIsMobileModeGuideOpen(false)} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100" aria-label="Đóng giới thiệu chế độ"><X size={18} /></button>
          </div>
          <div className="space-y-3">{CHAT_MODE_GUIDE.map(({ id, title, description, example, Icon }) => <button key={id} type="button" data-chat-mode-card data-active={selectedMode === id ? "true" : "false"} onClick={() => { changeChatMode(id); setIsMobileModeGuideOpen(false); }} className={`w-full rounded-xl border p-3 text-left transition ${selectedMode === id ? "border-red-300 bg-red-50 ring-1 ring-red-100" : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"}`}>
            <span className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Icon size={17} className="chat-mode-icon text-red-700" />{title}{selectedMode === id && <span className="chat-mode-selected ml-auto text-[10px] font-medium text-red-700">Đang chọn</span>}</span>
            <span className="chat-mode-description mt-2 block text-xs leading-5 text-gray-600">{description}</span>
            <span className="chat-mode-example mt-2 block rounded-lg bg-white/80 px-2.5 py-2 text-xs leading-5 text-gray-500">Ví dụ: “{example}”</span>
          </button>)}</div>
        </aside>
      </div>}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <div className="flex h-12 shrink-0 items-center border-b border-gray-100 px-3 xl:hidden">
        <button type="button" onClick={() => setIsMobileHistoryOpen(true)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 md:hidden" aria-label="Mở lịch sử chat" title="Lịch sử chat"><FaHistory /></button>
        <button type="button" onClick={() => setIsMobileModeGuideOpen(true)} className="ml-1 inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-gray-700 hover:bg-gray-100 xl:hidden" aria-label="Xem các chế độ học"><Info size={16} />Cách học</button>
      </div>
      <style>{`
        @keyframes loadingProgress {
          0% { width: 0%; }
          50% { width: 70%; }
          100% { width: 100%; }
        }

        @keyframes fadeInOut {
          0%, 100% { opacity: 0.5; }
          50% { opacity: 1; }
        }

        .katex-display {
          max-width: 100%;
        }

        .katex {
          font-size: 1em;
        }

        .chat-theme-shell[data-theme="dark"] {
          --chat-bg: #080e1d; --chat-surface: #0d1628; --chat-side: #101b30;
          --chat-text: #f1f5ff; --chat-muted: #a8b8d2; --chat-border: #25324a; --chat-bubble: #1b3152;
          background: var(--chat-bg); color: var(--chat-text); color-scheme: dark;
        }
        .chat-theme-shell[data-theme="winter"] {
          --chat-bg: #1a1022; --chat-surface: #201429; --chat-side: #281831;
          --chat-text: #fff4f1; --chat-muted: #d2b8c8; --chat-border: #493049; --chat-bubble: #48243c;
          background: var(--chat-bg); color: var(--chat-text); color-scheme: dark;
        }
        .chat-theme-shell[data-theme="forest"] {
          --chat-bg: #071713; --chat-surface: #0d211a; --chat-side: #10271e;
          --chat-text: #edfff4; --chat-muted: #a6c9b2; --chat-border: #254638; --chat-bubble: #1c4432;
          background: var(--chat-bg); color: var(--chat-text); color-scheme: dark;
        }
        .chat-theme-shell[data-theme="dark"] main,
        .chat-theme-shell[data-theme="winter"] main,
        .chat-theme-shell[data-theme="forest"] main,
        .chat-theme-shell[data-theme="dark"] [class*="bg-white"],
        .chat-theme-shell[data-theme="winter"] [class*="bg-white"],
        .chat-theme-shell[data-theme="forest"] [class*="bg-white"] { background-color: var(--chat-surface) !important; color: var(--chat-text); }
        .chat-theme-shell[data-theme="dark"] aside,
        .chat-theme-shell[data-theme="winter"] aside,
        .chat-theme-shell[data-theme="forest"] aside { background-color: var(--chat-side) !important; border-color: var(--chat-border); }
        .chat-theme-shell[data-theme="dark"] [class*="text-gray-900"],
        .chat-theme-shell[data-theme="dark"] [class*="text-gray-800"],
        .chat-theme-shell[data-theme="dark"] [class*="text-gray-700"],
        .chat-theme-shell[data-theme="dark"] [class*="text-gray-600"],
        .chat-theme-shell[data-theme="winter"] [class*="text-gray-900"],
        .chat-theme-shell[data-theme="winter"] [class*="text-gray-800"],
        .chat-theme-shell[data-theme="winter"] [class*="text-gray-700"],
        .chat-theme-shell[data-theme="winter"] [class*="text-gray-600"],
        .chat-theme-shell[data-theme="forest"] [class*="text-gray-900"],
        .chat-theme-shell[data-theme="forest"] [class*="text-gray-800"],
        .chat-theme-shell[data-theme="forest"] [class*="text-gray-700"],
        .chat-theme-shell[data-theme="forest"] [class*="text-gray-600"] { color: var(--chat-text); }
        .chat-theme-shell[data-theme="dark"] [class*="text-gray-500"],
        .chat-theme-shell[data-theme="winter"] [class*="text-gray-500"],
        .chat-theme-shell[data-theme="forest"] [class*="text-gray-500"] { color: var(--chat-muted); }
        .chat-theme-shell[data-theme="dark"] [class*="border-gray-100"],
        .chat-theme-shell[data-theme="dark"] [class*="border-gray-200"],
        .chat-theme-shell[data-theme="winter"] [class*="border-gray-100"],
        .chat-theme-shell[data-theme="winter"] [class*="border-gray-200"],
        .chat-theme-shell[data-theme="forest"] [class*="border-gray-100"],
        .chat-theme-shell[data-theme="forest"] [class*="border-gray-200"] { border-color: var(--chat-border); }
        .chat-theme-shell[data-theme="dark"] [class*="bg-gray-50"],
        .chat-theme-shell[data-theme="dark"] [class*="bg-gray-100"],
        .chat-theme-shell[data-theme="winter"] [class*="bg-gray-50"],
        .chat-theme-shell[data-theme="winter"] [class*="bg-gray-100"],
        .chat-theme-shell[data-theme="forest"] [class*="bg-gray-50"],
        .chat-theme-shell[data-theme="forest"] [class*="bg-gray-100"] { background-color: var(--chat-side); }
        .chat-theme-shell[data-theme="dark"] [class*="hover:bg-gray-100"]:hover,
        .chat-theme-shell[data-theme="dark"] [class*="hover:bg-gray-200"]:hover,
        .chat-theme-shell[data-theme="winter"] [class*="hover:bg-gray-100"]:hover,
        .chat-theme-shell[data-theme="winter"] [class*="hover:bg-gray-200"]:hover,
        .chat-theme-shell[data-theme="forest"] [class*="hover:bg-gray-100"]:hover,
        .chat-theme-shell[data-theme="forest"] [class*="hover:bg-gray-200"]:hover { background-color: var(--chat-border); }
        .chat-theme-shell[data-theme="dark"] [data-chat-session-row][data-active="true"],
        .chat-theme-shell[data-theme="winter"] [data-chat-session-row][data-active="true"],
        .chat-theme-shell[data-theme="forest"] [data-chat-session-row][data-active="true"] { background-color: var(--chat-border); }
        .chat-theme-shell[data-theme="dark"] [data-chat-session-row] [class*="hover:bg-white"]:hover,
        .chat-theme-shell[data-theme="winter"] [data-chat-session-row] [class*="hover:bg-white"]:hover,
        .chat-theme-shell[data-theme="forest"] [data-chat-session-row] [class*="hover:bg-white"]:hover { background-color: var(--chat-border); }
        .chat-theme-shell[data-theme="dark"] [data-chat-mode-card],
        .chat-theme-shell[data-theme="winter"] [data-chat-mode-card],
        .chat-theme-shell[data-theme="forest"] [data-chat-mode-card] { background-color: var(--chat-side); border-color: var(--chat-border); color: var(--chat-text); }
        .chat-theme-shell[data-theme="dark"] [data-chat-mode-card][data-active="true"] { background: #203054; border-color: #62d8ef; box-shadow: 0 0 0 1px rgba(98,216,239,.22); }
        .chat-theme-shell[data-theme="winter"] [data-chat-mode-card][data-active="true"] { background: #47243d; border-color: #fb7185; box-shadow: 0 0 0 1px rgba(251,113,133,.2); }
        .chat-theme-shell[data-theme="forest"] [data-chat-mode-card][data-active="true"] { background: #173c2d; border-color: #4ade80; box-shadow: 0 0 0 1px rgba(74,222,128,.2); }
        .chat-theme-shell[data-theme="dark"] .chat-mode-example,
        .chat-theme-shell[data-theme="winter"] .chat-mode-example,
        .chat-theme-shell[data-theme="forest"] .chat-mode-example { background: rgba(0,0,0,.18) !important; color: var(--chat-muted); }
        .chat-theme-shell[data-theme="dark"] .chat-mode-icon { background: #203054 !important; }
        .chat-theme-shell[data-theme="winter"] .chat-mode-icon { background: #47243d !important; }
        .chat-theme-shell[data-theme="forest"] .chat-mode-icon { background: #173c2d !important; }
        .chat-theme-shell[data-theme="dark"] .chat-mode-example span,
        .chat-theme-shell[data-theme="winter"] .chat-mode-example span,
        .chat-theme-shell[data-theme="forest"] .chat-mode-example span { color: var(--chat-text); }
        .chat-theme-shell[data-theme="dark"] .chat-mode-icon,
        .chat-theme-shell[data-theme="dark"] .chat-mode-selected { color: #9deafe; }
        .chat-theme-shell[data-theme="winter"] .chat-mode-icon,
        .chat-theme-shell[data-theme="winter"] .chat-mode-selected { color: #fecdd3; }
        .chat-theme-shell[data-theme="forest"] .chat-mode-icon,
        .chat-theme-shell[data-theme="forest"] .chat-mode-selected { color: #bbf7d0; }
        .chat-theme-shell[data-theme="dark"] button[class*="bg-gray-900"]:not(:disabled),
        .chat-theme-shell[data-theme="winter"] button[class*="bg-gray-900"]:not(:disabled),
        .chat-theme-shell[data-theme="forest"] button[class*="bg-gray-900"]:not(:disabled) { background-color: #365a9c; color: #fff; }
        .chat-theme-shell[data-theme="dark"] button[class*="bg-gray-900"]:not(:disabled):hover,
        .chat-theme-shell[data-theme="winter"] button[class*="bg-gray-900"]:not(:disabled):hover,
        .chat-theme-shell[data-theme="forest"] button[class*="bg-gray-900"]:not(:disabled):hover { background-color: #456db5; }
        .chat-theme-shell[data-theme="dark"] .chat-user-bubble,
        .chat-theme-shell[data-theme="winter"] .chat-user-bubble,
        .chat-theme-shell[data-theme="forest"] .chat-user-bubble { background: var(--chat-bubble); color: var(--chat-text); }
        .chat-theme-shell [data-chat-ambience] { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
        .chat-theme-shell[data-theme="light"] [data-chat-ambience] { background: radial-gradient(ellipse at 2% 35%, rgba(220,38,38,.08), transparent 38%), radial-gradient(ellipse at 98% 75%, rgba(37,99,235,.09), transparent 40%); }
        .chat-theme-shell[data-theme="dark"] [data-chat-ambience] { background: radial-gradient(ellipse at 0% 20%, rgba(30,64,175,.28), transparent 42%), radial-gradient(ellipse at 100% 78%, rgba(126,34,206,.26), transparent 40%); animation: auroraShift 20s ease-in-out infinite alternate; }
        .chat-theme-shell[data-theme="winter"] [data-chat-ambience] { background: radial-gradient(ellipse at 5% 92%, rgba(244,63,94,.25), transparent 42%), radial-gradient(ellipse at 96% 12%, rgba(249,115,22,.2), transparent 40%); animation: sunsetShift 18s ease-in-out infinite alternate; }
        .chat-theme-shell[data-theme="forest"] [data-chat-ambience] { background: radial-gradient(ellipse at 0% 75%, rgba(5,150,105,.25), transparent 40%), radial-gradient(ellipse at 100% 20%, rgba(132,204,22,.16), transparent 42%); animation: forestShift 24s ease-in-out infinite alternate; }
        .chat-theme-shell [data-chat-ambience]::before,
        .chat-theme-shell [data-chat-ambience]::after { content: ""; position: absolute; width: 28rem; height: 24rem; border-radius: 9999px; filter: blur(72px); opacity: .2; animation: chatDrift 16s ease-in-out infinite alternate; }
        .chat-theme-shell [data-chat-ambience]::before { top: -10rem; left: max(-4rem, calc((100% - 64rem) / 2 - 20rem)); background: #ef4444; }
        .chat-theme-shell [data-chat-ambience]::after { right: max(-4rem, calc((100% - 64rem) / 2 - 20rem)); bottom: -12rem; background: #3b82f6; animation-delay: -7s; }
        .chat-theme-shell[data-theme="dark"] [data-chat-ambience]::before { background: #22d3ee; opacity: .32; }
        .chat-theme-shell[data-theme="dark"] [data-chat-ambience]::after { background: #a855f7; opacity: .3; }
        .chat-theme-shell[data-theme="winter"] [data-chat-ambience]::before { background: #fb7185; opacity: .34; }
        .chat-theme-shell[data-theme="winter"] [data-chat-ambience]::after { background: #fb923c; opacity: .28; }
        .chat-theme-shell[data-theme="forest"] [data-chat-ambience]::before { background: #34d399; opacity: .3; }
        .chat-theme-shell[data-theme="forest"] [data-chat-ambience]::after { background: #a3e635; opacity: .22; }
        .chat-theme-shell[data-theme="dark"] [data-chat-ambience]::before { width: 38rem; height: 29rem; }
        .chat-theme-shell[data-theme="dark"] [data-chat-ambience]::after { width: 34rem; height: 27rem; }
        .chat-theme-shell[data-theme="winter"] [data-chat-ambience]::before,
        .chat-theme-shell[data-theme="winter"] [data-chat-ambience]::after { width: 32rem; height: 26rem; }
        .chat-theme-shell[data-theme="forest"] [data-chat-ambience]::before,
        .chat-theme-shell[data-theme="forest"] [data-chat-ambience]::after { width: 30rem; height: 28rem; }
        .chat-theme-shell[data-theme="dark"] [data-chat-ambience]::before,
        .chat-theme-shell[data-theme="dark"] [data-chat-ambience]::after { mix-blend-mode: screen; }
        .chat-theme-shell[data-theme="dark"] [data-chat-ambience] { background-image: linear-gradient(rgba(115,145,220,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(115,145,220,.035) 1px, transparent 1px), radial-gradient(ellipse at 0% 20%, rgba(30,64,175,.28), transparent 42%), radial-gradient(ellipse at 100% 78%, rgba(126,34,206,.26), transparent 40%); background-size: 44px 44px, 44px 44px, auto, auto; }
        @keyframes auroraShift { from { background-position: 0% 45%; } to { background-position: 100% 55%; } }
        @keyframes sunsetShift { from { background-position: 0% 80%; } to { background-position: 100% 20%; } }
        @keyframes forestShift { from { background-position: 0% 30%; } to { background-position: 100% 70%; } }
        @keyframes chatDrift { from { transform: translate3d(0, -8px, 0) scale(.94); } to { transform: translate3d(0, 14px, 0) scale(1.06); } }
        @media (max-width: 767px) { .chat-theme-shell [data-chat-ambience]::before, .chat-theme-shell [data-chat-ambience]::after { opacity: .14 !important; } }
        @media (prefers-reduced-motion: reduce) { .chat-theme-shell [data-chat-ambience]::before, .chat-theme-shell [data-chat-ambience]::after { animation: none; } }
      `}</style>
      <div ref={chatHistoryRef} className="relative min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div data-chat-ambience="true" aria-hidden="true" />
        {isLoadingHistory && (
          <div className="relative z-10 mx-auto flex max-w-3xl items-center justify-center py-5 text-sm text-gray-500">
            <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-gray-200 border-t-red-700"></div>
            Đang tải lịch sử chat...
          </div>
        )}
        {!isLoadingHistory && messages.length === 0 && (
          <div className="relative z-10 mx-auto flex min-h-[45vh] max-w-3xl flex-col justify-center px-2 py-12">
            <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{selectedMode === "debate" ? "Hãy nêu chủ đề và lập trường của bạn" : selectedMode === "socratic" ? "Bạn muốn cùng tìm hiểu điều gì?" : "Mình có thể giúp gì cho bạn?"}</h1>
            <p className="mt-2 text-sm leading-6 text-gray-500">{selectedMode === "debate" ? "Trợ giảng sẽ bảo vệ lập trường đối lập và tranh luận tối đa 3 lượt." : selectedMode === "socratic" ? "Trợ giảng sẽ gợi mở từng bước, tối đa 5 lượt trao đổi." : `Hỏi về ${chatbotConfig.name || "môn học này"}, hoặc chọn Luyện tập để ôn trắc nghiệm.`}</p>
          </div>
        )}
        <div className="relative z-10 mx-auto max-w-3xl space-y-7">
          {messages.map((message) => (
            <ChatMessageRow key={message.id} message={message} onShowSources={toggleSourcePopup} />
          ))}
        </div>
        {isLoading && (
          <div className="relative z-10 mx-auto mt-5 flex max-w-3xl items-center gap-3 py-2 text-sm text-gray-600">
            <span className="flex gap-1" aria-hidden="true">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-red-600"></span>
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-red-600 [animation-delay:120ms]"></span>
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-red-600 [animation-delay:240ms]"></span>
            </span>
            <span>{loadingMessages[loadingMessageIndex].text}</span>
          </div>
        )}
      </div>

      <div className="shrink-0 bg-white px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 sm:px-6">
        <div className="mx-auto max-w-3xl rounded-3xl border border-gray-200 bg-white p-2 shadow-[0_4px_24px_rgba(0,0,0,0.07)] transition focus-within:border-gray-300 focus-within:shadow-[0_4px_28px_rgba(0,0,0,0.10)]">
          <textarea
            ref={textareaRef}
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            onKeyPress={handleKeyPress}
            disabled={modeLimitReached}
            placeholder="Nhắn tin cho trợ giảng..."
            aria-label="Nhắn tin cho trợ giảng"
            className="max-h-40 min-h-12 w-full resize-none overflow-y-auto border-0 bg-transparent px-3 py-3 text-[15px] leading-6 text-gray-900 outline-none placeholder:text-gray-400 focus:ring-0"
            rows="1"
          />
          <div className="flex items-center justify-between gap-2 px-1 pb-1">
            <div className="flex min-w-0 items-center gap-1">
              <select
                value={selectedMode}
                onChange={(event) => changeChatMode(event.target.value)}
                disabled={isLoading}
                aria-label="Chọn chế độ trả lời"
                className="h-9 max-w-[10rem] rounded-full border-0 bg-gray-100 px-3 text-xs font-medium text-gray-700 outline-none focus:ring-2 focus:ring-gray-300 sm:max-w-none sm:text-sm"
              >
                {CHAT_MODES.map((mode) => <option key={mode.id} value={mode.id}>{mode.label}</option>)}
              </select>
              <button
                onClick={handleOpenQuiz}
                disabled={isLoadingChapters}
                className="inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-sm font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
                title="Bắt đầu luyện tập trắc nghiệm"
              >
                <FaQuestionCircle className="text-red-700" />
                <span className="hidden sm:inline">{isLoadingChapters ? "Đang tải..." : "Luyện tập"}</span>
              </button>
            </div>
            <div className="flex items-center gap-1">
              {canEndModeEarly && <button
                type="button"
                onClick={() => handleSendMessage("Dừng chế độ hiện tại và tổng kết phiên giúp mình.", { modeFinish: true })}
                className="rounded-full px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-100 sm:text-sm"
              >Dừng & tổng kết</button>}
              <button
                onClick={clearChatHistory}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                title="Xóa lịch sử chat"
                aria-label="Xóa lịch sử chat"
              >
                <FaTrash className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={handleSendMessage}
                disabled={!inputMessage.trim() || isLoading || modeLimitReached}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-gray-900 text-white transition hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
                title="Gửi tin nhắn"
                aria-label="Gửi tin nhắn"
              >
                <FaPaperPlane className="h-4 w-4" />
              </button>
            </div>
          </div>
          {modeLimitReached && <p className="px-3 pb-1 text-xs text-gray-500">Phiên {CHAT_MODES.find((mode) => mode.id === selectedMode)?.label} đã kết thúc. Chọn “Chat mới” để bắt đầu lại.</p>}
        </div>
      </div>
      </main>

      <aside className="hidden w-72 shrink-0 flex-col border-l border-gray-200 bg-[#fbfbfa] xl:flex">
        <div className="border-b border-gray-200 px-4 py-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-red-700">Trợ giảng AI</p>
          <h2 className="mt-1 text-base font-semibold text-gray-900">Chọn cách học</h2>
          <p className="mt-1 text-xs leading-5 text-gray-500">Mỗi chế độ phù hợp với một mục tiêu khác nhau.</p>
        </div>
        <div className="space-y-3 overflow-y-auto p-3">{CHAT_MODE_GUIDE.map(({ id, title, description, example, Icon }) => <button
          key={id}
          type="button"
          data-chat-mode-card
          data-active={selectedMode === id ? "true" : "false"}
          onClick={() => changeChatMode(id)}
          className={`w-full rounded-xl border p-3 text-left transition ${selectedMode === id ? "border-red-300 bg-red-50 shadow-sm" : "border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm"}`}
          aria-pressed={selectedMode === id}
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-gray-900"><span className="chat-mode-icon inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-700"><Icon size={17} /></span><span className="min-w-0 flex-1">{title}</span>{selectedMode === id && <Check size={15} className="chat-mode-selected text-red-700" />}</span>
          <span className="chat-mode-description mt-2 block text-xs leading-5 text-gray-600">{description}</span>
          <span className="chat-mode-example mt-2 block rounded-lg bg-gray-50 px-2.5 py-2 text-[11px] leading-4 text-gray-500">Ví dụ<br /><span className="text-gray-700">“{example}”</span></span>
        </button>)}</div>
        <div className="mt-auto border-t border-gray-200 px-4 py-3 text-[11px] leading-5 text-gray-500">Bạn có thể đổi chế độ trước khi gửi câu hỏi.</div>
      </aside>

      {isQuizOpen && (
        <QuizPopup
          isOpen={isQuizOpen}
          onClose={() => setIsQuizOpen(false)}
          apiUrl={apiUrl}
          orderedPracticeScope={orderedPracticeScope}
          answerDisplayMode={answerDisplayMode}
          onRequestExplanation={handleExplanationRequest}
        />
      )}

      {deletingSessionId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onClick={() => setDeletingSessionId(null)}>
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="delete-session-title" onClick={(event) => event.stopPropagation()}>
            <h2 id="delete-session-title" className="text-base font-semibold text-gray-900">Xóa cuộc trò chuyện này?</h2>
            <p className="mt-2 text-sm leading-6 text-gray-600">Lịch sử của phiên chat sẽ bị xóa và không thể khôi phục.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setDeletingSessionId(null)} className="rounded-lg px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100">Hủy</button>
              <button type="button" onClick={deleteSingleSession} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700">Xóa</button>
            </div>
          </div>
        </div>
      )}

      {showChapterSelector && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/55 p-3 sm:p-6">
          <div className="mx-auto my-2 w-full max-w-[1440px] overflow-hidden rounded-xl bg-white shadow-2xl sm:my-4">
            <header className="relative border-b border-gray-200 bg-white px-6 py-5 pr-16 text-gray-900 sm:px-8 sm:py-6 sm:pr-20">
              <button
                type="button"
                onClick={() => setShowChapterSelector(false)}
                aria-label="Đóng thiết lập luyện tập"
                title="Đóng"
                className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 sm:right-6 sm:top-5"
              >
                <X size={21} aria-hidden="true" />
              </button>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#b42318]">Phòng luyện tập</p>
              <h2 className="mt-1 max-w-4xl text-xl font-bold sm:text-2xl">
                Đề trắc nghiệm {chatbotConfig.name || chatbotConfig.quizTopic || "Tổng hợp"}
              </h2>
              <p className="mt-2 text-sm text-gray-600">Chọn chương và phạm vi câu hỏi muốn luyện tập.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {selectedChapter && <span className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700">{selectedChapter.count} câu hỏi trong {selectedChapter.label}</span>}
                {!selectedChapter && availableQuestionCount > 0 && <span className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700">{availableQuestionCount} câu hỏi · toàn môn</span>}
                {chatbotConfig.quizTopic && <span className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700">{chatbotConfig.quizTopic}</span>}
              </div>
            </header>

            <div className="space-y-0 px-5 sm:px-8">
              <section className="flex flex-col gap-3 border-b border-gray-200 py-5 sm:flex-row sm:items-center sm:justify-between">
                <label htmlFor="practice-chapter" className="text-base font-medium text-gray-800">Chọn chương</label>
                <select
                  id="practice-chapter"
                  value={selectedChapters[0] || ""}
                  onChange={(event) => {
                    const chapter = availableChapters.find((item) => item.value === event.target.value);
                    setSelectedChapters(chapter ? [chapter.value] : []);
                    setQuizRangeStart(1);
                    setQuizQuestionCount(Math.min(50, chapter?.count || 10));
                  }}
                  disabled={!availableChapters.length}
                  className="min-h-12 w-full rounded-lg border border-[#c91f16] bg-white px-3 text-base text-gray-900 outline-none focus:ring-2 focus:ring-red-200 sm:max-w-[min(100%,520px)]"
                >
                  {availableChapters.length
                    ? availableChapters.map((chapter) => <option key={chapter.value} value={chapter.value}>{chapter.label} · {chapter.count} câu</option>)
                    : <option value="">Toàn bộ ngân hàng câu hỏi</option>}
                </select>
              </section>

              <section className="border-b border-gray-200 py-5">
                <h3 className="text-sm font-semibold uppercase tracking-[0.06em] text-gray-500">Chọn bộ câu hỏi</h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {questionRangeOptions.map((range) => (
                    <button
                      key={range.start}
                      type="button"
                      aria-pressed={quizSelectionMode === "ordered" && quizRangeStart === range.start}
                      onClick={() => {
                        setQuizRangeStart(range.start);
                        setQuizSelectionMode("ordered");
                      }}
                      className={`min-h-11 rounded-full border px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 ${quizSelectionMode === "ordered" && quizRangeStart === range.start ? "border-[#c91f16] bg-[#c91f16] text-white" : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50"}`}
                    >
                      Câu {range.start}–{range.end}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-pressed={quizSelectionMode === "random"}
                    onClick={() => setQuizSelectionMode("random")}
                    className={`min-h-11 rounded-full border px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 ${quizSelectionMode === "random" ? "border-[#c91f16] bg-[#c91f16] text-white" : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50"}`}
                  >Random câu hỏi</button>
                  {!selectedChapter && availableQuestionCount === 0 && <span className="text-sm text-gray-500">Chọn chương để xem các khoảng câu hỏi.</span>}
                </div>
                {selectedQuestionTotal > 0 && <div className="mt-4 flex items-start gap-3 rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-900">
                  <Info size={19} className="mt-0.5 shrink-0 text-sky-600" aria-hidden="true" />
                  <p>{selectedChapter ? <>{selectedChapter.label} có tổng <strong className="text-sky-700">{selectedChapter.count}</strong> câu hỏi.</> : <>Môn này chưa chia chương, ngân hàng có <strong className="text-sky-700">{availableQuestionCount}</strong> câu hỏi.</>} Chia thành các bộ tối đa <strong className="text-sky-700">{effectiveQuestionBatchSize}</strong> câu; bộ cuối có thể ít hơn.</p>
                </div>}
              </section>

              <section className="border-b border-gray-200 py-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-base font-medium text-gray-800">Chọn số lượng câu hỏi</h3>
                    <p className="mt-1 text-sm text-gray-500">Tối đa {maxQuestionCount} câu trong {selectedChapter ? selectedChapter.label : "toàn môn"}; số câu này quyết định kích thước mỗi bộ</p>
                  </div>
                  <div className={`inline-flex min-h-14 items-center self-start rounded-lg border bg-white p-1 shadow-sm sm:self-auto ${questionCountError && quizQuestionCount !== "" ? "border-red-400" : "border-gray-200"}`}>
                    <button
                      type="button"
                      aria-label="Giảm số câu hỏi"
                      title="Giảm 1 câu"
                      disabled={quizQuestionCount <= 1}
                      onClick={() => setQuizQuestionCount((count) => Math.max(1, count - 1))}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-md text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                    ><Minus size={18} aria-hidden="true" /></button>
                    <div className="flex min-w-24 flex-col items-center px-2" aria-live="polite">
                      <input
                        id="practice-question-count"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max={maxQuestionCount}
                        step="1"
                        value={quizQuestionCount}
                        aria-label={`Số câu hỏi, tối đa ${maxQuestionCount}`}
                        onChange={(event) => {
                          const rawValue = event.target.value;
                          if (rawValue === "") {
                            updateQuestionCount("");
                            return;
                          }
                          const value = Number(rawValue);
                          if (Number.isFinite(value)) {
                            updateQuestionCount(value);
                          }
                        }}
                        onBlur={() => {
                          if (quizQuestionCount === "") setQuizQuestionCount(1);
                        }}
                        aria-invalid={Boolean(questionCountError)}
                        aria-describedby={questionCountError ? "practice-question-count-error" : undefined}
                        className="w-16 border-0 bg-transparent p-0 text-center text-xl font-bold leading-6 text-gray-900 outline-none focus:ring-0"
                      />
                      <span className="text-xs text-gray-500">câu hỏi</span>
                    </div>
                    <button
                      type="button"
                      aria-label="Tăng số câu hỏi"
                      title="Tăng 1 câu"
                      disabled={quizQuestionCount >= maxQuestionCount}
                      onClick={() => setQuizQuestionCount((count) => Math.min(maxQuestionCount, count + 1))}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-md text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                    ><Plus size={18} aria-hidden="true" /></button>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Chọn nhanh số câu hỏi">
                  {questionCountPresets.map((count) => (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={quizQuestionCount === count}
                      onClick={() => updateQuestionCount(count)}
                      className={`min-h-10 min-w-14 rounded-md border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 ${quizQuestionCount === count ? "border-[#c91f16] bg-red-50 text-[#a91b14]" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"}`}
                    >{count}</button>
                  ))}
                </div>
                {questionCountError && <p id="practice-question-count-error" role="alert" className="mt-3 text-sm font-medium text-red-700">{questionCountError}</p>}
              </section>

              <section className="flex flex-col gap-3 border-b border-gray-200 py-5 sm:flex-row sm:items-center sm:justify-between">
                <label htmlFor="answer-display-mode" className="text-base font-medium text-gray-800">Kiểu hiển thị</label>
                <select id="answer-display-mode" value={answerDisplayMode} onChange={(event) => setAnswerDisplayMode(event.target.value)} className="min-h-12 w-full rounded-lg border border-[#c91f16] bg-white px-3 text-base text-gray-900 outline-none focus:ring-2 focus:ring-red-200 sm:w-[310px]">
                  <option value="sequential">Trả lời tuần tự từng câu hỏi</option>
                  <option value="all">Hiển thị tất cả câu hỏi</option>
                </select>
              </section>

              <footer className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center">
                <div className="flex flex-1 items-start gap-3 rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-900">
                  <Info size={19} className="mt-0.5 shrink-0 text-sky-600" aria-hidden="true" />
                  <p>
                    {quizSelectionMode === "random" ? <>Hệ thống sẽ lấy ngẫu nhiên <strong className="text-sky-700">{Number.isFinite(enteredQuestionCount) ? enteredQuestionCount : 0}</strong> câu{selectedChapter ? <> trong <strong className="text-sky-700">{selectedChapter.label}</strong>.</> : " trong toàn môn."}</> : <>Hệ thống sẽ lấy <strong className="text-sky-700">{Math.min(Number.isFinite(enteredQuestionCount) ? enteredQuestionCount : 0, selectedRangeCount)}</strong> câu{selectedChapter ? <> trong <strong className="text-sky-700">{selectedChapter.label}</strong></> : null}{selectedQuestionTotal > 0 ? <> theo bộ <strong className="text-sky-700">Câu {quizRangeStart}–{selectedRangeEnd}</strong>{selectedChapter ? "." : " của toàn môn."}</> : " trong ngân hàng câu hỏi."}</>}
                  </p>
                </div>
                <div className="flex shrink-0 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setQuizRangeStart(1);
                      setQuizQuestionCount(Math.min(50, selectedChapter?.count || availableQuestionCount || 10));
                      setQuizSelectionMode("ordered");
                      setAnswerDisplayMode("sequential");
                    }}
                    className="min-h-12 rounded-lg bg-gray-100 px-5 text-sm font-semibold text-gray-800 hover:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400"
                  >Đặt lại</button>
                  <button
                    type="button"
                    onClick={handleStartQuizWithSelectedChapters}
                    disabled={Boolean((availableChapters.length && !selectedChapter) || questionCountError)}
                    className="min-h-12 rounded-lg bg-[#c91f16] px-6 text-sm font-semibold text-white hover:bg-[#a91b14] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                  >Bắt đầu luyện tập</button>
                </div>
              </footer>
            </div>
          </div>
        </div>
      )}

      {/* Modal xác nhận xóa lịch sử */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 mx-4 max-w-sm w-full shadow-xl">
            <div className="flex items-center justify-center w-12 h-12 mx-auto bg-red-100 rounded-full mb-4">
              <FaTrash className="w-6 h-6 text-red-600" />
            </div>
            <h3 className="text-lg font-medium text-gray-900 text-center mb-2">
              Xóa lịch sử chat
            </h3>
            <p className="text-sm text-gray-500 text-center mb-6">
              Bạn có chắc chắn muốn xóa toàn bộ lịch sử chat không? Hành động này không thể hoàn tác.
            </p>
            <div className="flex space-x-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-md hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 transition-colors"
              >
                Hủy
              </button>
              <button
                onClick={confirmClearHistory}
                className="flex-1 px-4 py-2 text-sm font-medium text-white bg-red-600 border border-transparent rounded-md hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 transition-colors"
              >
                Xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast notification */}
      {showToast && (
        <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-50 transition-all duration-300 ease-in-out">
          <div className={`px-6 py-3 bg-white shadow-xl rounded-full border ${toastType === "success"
            ? "border-green-200 bg-gradient-to-r from-green-50 to-white"
            : "border-red-200 bg-gradient-to-r from-red-50 to-white"
            } flex items-center space-x-3 min-w-fit`}>
            <div className={`flex items-center justify-center w-6 h-6 rounded-full ${toastType === "success" ? "bg-green-500" : "bg-red-500"
              }`}>
              {toastType === "success" ? (
                <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                </svg>
              )}
            </div>

            <span className="text-sm font-medium text-gray-800 whitespace-nowrap">
              {toastMessage}
            </span>

            <button
              onClick={() => setShowToast(false)}
              className="flex items-center justify-center w-5 h-5 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-700 transition-colors duration-200 ml-2"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default memo(UnifiedChatbot); 
