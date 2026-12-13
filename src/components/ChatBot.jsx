import React, { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FaHome, FaSearch, FaCalendarAlt, FaArrowRight, FaBookOpen, FaPlus, FaComments } from "react-icons/fa";
import UnifiedChatbot from "./UnifiedChatbot";
import GroupChat, { CreateGroupModal, GroupAvatar } from "./GroupChat";
import { API_ENDPOINTS } from '../config/api';
import Navbar from '../pages/Navbar';
import Footer from '../pages/Footer';
import {
  getEffectiveAcademicTerm,
  setSelectedAcademicTerm,
  storeAcademicTermState,
} from '../config/academicTerm';

const DEFAULT_CHATBOT_AVATAR = "https://cdn-icons-png.flaticon.com/512/1698/1698535.png";

const getChatbotLabel = (chatbot) => {
  const code = chatbot?.source || chatbot?.quizTopic || "";
  const name = chatbot?.name || "";
  if (code && name && code !== name) return `${code} - ${name}`;
  return name || code || "Chatbot";
};

const ChatUI = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [chatbots, setChatbots] = useState([]);
  const [currentChat, setCurrentChat] = useState(null);
  const [terms, setTerms] = useState([]);
  const [selectedTerm, setSelectedTerm] = useState("");
  const [latestTerm, setLatestTerm] = useState("");
  const [canSelectTerm, setCanSelectTerm] = useState(false);
  const [chatHistories, setChatHistories] = useState({});
  const [isSpeakerActive, setIsSpeakerActive] = useState(false);
  const [isSourcePopupOpen, setIsSourcePopupOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedSources, setSelectedSources] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [groups, setGroups] = useState([]);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);

  const speechSynthesis = window.speechSynthesis;

  // Fetch chatbots from API
  useEffect(() => {
    const fetchChatbots = async () => {
      try {
        const accessToken = localStorage.getItem('access_token');
        const response = await fetch(
          `${API_ENDPOINTS.CHATBOTS}?include_avatar=false&include_prompt=false`,
          {
            method: 'GET',
            headers: {
              'accept': 'application/json',
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${accessToken}`
            }
          }
        );
        const data = await response.json();

        const availableChatbots = data.chatbots || [];
        setChatbots(availableChatbots);

        const termsResponse = await fetch(API_ENDPOINTS.TERMS, {
          headers: {
            'accept': 'application/json',
            'Authorization': `Bearer ${accessToken}`
          }
        });
        if (termsResponse.ok) {
          const termData = await termsResponse.json();
          storeAcademicTermState({ latestTerm: termData.latest_term, selectedTerm: termData.selected_term });
          setTerms(termData.terms || []);
          setLatestTerm(termData.latest_term || "");
          setCanSelectTerm(Boolean(termData.can_select));
          setSelectedTerm(getEffectiveAcademicTerm());
        }

        // Initialize chat histories for all chatbots
        const initialHistories = {};
        availableChatbots.forEach(chatbot => {
          initialHistories[chatbot.id] = [
            {
              id: 1,
              text: `Rất vui được gặp bạn, mình là LISA, trợ lí cho môn học ${getChatbotLabel(chatbot)}. Mình có thể giúp gì cho bạn không?`,
              sender: "bot",
              timestamp: new Date().toLocaleTimeString(),
              sources: []
            }
          ];
        });
        setChatHistories(initialHistories);

      } catch (error) {
        console.error('Error fetching chatbots:', error);
        // Fallback to default chatbots if API fails
        const defaultChatbots = [
          { id: 0, name: "Tổng hợp", source: "tonghop", quizTopic: "tonghop", avatar: DEFAULT_CHATBOT_AVATAR }
        ];
        setChatbots(defaultChatbots);
        setChatHistories({
          0: [
            { id: 1, text: "Rất vui được gặp bạn, mình là LISA, trợ lí AI. Mình có thể giúp gì cho bạn không?", sender: "bot", timestamp: new Date().toLocaleTimeString(), sources: [] }
          ]
        });
      } finally {
        setIsInitialLoading(false);
      }
    };

    fetchChatbots();
  }, []);

  useEffect(() => {
    const selectedCourseId = new URLSearchParams(location.search).get("course");
    if (!selectedCourseId) {
      setCurrentChat(null);
      return;
    }

    const selectedCourse = chatbots.find((chatbot) => String(chatbot.id) === selectedCourseId);
    setCurrentChat(selectedCourse || null);
  }, [chatbots, location.search]);

  // Bot groups: a student's own group chats of several course chatbots, opened with ?group=<id> like courses.
  useEffect(() => {
    fetch(API_ENDPOINTS.BOT_GROUPS, { headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` } })
      .then((r) => (r.ok ? r.json() : { groups: [] }))
      .then((data) => setGroups(data.groups || []))
      .catch(() => setGroups([]));
  }, []);

  const currentGroup = groups.find((group) => group.id === new URLSearchParams(location.search).get("group")) || null;

  const handleGroupCreated = (group) => {
    setGroups((prev) => [group, ...prev]);
    setIsCreatingGroup(false);
    navigate({ search: `?group=${encodeURIComponent(group.id)}` });
  };

  const handleGroupDeleted = (groupId) => {
    setGroups((prev) => prev.filter((group) => group.id !== groupId));
    navigate({ search: "" });
  };

  const toggleSpeaker = () => {
    if (isSpeakerActive) {
      speechSynthesis.cancel();
    }
    setIsSpeakerActive(!isSpeakerActive);
  };

  const speakText = async (text) => {
    const url = 'https://api.fpt.ai/hmi/tts/v5';
    const payload = text;
    const headers = {
      'api-key': 'BZGsVoIYFBjbh24kYrIHHBR9oJDId87Y',
      'speed': '',
      'voice': 'linhsan'
    };

    try {
      // Step 1: Send request to get MP3 URL
      const response = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: payload
      });

      const result = await response.json();
      const mp3Url = result.async;

      // Step 2: Wait for the MP3 URL to be ready and fetch the audio file
      let audioReady = false;
      let audio = null;

      while (!audioReady) {
        try {
          audio = new Audio(mp3Url);
          await audio.play();
          audioReady = true;
        } catch (error) {
          console.log("Waiting for audio to be ready...");
          await new Promise((resolve) => setTimeout(resolve, 1000)); // Wait for 1 second before retrying
        }
      }
    } catch (error) {
      console.error("Error speaking text:", error);
    }
  };

  const toggleSourcePopup = (sources) => {
    setSelectedSources(sources || []);
    setIsSourcePopupOpen(!isSourcePopupOpen);
  };

  const renderIntroduction = () => {
    window.location.href = "/mini/";
  };

  const handleSendMessage = (chatbotId, newMessage) => {
    setChatHistories((prevHistories) => ({
      ...prevHistories,
      [chatbotId]: [...prevHistories[chatbotId], newMessage],
    }));
  };

  // Remove Vietnamese diacritics for search
  const removeVietnameseDiacritics = (str) => {
    if (!str) return '';
    return str
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  };

  // Show loading spinner while fetching
  if (isInitialLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-100 to-pink-100 flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-red-600"></div>
      </div>
    );
  }

  // Show empty state if account has no chatbots assigned
  if (chatbots.length === 0) {
    return (
      <div className="min-h-screen flex flex-col bg-gradient-to-br from-red-100 to-pink-100">
        <Navbar />
        <div className="flex-1 flex items-center justify-center pt-16">
          <div className="bg-white rounded-xl shadow-md p-8 max-w-sm text-center">
            <div className="text-5xl mb-4">📚</div>
            <h2 className="text-xl font-semibold text-gray-800 mb-2">Chưa có môn học nào</h2>
            <p className="text-gray-500 text-sm">Tài khoản của bạn chưa được phân công môn học. Vui lòng liên hệ giáo viên hoặc quản trị viên.</p>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  // Filter chatbots based on search query
  const filteredChatbots = chatbots.filter(chatbot =>
    removeVietnameseDiacritics(getChatbotLabel(chatbot)).includes(removeVietnameseDiacritics(searchQuery))
  );

  const getTermLabel = (term) => term.label || `${term.academic_year || term.year_key || ""} · Kỳ ${term.semester || ""}`;

  const handleTermChange = (event) => {
    const nextTerm = event.target.value;
    if (!canSelectTerm && nextTerm !== latestTerm) return;
    setSelectedAcademicTerm(nextTerm);
    window.location.reload();
  };

  const handleCourseSelect = (chatbot) => {
    navigate({ search: `?course=${encodeURIComponent(String(chatbot.id))}` });
  };

  if (currentGroup) {
    return (
      <div className="flex h-[100dvh] flex-col bg-white">
        <div className="z-10 flex h-[68px] shrink-0 items-center justify-between gap-3 border-b border-gray-100 bg-white/95 px-4 backdrop-blur sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <GroupAvatar members={currentGroup.members} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-red-700">Nhóm chat</p>
              <h2 className="truncate text-sm font-semibold text-gray-900 sm:text-base">{currentGroup.name}</h2>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => navigate({ search: "" })} className="inline-flex h-10 w-10 items-center justify-center rounded-full text-gray-500 transition hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300" title="Quay lại tab nhắn tin" aria-label="Quay lại tab nhắn tin">
              <FaComments className="h-4 w-4" />
            </button>
            <button type="button" onClick={renderIntroduction} className="inline-flex h-10 w-10 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300" title="Về trang chủ" aria-label="Về trang chủ">
              <FaHome className="h-4 w-4" />
            </button>
          </div>
        </div>
        <GroupChat key={currentGroup.id} group={currentGroup} onDeleted={handleGroupDeleted} />
      </div>
    );
  }

  if (!currentChat) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-24 sm:px-6 sm:pt-28 lg:px-8">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Môn học của bạn</h1>
              <p className="mt-1 text-sm text-slate-500">{chatbots.length} học phần trong học kỳ này</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-600">
                <FaCalendarAlt className="shrink-0 text-red-700" />
                <span className="sr-only">Học kỳ</span>
                <select
                  aria-label="Chọn học kỳ"
                  value={selectedTerm || latestTerm}
                  onChange={handleTermChange}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 outline-none transition focus:border-red-600 focus:ring-4 focus:ring-red-100 sm:w-56 sm:flex-none"
                >
                  {terms.map((term) => {
                    const locked = !canSelectTerm && term.term !== latestTerm;
                    return (
                      <option key={term.term} value={term.term} disabled={locked}>
                        {getTermLabel(term)}{locked ? " · Chưa mở" : ""}
                      </option>
                    );
                  })}
                </select>
              </label>
              {chatbots.length > 6 && (
                <div className="relative w-full max-w-xs">
                  <input
                    type="search"
                    aria-label="Tìm môn học"
                    placeholder="Tìm môn học..."
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-sm outline-none focus:border-red-600 focus:ring-4 focus:ring-red-100"
                  />
                  <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                </div>
              )}
            </div>
          </div>

          {filteredChatbots.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center text-slate-500">Không tìm thấy môn học phù hợp.</div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredChatbots.map((chatbot) => (
                <button
                  key={chatbot.id}
                  type="button"
                  onClick={() => handleCourseSelect(chatbot)}
                  className="group flex min-h-48 flex-col rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-red-300 hover:shadow-lg focus:outline-none focus:ring-4 focus:ring-red-100"
                >
                  <span className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-700 transition group-hover:bg-red-700 group-hover:text-white">
                    <FaBookOpen className="text-lg" />
                  </span>
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{chatbot.source || chatbot.quizTopic}</span>
                  <span className="mt-1 text-lg font-bold leading-snug text-slate-900">{chatbot.name || getChatbotLabel(chatbot)}</span>
                  <span className="mt-auto flex items-center gap-2 pt-5 text-sm font-semibold text-red-700">Vào học <FaArrowRight className="transition group-hover:translate-x-1" /></span>
                </button>
              ))}
            </div>
          )}

          {chatbots.length >= 2 && (
            <section className="mt-12 border-t border-slate-200 pt-8" aria-labelledby="group-chat-heading">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 id="group-chat-heading" className="text-lg font-bold text-slate-900">Nhóm chat</h2>
                  <p className="mt-1 text-sm text-slate-500">Hỏi nhiều trợ giảng cùng lúc: các trợ giảng bàn với nhau rồi trả lời.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreatingGroup(true)}
                  className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white transition hover:bg-red-800 focus:outline-none focus:ring-4 focus:ring-red-100"
                >
                  <FaPlus className="h-3 w-3" /> Tạo nhóm
                </button>
              </div>
              {groups.length > 0 && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {groups.map((group) => (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => navigate({ search: `?group=${encodeURIComponent(group.id)}` })}
                      className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-red-300 hover:shadow-lg focus:outline-none focus:ring-4 focus:ring-red-100"
                    >
                      <GroupAvatar members={group.members} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-lg font-bold text-slate-900">{group.name}</span>
                        <span className="block truncate text-sm text-slate-500">
                          {group.members.length} trợ giảng · {group.members.map((m) => m.source).join(", ")}
                        </span>
                      </span>
                      <FaArrowRight className="shrink-0 text-red-700 transition group-hover:translate-x-1" />
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
        {isCreatingGroup && (
          <CreateGroupModal chatbots={chatbots} onClose={() => setIsCreatingGroup(false)} onCreated={handleGroupCreated} />
        )}
      </div>
    );
  }

  return (
    <div className="flex h-[100dvh] bg-white">
      {/* Main Section */}
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Header */}
        <div className="z-10 flex h-[68px] shrink-0 items-center border-b border-gray-100 bg-white/95 px-4 backdrop-blur sm:px-8">
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
            <div className="min-w-0 max-w-[min(100%,28rem)]">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-red-700">Trợ giảng AI PTIT</p>
              <h2 className="truncate text-sm font-semibold text-gray-900 sm:text-base">{currentChat.name || getChatbotLabel(currentChat)}</h2>
              <span className="sr-only">Mã môn {currentChat.source || currentChat.quizTopic}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={() => navigate({ search: "" })} className="inline-flex h-10 w-10 items-center justify-center rounded-full text-gray-500 transition hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300" title="Quay lại tab nhắn tin" aria-label="Quay lại tab nhắn tin">
                <FaComments className="h-4 w-4" />
              </button>
              <button type="button" onClick={renderIntroduction} className="inline-flex h-10 w-10 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300" title="Về trang chủ" aria-label="Về trang chủ">
                <FaHome className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <UnifiedChatbot
          chatbotConfig={currentChat}
          isSpeakerActive={isSpeakerActive}
          toggleSpeaker={toggleSpeaker}
          speakText={speakText}
          toggleSourcePopup={toggleSourcePopup}
          isLoading={isLoading}
          setIsLoading={setIsLoading}
          messages={chatHistories[currentChat.id] || []}
          onSendMessage={(newMessage) => handleSendMessage(currentChat.id, newMessage)}
        />
      </div>

      {/* Source Popup */}
      {isSourcePopupOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white p-6 rounded-lg max-w-md w-full m-4">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">Sources</h3>
              <button
                onClick={() => toggleSourcePopup([])}
                className="text-gray-500 hover:text-gray-700"
              >
                ×
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto">
              {selectedSources.length > 0 ? (
                selectedSources.map((source, index) => (
                  <div key={index} className="mb-2 p-2 bg-gray-100 rounded">
                    <p className="text-sm">{source}</p>
                  </div>
                ))
              ) : (
                <p className="text-gray-500">Không có nguồn tham khảo</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatUI;
