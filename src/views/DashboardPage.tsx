import React, { useState, useEffect } from 'react';
import {
  Video,
  Plus,
  ArrowRight,
  Clock,
  Users,
  Copy,
  Check,
  FileText,
  LogOut,
  Sparkles,
  PhoneCall,
  X,
  ChevronRight,
  Shield,
  Download,
} from 'lucide-react';
import { UserProfile, MeetingItem, ViewMode } from '../types';
import { getStoredMeetings, saveMeeting, findMeetingByCode } from '../utils/storage';
import { meetingsAPI } from '../services/api';

interface DashboardPageProps {
  user: UserProfile;
  onNavigate: (view: ViewMode) => void;
  onLogout: () => void;
  onLaunchMeeting: (meeting: MeetingItem) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  user,
  onNavigate,
  onLogout,
  onLaunchMeeting,
}) => {
  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newMode, setNewMode] = useState<'Dual Captions' | 'ISL Translation'>('Dual Captions');
  const [newLanguage, setNewLanguage] = useState<'en' | 'hi'>('en');
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeTranscriptMeeting, setActiveTranscriptMeeting] = useState<MeetingItem | null>(null);
  const [transcriptCopied, setTranscriptCopied] = useState(false);

  // Load persistent meetings on mount
  useEffect(() => {
    // Try API first, fall back to localStorage
    meetingsAPI.list().then((apiMeetings) => {
      if (apiMeetings.length > 0) {
        setMeetings(apiMeetings);
      } else {
        const loaded = getStoredMeetings();
        setMeetings(loaded);
      }
    }).catch(() => {
      const loaded = getStoredMeetings();
      setMeetings(loaded);
    });
  }, []);

  const refreshMeetings = async () => {
    try {
      const apiMeetings = await meetingsAPI.list();
      if (apiMeetings.length > 0) {
        setMeetings(apiMeetings);
        return;
      }
    } catch {
      // offline fallback
    }
    const loaded = getStoredMeetings();
    setMeetings(loaded);
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim() || 'Inclusive Video Call';
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    try {
      const backendMode = newMode === 'ISL Translation' ? 'isl_translation' : 'dual_captions';
      const created = await meetingsAPI.create({
        title,
        mode: backendMode,
        language: newLanguage,
      });
      saveMeeting(created);
      await refreshMeetings();
      setNewTitle('');
      setCreateModalOpen(false);
      onLaunchMeeting(created);
    } catch {
      // Offline fallback
      const generatedCode = `sign-${Math.floor(1000 + Math.random() * 9000)}`;
      const newMeeting: MeetingItem = {
        id: `m-${Date.now()}`,
        title,
        code: generatedCode,
        date: 'Today',
        time: timeStr,
        duration: 'Live',
        participants: 1,
        mode: newMode,
        ownerEmail: user.email,
        status: 'active',
        isDemo: false,
        language: newLanguage,
        transcripts: [],
      };

      saveMeeting(newMeeting);
      refreshMeetings();
      setNewTitle('');
      setCreateModalOpen(false);
      onLaunchMeeting(newMeeting);
    }
  };

  const handleJoinMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = joinCode.trim();
    if (!trimmed) {
      setJoinError('Please enter a valid meeting code or room link.');
      return;
    }

    // Extract room code from full invitation URLs:
    //   http://localhost:3000/#m/sign-5499  -> sign-5499
    //   https://signova.app/#m/sign-5499   -> sign-5499
    //   https://signova.app/m/sign-5499    -> sign-5499
    //   sign-5499                           -> sign-5499
    let cleanedCode = trimmed;
    // Handle hash-based URLs: /#m/CODE or #m/CODE
    if (cleanedCode.includes('#m/')) {
      cleanedCode = cleanedCode.split('#m/')[1] ?? cleanedCode;
    } else if (cleanedCode.includes('/m/')) {
      // Handle path-based URLs: /m/CODE
      cleanedCode = cleanedCode.split('/m/')[1] ?? cleanedCode;
    }
    // Strip any trailing slashes, query strings, or fragments that slipped through
    cleanedCode = cleanedCode.split('?')[0].split('#')[0].split('/')[0].trim();

    if (cleanedCode.length < 3) {
      setJoinError('Meeting code must be at least 3 characters.');
      return;
    }

    setJoinError('');

    // Try joining via API first
    try {
      await meetingsAPI.join(cleanedCode);
      const remoteMeeting = await meetingsAPI.getByCode(cleanedCode);
      if (remoteMeeting) {
        saveMeeting(remoteMeeting);
        await refreshMeetings();
        onLaunchMeeting(remoteMeeting);
        return;
      }
    } catch {
      // fallback to local lookup
    }

    const matched = findMeetingByCode(cleanedCode);

    if (matched) {
      onLaunchMeeting(matched);
    } else {
      // Create new session entry with the specified code
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const customMeeting: MeetingItem = {
        id: `m-${Date.now()}`,
        title: `Room: ${cleanedCode}`,
        code: cleanedCode,
        date: 'Today',
        time: timeStr,
        duration: 'Live',
        participants: 2,
        mode: 'Dual Captions',
        ownerEmail: user.email,
        status: 'active',
        isDemo: false,
        transcripts: [],
      };
      saveMeeting(customMeeting);
      refreshMeetings();
      onLaunchMeeting(customMeeting);
    }
  };

  const handleCopyLink = (m: MeetingItem) => {
    const inviteUrl = `${window.location.origin}/#m/${m.code}`;
    navigator.clipboard.writeText(inviteUrl);
    setCopiedId(m.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCopyTranscript = (meeting: MeetingItem) => {
    if (!meeting.transcripts || meeting.transcripts.length === 0) return;
    const textDump = meeting.transcripts
      .map((t) => `[${t.timestamp}] ${t.speaker}: ${t.text}${t.islGloss ? ` (Gloss: ${t.islGloss})` : ''}`)
      .join('\n');
    navigator.clipboard.writeText(textDump);
    setTranscriptCopied(true);
    setTimeout(() => setTranscriptCopied(false), 2000);
  };

  const handleDownloadTranscriptTxt = (meeting: MeetingItem) => {
    if (!meeting.transcripts || meeting.transcripts.length === 0) return;
    const header = `SIGNOVA SESSION TRANSCRIPT\nTopic: ${meeting.title}\nRoom Code: ${meeting.code}\nDate: ${meeting.date} at ${meeting.time}\nParticipants: ${meeting.participants}\nTotal Lines: ${meeting.transcripts.length}\n${'='.repeat(50)}\n\n`;
    const body = meeting.transcripts
      .map(
        (t) =>
          `[${t.timestamp}] ${t.speaker}:\n  "${t.text}"${t.islGloss ? `\n  ISL Gloss: ${t.islGloss}` : ''}${t.translation ? `\n  Translation: ${t.translation}` : ''}\n`
      )
      .join('\n');
    const fullText = header + body;
    const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `signova-transcript-${meeting.code}-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#FAF8FD] pt-24 pb-16">
      <div className="max-w-6xl mx-auto px-6">
        
        {/* Welcome Header */}
        <div className="bg-white rounded-3xl p-8 sm:p-10 border border-[#E9D5FF] shadow-[0_10px_35px_rgba(124,58,237,0.04)] mb-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#7C3AED] mb-2">
              <Sparkles className="w-3.5 h-3.5 text-[#7C3AED]" />
              <span>Signova Prototype Workspace</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-display font-bold text-[#1E1B2E]">
              Welcome to Signova, {user.name}
            </h1>
            <p className="text-sm text-[#524B63] mt-2">
              Your hub for accessible video calls with Speech-to-Text and Indian Sign Language translation.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate('landing')}
              className="px-4 py-2.5 text-xs font-medium text-[#524B63] hover:text-[#1E1B2E] bg-[#FAF8FD] hover:bg-[#F3E8FF] border border-[#DDD6FE] rounded-xl transition-colors cursor-pointer"
            >
              Public Home
            </button>
            <button
              onClick={onLogout}
              className="px-4 py-2.5 text-xs font-medium text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100/80 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Action Cards: Create Meeting & Join Meeting */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-12">
          
          {/* Card 1: Create Meeting */}
          <div className="bg-white rounded-3xl p-8 border border-[#E9D5FF] hover:border-[#C4B5FD] transition-all duration-200 shadow-sm flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] flex items-center justify-center text-[#7C3AED] mb-5 shadow-xs">
                <Video className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-display font-bold text-[#1E1B2E] mb-2">
                Create Meeting
              </h2>
              <p className="text-sm text-[#524B63] leading-relaxed mb-6">
                Start an instant accessible video call with live camera, Speech-to-Text captions, and ISL recognition triggers.
              </p>
            </div>

            <button
              onClick={() => setCreateModalOpen(true)}
              className="w-full py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-[#6D28D9] to-[#7C3AED] hover:from-[#5B21B6] hover:to-[#6D28D9] rounded-2xl shadow-sm transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Meeting</span>
            </button>
          </div>

          {/* Card 2: Join Meeting */}
          <div className="bg-white rounded-3xl p-8 border border-[#E9D5FF] hover:border-[#C4B5FD] transition-all duration-200 shadow-sm flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] flex items-center justify-center text-[#7C3AED] mb-5 shadow-xs">
                <PhoneCall className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-display font-bold text-[#1E1B2E] mb-2">
                Join Meeting
              </h2>
              <p className="text-sm text-[#524B63] leading-relaxed mb-4">
                Enter an invitation room code to join an ongoing session.
              </p>

              <form onSubmit={handleJoinMeeting} className="space-y-3">
                <div>
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value);
                      if (joinError) setJoinError('');
                    }}
                    placeholder="e.g. sign-7821 or room link"
                    className="w-full px-4 py-3 text-sm bg-[#FAF8FD] border border-[#DDD6FE] focus:border-[#7C3AED] focus:bg-white rounded-2xl outline-none text-[#1E1B2E] placeholder-[#9C92AF]"
                  />
                  {joinError && <p className="text-xs text-red-600 mt-1">{joinError}</p>}
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 text-sm font-semibold text-[#5B21B6] bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] rounded-2xl transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Join Meeting</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>

        </div>

        {/* Section: Recent Meetings */}
        <div className="bg-white rounded-3xl p-8 sm:p-10 border border-[#E9D5FF] shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6 pb-4 border-b border-[#F3E8FF]">
            <div>
              <h2 className="text-xl font-display font-bold text-[#1E1B2E]">
                Recent Meetings & History
              </h2>
              <p className="text-xs text-[#6B637C] mt-0.5">
                Saved persistently in localStorage. Rejoin rooms or view recorded transcripts.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#7C3AED] font-semibold bg-[#F5F3FF] px-3 py-1 rounded-full border border-[#DDD6FE]">
                {meetings.length} Total Sessions
              </span>
            </div>
          </div>

          <div className="divide-y divide-[#F3E8FF]">
            {meetings.map((m) => (
              <div
                key={m.id}
                className="py-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAF8FD]/50 px-3 rounded-2xl transition-colors"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-base font-bold text-[#1E1B2E]">
                      {m.title}
                    </h3>
                    {m.isDemo ? (
                      <span className="text-[10px] font-semibold bg-[#EDE9FE] text-[#6D28D9] px-2 py-0.5 rounded-full">
                        Demo
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200">
                        Your Meeting
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B637C]">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#7C3AED]" />
                      {m.date} at {m.time}
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-[#7C3AED]" />
                      {m.participants} participants
                    </span>
                    <span>·</span>
                    <span className="font-mono text-[11px] text-[#5B21B6] bg-[#F5F3FF] px-2 py-0.5 rounded-md">
                      {m.mode}
                    </span>
                    <span>·</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      Code: {m.code}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleCopyLink(m)}
                    className="p-2 text-xs text-[#6B637C] hover:text-[#1E1B2E] bg-[#FAF8FD] hover:bg-[#F3E8FF] border border-[#DDD6FE] rounded-xl transition-colors cursor-pointer flex items-center gap-1"
                    title="Copy Meeting Invite Link"
                  >
                    {copiedId === m.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden md:inline">{copiedId === m.id ? 'Copied' : 'Invite'}</span>
                  </button>

                  <button
                    onClick={() => setActiveTranscriptMeeting(m)}
                    className="px-3 py-2 text-xs font-medium text-[#524B63] hover:text-[#1E1B2E] bg-[#FAF8FD] hover:bg-[#F3E8FF] border border-[#DDD6FE] rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#7C3AED]" />
                    <span>Transcript ({m.transcripts ? m.transcripts.length : 0})</span>
                  </button>

                  <button
                    onClick={() => onLaunchMeeting(m)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <span>Rejoin</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* Modal: Create Meeting */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 border border-[#E9D5FF] shadow-2xl relative">
            <button
              onClick={() => setCreateModalOpen(false)}
              className="absolute top-5 right-5 p-2 text-[#6B637C] hover:text-[#1E1B2E] rounded-full hover:bg-[#F3E8FF] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-xl font-display font-bold text-[#1E1B2E] mb-2">
              Create New Meeting
            </h3>
            <p className="text-xs text-[#524B63] mb-6">
              Configure session name and speech recognition settings.
            </p>

            <form onSubmit={handleCreateMeeting} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#3E384D] mb-1.5">
                  Meeting Topic / Title
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Health Consultation / Sprint Catchup"
                  required
                  className="w-full px-4 py-2.5 text-xs bg-[#FAF8FD] border border-[#DDD6FE] focus:border-[#7C3AED] focus:bg-white rounded-xl outline-none text-[#1E1B2E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3E384D] mb-1.5">
                  Caption Language
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewLanguage('en')}
                    className={`py-2 px-3 text-xs rounded-xl border text-center transition-all cursor-pointer ${
                      newLanguage === 'en'
                        ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#5B21B6] font-bold'
                        : 'bg-[#FAF8FD] border-[#DDD6FE] text-[#524B63]'
                    }`}
                  >
                    English (Indian)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewLanguage('hi')}
                    className={`py-2 px-3 text-xs rounded-xl border text-center transition-all cursor-pointer ${
                      newLanguage === 'hi'
                        ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#5B21B6] font-bold'
                        : 'bg-[#FAF8FD] border-[#DDD6FE] text-[#524B63]'
                    }`}
                  >
                    हिंदी (Hindi)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3E384D] mb-1.5">
                  Translation Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewMode('Dual Captions')}
                    className={`py-2 px-3 text-xs rounded-xl border text-center transition-all cursor-pointer ${
                      newMode === 'Dual Captions'
                        ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#5B21B6] font-bold'
                        : 'bg-[#FAF8FD] border-[#DDD6FE] text-[#524B63]'
                    }`}
                  >
                    Dual Captions
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewMode('ISL Translation')}
                    className={`py-2 px-3 text-xs rounded-xl border text-center transition-all cursor-pointer ${
                      newMode === 'ISL Translation'
                        ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#5B21B6] font-bold'
                        : 'bg-[#FAF8FD] border-[#DDD6FE] text-[#524B63]'
                    }`}
                  >
                    ISL Translation
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FAF8FD] border border-[#E9D5FF] text-xs text-[#524B63] space-y-1">
                <span className="font-semibold text-[#5B21B6] block">Session Capabilities:</span>
                <p>• Local camera & microphone preview</p>
                <p>• Real browser-supported Speech-to-Text</p>
                <p>• ISL demonstration triggers & transcript persistence</p>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 text-xs font-semibold text-white bg-gradient-to-r from-[#6D28D9] to-[#7C3AED] hover:from-[#5B21B6] hover:to-[#6D28D9] rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <span>Start Instant Meeting</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: View Transcript Archive */}
      {activeTranscriptMeeting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 border border-[#E9D5FF] shadow-2xl relative">
            <button
              onClick={() => setActiveTranscriptMeeting(null)}
              className="absolute top-5 right-5 p-2 text-[#6B637C] hover:text-[#1E1B2E] rounded-full hover:bg-[#F3E8FF] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-xs font-semibold text-[#7C3AED] mb-1">
              <FileText className="w-4 h-4" />
              <span>Session Transcript Archive</span>
            </div>

            <h3 className="text-xl font-display font-bold text-[#1E1B2E] mb-1">
              {activeTranscriptMeeting.title}
            </h3>
            <p className="text-xs text-[#6B637C] mb-6">
              Recorded {activeTranscriptMeeting.date} · Room: {activeTranscriptMeeting.code}
            </p>

            <div className="space-y-3 max-h-72 overflow-y-auto pr-2 mb-6 text-xs">
              {(!activeTranscriptMeeting.transcripts ||
                activeTranscriptMeeting.transcripts.length === 0) ? (
                <div className="text-center py-8 text-[#9C92AF]">
                  No transcripts have been recorded for this session yet.
                </div>
              ) : (
                activeTranscriptMeeting.transcripts.map((entry) => (
                  <div
                    key={entry.id}
                    className={`p-3 rounded-xl border ${
                      entry.role === 'isl'
                        ? 'bg-[#FAF5FF] border-[#DDD6FE]'
                        : 'bg-[#FAF8FD] border-[#F3E8FF]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-[#5B21B6]">{entry.speaker}</span>
                      <span className="text-[11px] text-[#6B637C]">{entry.timestamp}</span>
                    </div>
                    <p className="text-[#3E384D] leading-relaxed">&ldquo;{entry.text}&rdquo;</p>
                    {entry.islGloss && (
                      <p className="text-[11px] font-mono text-[#7C3AED] mt-1">
                        ISL Gloss: {entry.islGloss}
                      </p>
                    )}
                    {entry.isSimulated && (
                      <span className="inline-block mt-1 text-[9px] uppercase font-mono text-purple-400">
                        [ISL Demo Trigger]
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3">
              <button
                onClick={() => handleCopyTranscript(activeTranscriptMeeting)}
                disabled={!activeTranscriptMeeting.transcripts || activeTranscriptMeeting.transcripts.length === 0}
                className="w-full sm:flex-1 py-2.5 text-xs font-semibold text-[#5B21B6] bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {transcriptCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{transcriptCopied ? 'Copied Transcript' : 'Copy All'}</span>
              </button>

              <button
                onClick={() => handleDownloadTranscriptTxt(activeTranscriptMeeting)}
                disabled={!activeTranscriptMeeting.transcripts || activeTranscriptMeeting.transcripts.length === 0}
                className="w-full sm:flex-1 py-2.5 text-xs font-semibold text-[#524B63] bg-[#FAF8FD] hover:bg-[#F3E8FF] border border-[#DDD6FE] rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-[#7C3AED]" />
                <span>Download TXT</span>
              </button>

              <button
                onClick={() => setActiveTranscriptMeeting(null)}
                className="w-full sm:w-auto px-5 py-2.5 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
