import React, { useState, useEffect, useRef } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  MessageSquare,
  Hand,
  Sparkles,
  Copy,
  Check,
  Globe,
  Settings,
  FileText,
  AlertCircle,
  Users,
  Info,
  X,
  Volume2,
  VolumeX,
  Play,
  Square,
  Radio,
  Activity,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Send,
  Download,
  Share2,
  Smile,
  MonitorUp,
  MonitorOff,
  MoreVertical,
  ShieldCheck,
  Crown,
  Bell,
} from 'lucide-react';
import { MeetingItem, TranscriptEntry, UserProfile } from '../types';
import { useUserMedia } from '../hooks/useUserMedia';
import { useSpeechToText } from '../hooks/useSpeechToText';
import { useHandLandmarker } from '../hooks/useHandLandmarker';
import { speakText, stopSpeaking } from '../services/tts';
import { WebRTCManager } from '../services/webrtc';
import { appendTranscriptToMeeting, saveMeeting } from '../utils/storage';
import { RecognizedISLSign } from '../services/handTracking';
import { MediaDiagnosticsPanel } from '../components/MediaDiagnosticsPanel';
import { useChat } from '../hooks/useChat';
import { useSignaling, ParticipantInfo } from '../hooks/useSignaling';
import { transcriptsAPI, meetingsAPI } from '../services/api';

interface MeetingRoomModalProps {
  meeting: MeetingItem;
  currentUser: UserProfile;
  onLeave: () => void;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
}

export const MeetingRoomModal: React.FC<MeetingRoomModalProps> = ({
  meeting,
  currentUser,
  onLeave,
}) => {
  // Upgraded Media hook with separated camera/mic errors and video diagnostics
  const media = useUserMedia(true, true);

  // Canvas ref for MediaPipe hand landmarks overlay
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // User role in call: Hearing speaker or ISL signer
  const [userRole, setUserRole] = useState<'hearing' | 'isl'>(
    currentUser.role === 'deaf' ? 'isl' : 'hearing'
  );

  // Live call duration timer
  const [callDurationSec, setCallDurationSec] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setCallDurationSec((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // Settings & Accessibility
  const [language, setLanguage] = useState<'en' | 'hi'>(meeting.language || 'en');
  const [captionSize, setCaptionSize] = useState<'normal' | 'large'>('normal');
  const [highContrast, setHighContrast] = useState(false);
  const [autoTTS, setAutoTTS] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [webrtcInfoOpen, setWebrtcInfoOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [referenceGuideOpen, setReferenceGuideOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

  // Unified side drawer: 'participants' | 'chat' | 'transcripts' | null
  const [activeSidePanel, setActiveSidePanel] = useState<'participants' | 'chat' | 'transcripts' | null>(null);

  // Chat Hook & Unread Counter
  const [chatInput, setChatInput] = useState('');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const lastMsgCountRef = useRef(0);
  const chatMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const chat = useChat(meeting.code, currentUser.id || currentUser.email, currentUser.name, currentUser.email);

  // Track unread messages when chat tab is not open
  useEffect(() => {
    if (chat.messages.length > lastMsgCountRef.current) {
      if (activeSidePanel !== 'chat') {
        const newCount = chat.messages.length - lastMsgCountRef.current;
        setUnreadChatCount((prev) => prev + newCount);
      }
      lastMsgCountRef.current = chat.messages.length;
    }
  }, [chat.messages, activeSidePanel]);

  // Reset unread count when chat tab is viewed
  useEffect(() => {
    if (activeSidePanel === 'chat') {
      setUnreadChatCount(0);
      chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeSidePanel]);

  // WebRTC & Remote Stream State (Multi-peer mesh support)
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerConnectionStates, setPeerConnectionStates] = useState<Record<string, string>>({});
  const peerConnectionsRef = useRef<Map<string, WebRTCManager>>(new Map());
  const [webrtcState, setWebrtcState] = useState<string>('Local Media Ready · Signaling Pending');

  // Screen Sharing State
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const screenStreamRef = useRef<MediaStream | null>(null);

  // Raise Hand & Reactions State
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [notificationToast, setNotificationToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setNotificationToast(msg);
    setTimeout(() => {
      setNotificationToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  // Keep a stable ref to sendMessage so callbacks never re-trigger WebRTC setup
  const signalingRef = useRef<{ sendMessage: (msg: any) => void }>({ sendMessage: () => {} });

  // Fallback room identity; will be replaced by verified assigned peer ID from backend welcome event
  const myEmail = currentUser.email;

  // Real WebRTC Signaling via WebSocket
  const signaling = useSignaling({
    roomCode: meeting.code,
    userId: myEmail,
    userName: currentUser.name,
    onConnected: () => {
      console.log('[MeetingRoom Debug] Signaling connected to room:', meeting.code);
      setWebrtcState('Signaling Connected · Waiting for peer');
    },
    onDisconnected: () => {
      console.log('[MeetingRoom Debug] Signaling disconnected.');
      setWebrtcState('Signaling Disconnected');
    },
    onMessage: async (msg: any) => {
      const activeMyId = signaling.myPeerId || myEmail;

      // Filter out our own echoes
      const isFromMe =
        (msg.from && (msg.from === activeMyId || msg.from === myEmail)) ||
        (msg.from_email && msg.from_email === myEmail);
      if (isFromMe) return;

      // Check whether this message is addressed to us or the whole room
      const isForMe = !msg.to || msg.to === activeMyId || msg.to === myEmail;

      if (msg.type === 'welcome') {
        console.log(`[MeetingRoom Debug] Assigned peer identity: ${msg.user_id}`);
      } else if (msg.type === 'join') {
        const peerId = msg.from;
        console.log(`[MeetingRoom Debug] Participant joined: ${msg.from_name || 'Peer'} (${peerId})`);
        setWebrtcState(`Peer joined (${msg.from_name || 'Participant'}) · Negotiating P2P stream…`);
        showToast(`${msg.from_name || 'A participant'} joined the meeting.`);

        // The existing user initiates an SDP offer to the new joiner
        const peer = getOrCreatePeerConnection(peerId);
        peer.createOffer().then((offer) => {
          if (offer) {
            console.log(`[MeetingRoom Debug] Offer sent to ${peerId}`);
            signalingRef.current.sendMessage({
              type: 'offer',
              from: activeMyId,
              to: peerId,
              payload: offer,
            });
          }
        }).catch((e) => console.warn(`[MeetingRoom Debug] Offer creation failed for ${peerId}`, e));
      } else if (msg.type === 'participant-list' && Array.isArray(msg.participants)) {
        console.log(`[MeetingRoom Debug] Received participant list with ${msg.participants.length} members`);
        const others = msg.participants.filter(
          (p: ParticipantInfo) =>
            p &&
            p.id !== activeMyId &&
            p.email !== activeMyId &&
            p.email !== myEmail &&
            p.id !== myEmail
        );
        others.forEach((other: ParticipantInfo) => {
          const peerId = other.id || other.email;
          if (!peerId) return;
          const peer = getOrCreatePeerConnection(peerId);
          // If our ID is lexicographically lower, proactively initiate offer to prevent deadlock
          if (activeMyId < peerId) {
            peer.createOffer().then((offer) => {
              if (offer) {
                console.log(`[MeetingRoom Debug] Proactively offering to existing peer ${peerId}`);
                signalingRef.current.sendMessage({
                  type: 'offer',
                  from: activeMyId,
                  to: peerId,
                  payload: offer,
                });
              }
            }).catch((e) => console.warn(`[MeetingRoom Debug] Proactive offer failed for ${peerId}`, e));
          }
        });
      } else if (msg.type === 'offer' && isForMe) {
        const peerId = msg.from;
        console.log(`[MeetingRoom Debug] Offer received from ${peerId}`);
        setWebrtcState(`Received stream offer from ${msg.from_name || peerId} · Sending answer…`);

        const isPolite = activeMyId > peerId;
        const peer = getOrCreatePeerConnection(peerId);
        peer.handleRemoteOffer(msg.payload, isPolite).then((answer) => {
          if (answer) {
            console.log(`[MeetingRoom Debug] Answer sent to ${peerId}`);
            signalingRef.current.sendMessage({
              type: 'answer',
              from: activeMyId,
              to: peerId,
              payload: answer,
            });
          }
        }).catch((e) => console.warn(`[MeetingRoom Debug] Remote offer handling failed for ${peerId}`, e));
      } else if (msg.type === 'answer' && isForMe) {
        const peerId = msg.from;
        console.log(`[MeetingRoom Debug] Answer received from ${peerId}`);
        setWebrtcState(`WebRTC Connected with ${msg.from_name || peerId}`);
        const peer = peerConnectionsRef.current.get(peerId);
        if (peer) {
          peer.handleRemoteAnswer(msg.payload).catch((e) =>
            console.warn(`[MeetingRoom Debug] Remote answer handling failed for ${peerId}`, e)
          );
        }
      } else if (msg.type === 'ice-candidate' && isForMe) {
        const peerId = msg.from;
        const peer = peerConnectionsRef.current.get(peerId);
        if (peer && msg.payload) {
          peer.addIceCandidate(msg.payload).catch((e) =>
            console.warn(`[MeetingRoom Debug] Add ICE candidate failed for ${peerId}`, e)
          );
        }
      } else if (msg.type === 'leave') {
        const peerId = msg.from;
        console.log(`[MeetingRoom Debug] Participant departed: ${msg.from_name || peerId}`);
        const peer = peerConnectionsRef.current.get(peerId);
        if (peer) {
          peer.close();
          peerConnectionsRef.current.delete(peerId);
        }
        setRemoteStreams((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
        setPeerConnectionStates((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
        setWebrtcState('Remote participant disconnected · Waiting for peer');
        showToast(`${msg.from_name || 'Participant'} left the meeting.`);
      } else if (msg.type === 'room-ended') {
        console.log(`[MeetingRoom] Meeting ended by ${msg.by_name || 'Host'}`);
        showToast(`Meeting was ended by ${msg.by_name || 'the host'}.`);

        // Teardown WebRTC peer connections
        peerConnectionsRef.current.forEach((peer) => {
          peer.close();
        });
        peerConnectionsRef.current.clear();

        if (screenStreamRef.current) {
          screenStreamRef.current.getTracks().forEach((t) => t.stop());
          screenStreamRef.current = null;
        }
        setIsScreenSharing(false);
        media.stopAllTracks();
        speech.stopListening();
        stopSpeaking();
        stopHandTracking();

        saveMeeting({
          ...meeting,
          status: 'completed',
          transcripts: sessionTranscripts,
        });

        setTimeout(() => {
          onLeave();
        }, 1200);
      } else if (msg.type === 'raise-hand') {
        showToast(
          msg.raised
            ? `${msg.from_name || 'Participant'} raised their hand ✋`
            : `${msg.from_name || 'Participant'} lowered their hand.`
        );
      } else if (msg.type === 'reaction') {
        const newReaction: FloatingReaction = {
          id: `reaction-${Date.now()}-${Math.random()}`,
          emoji: msg.emoji,
          senderName: msg.from_name || 'Participant',
        };
        setFloatingReactions((prev) => [...prev, newReaction]);
        setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((r) => r.id !== newReaction.id));
        }, 3000);
      }
    },
  });

  // Helper to get or lazily instantiate WebRTC connection for a specific peer
  const getOrCreatePeerConnection = (peerId: string): WebRTCManager => {
    let peer = peerConnectionsRef.current.get(peerId);
    if (!peer) {
      console.log(`[MeetingRoom Debug] Creating new WebRTCManager instance for peer: ${peerId}`);
      peer = new WebRTCManager({
        peerId,
        onRemoteStream: (stream) => {
          console.log(`[MeetingRoom Debug] onRemoteStream callback fired for ${peerId}, tracks:`, stream.getTracks().length);
          setRemoteStreams((prev) => ({ ...prev, [peerId]: stream }));
        },
        onConnectionStateChange: (state) => {
          console.log(`[MeetingRoom Debug] Peer ${peerId} connectionState changed to: ${state}`);
          setPeerConnectionStates((prev) => ({ ...prev, [peerId]: state }));
          if (state === 'connected') {
            setWebrtcState(`WebRTC Connected with ${peerId}`);
          }
        },
        onIceConnectionStateChange: (iceState) => {
          console.log(`[MeetingRoom Debug] Peer ${peerId} iceConnectionState changed to: ${iceState}`);
        },
        onIceCandidate: (candidate) => {
          const activeMyId = signaling.myPeerId || myEmail;
          signalingRef.current.sendMessage({
            type: 'ice-candidate',
            from: activeMyId,
            to: peerId,
            payload: candidate.toJSON(),
          });
        },
      });

      // Always initialize transceivers with or without local stream
      peer.initialize(media.stream);
      peerConnectionsRef.current.set(peerId, peer);
    }
    return peer;
  };

  // Keep signalingRef updated
  useEffect(() => {
    signalingRef.current = signaling;
  }, [signaling]);

  // Update all peer connections whenever local media stream changes (e.g. mic/cam toggled)
  useEffect(() => {
    peerConnectionsRef.current.forEach((peer) => {
      peer.updateLocalStream(media.stream);
    });
  }, [media.stream]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      peerConnectionsRef.current.forEach((peer) => {
        peer.close();
      });
      peerConnectionsRef.current.clear();
    };
  }, []);

  // Broadcast local media status (mic, camera) over signaling when changed
  useEffect(() => {
    if (signaling.isConnected) {
      signaling.sendMessage({
        type: 'media-state',
        mic_on: media.micOn && media.micStatus === 'ready',
        cam_on: media.cameraOn && media.cameraStatus === 'ready',
      });
    }
  }, [media.micOn, media.micStatus, media.cameraOn, media.cameraStatus, signaling.isConnected]);

  // Screen Sharing toggle handler
  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      // Stop sharing
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((track) => track.stop());
        screenStreamRef.current = null;
      }
      setIsScreenSharing(false);

      // Revert WebRTC track to camera video track
      const camTrack = media.stream ? media.stream.getVideoTracks()[0] || null : null;
      peerConnectionsRef.current.forEach(async (peer) => {
        await peer.replaceVideoTrack(camTrack);
      });
      showToast('Screen sharing stopped.');
    } else {
      // Start sharing
      try {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          showToast('Screen sharing is not supported in this browser.');
          return;
        }

        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });

        screenStreamRef.current = screenStream;
        const screenTrack = screenStream.getVideoTracks()[0];

        // When user stops sharing via browser chrome bar
        screenTrack.onended = () => {
          handleToggleScreenShare();
        };

        // Replace track in WebRTC peer connection
        peerConnectionsRef.current.forEach(async (peer) => {
          await peer.replaceVideoTrack(screenTrack);
        });

        setIsScreenSharing(true);
        showToast('Screen sharing started.');
      } catch (err: any) {
        console.warn('Screen share error or cancelled:', err);
        if (err.name !== 'NotAllowedError') {
          showToast('Unable to share screen: ' + (err.message || 'Permission denied'));
        }
      }
    }
  };

  // Raise / Lower Hand toggle handler
  const handleToggleHandRaise = () => {
    const nextState = !isHandRaised;
    setIsHandRaised(nextState);
    signaling.sendMessage({
      type: 'raise-hand',
      from: currentUser.email,
      from_name: currentUser.name,
      raised: nextState,
    });
    showToast(nextState ? 'You raised your hand ✋' : 'You lowered your hand.');
  };

  // Send Emoji Reaction
  const handleSendReaction = (emoji: string) => {
    setReactionsOpen(false);
    signaling.sendMessage({
      type: 'reaction',
      from: currentUser.email,
      from_name: currentUser.name,
      emoji,
    });

    // Local preview
    const newReaction: FloatingReaction = {
      id: `local-reaction-${Date.now()}`,
      emoji,
      senderName: 'You',
    };
    setFloatingReactions((prev) => [...prev, newReaction]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== newReaction.id));
    }, 3000);
  };

  // Meeting transcripts state
  const [sessionTranscripts, setSessionTranscripts] = useState<TranscriptEntry[]>(
    meeting.transcripts || []
  );
  const [transcriptFilter, setTranscriptFilter] = useState<'all' | 'speech' | 'isl'>('all');

  const displayedTranscripts = sessionTranscripts.filter((entry) => {
    if (transcriptFilter === 'speech') return entry.role === 'hearing';
    if (transcriptFilter === 'isl') return entry.role === 'isl';
    return true;
  });

  // Current active live caption banner
  const [activeCaption, setActiveCaption] = useState<{
    speaker: string;
    text: string;
    translation?: string;
    islGloss?: string;
    type: 'speech' | 'isl' | 'manual';
    source: 'live-speech' | 'real-hand-tracking' | 'sample-phrase';
    isLive?: boolean;
  } | null>(null);

  // Handler when actual speech is recognized by Web Speech API
  const handleActualSpeechFinalized = (recognizedText: string, lang: 'en' | 'hi') => {
    if (!recognizedText.trim()) return;

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const newEntry: TranscriptEntry = {
      id: `speech-${Date.now()}`,
      speaker: `${currentUser.name} (Hearing)`,
      role: 'hearing',
      text: recognizedText.trim(),
      timestamp: timeStr,
      isSimulated: false, // ACTUAL SPEECH RESULT
    };

    setSessionTranscripts((prev) => [...prev, newEntry]);
    appendTranscriptToMeeting(meeting.id, newEntry);
    transcriptsAPI.add(meeting.code, newEntry).catch(() => {});

    setActiveCaption({
      speaker: `${currentUser.name} (Hearing)`,
      text: recognizedText.trim(),
      type: 'speech',
      source: 'live-speech',
      isLive: false,
    });
  };

  // Upgraded Speech to Text hook with direct click activation and browser error display
  const speech = useSpeechToText({
    language: language,
    onTranscriptFinalized: handleActualSpeechFinalized,
  });

  // Display interim speech recognition in live caption
  useEffect(() => {
    if (speech.currentInterim && media.micOn) {
      setActiveCaption({
        speaker: `${currentUser.name} (Hearing)`,
        text: speech.currentInterim,
        type: 'speech',
        source: 'live-speech',
        isLive: true,
      });
    }
  }, [speech.currentInterim, media.micOn, currentUser.name]);

  // Handler when MediaPipe hand tracker recognizes an ISL gesture
  const handleISLSignRecognized = (sign: RecognizedISLSign) => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const displayText = language === 'hi' ? sign.hindiName : sign.name;
    const secondaryText = language === 'hi' ? sign.name : sign.hindiName;

    const newEntry: TranscriptEntry = {
      id: `isl-${Date.now()}`,
      speaker: `${currentUser.name} (ISL Signer)`,
      role: 'isl',
      text: displayText,
      translation: secondaryText,
      islGloss: sign.gloss,
      timestamp: timeStr,
      isSimulated: false, // RECOGNIZED FROM REAL HAND LANDMARK SEQUENCE
    };

    setSessionTranscripts((prev) => [...prev, newEntry]);
    appendTranscriptToMeeting(meeting.id, newEntry);
    transcriptsAPI.add(meeting.code, newEntry).catch(() => {});

    setActiveCaption({
      speaker: `${currentUser.name} (ISL Signer)`,
      text: displayText,
      translation: secondaryText,
      islGloss: sign.gloss,
      type: 'isl',
      source: 'real-hand-tracking',
      isLive: false,
    });

    if (autoTTS) {
      speakText(displayText, language);
    }
  };

  // Hand tracking hook
  const {
    isModelLoading: handModelLoading,
    modelError: handModelError,
    isTrackingActive: handTrackingActive,
    handCount,
    detectedSign,
    statusMessage: handStatusMessage,
    holdProgress,
    candidateSignName,
    toggleTracking: toggleHandTracking,
    stopTracking: stopHandTracking,
  } = useHandLandmarker({
    videoRef: media.videoRef,
    canvasRef,
    enabled: media.cameraOn && userRole === 'isl',
    onSignRecognized: handleISLSignRecognized,
  });

  // Clean local exit handler (Disconnects ONLY current participant)
  const handleLeaveCall = () => {
    console.log('[MeetingRoom] Leaving call cleanly...');
    // 1. Notify signaling server
    signaling.leaveRoom();

    // 2. Teardown local WebRTC peer connections
    peerConnectionsRef.current.forEach((peer) => {
      peer.close();
    });
    peerConnectionsRef.current.clear();

    // 3. Stop screen sharing
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setIsScreenSharing(false);

    // 4. Stop local camera and microphone tracks
    media.stopAllTracks();

    // 5. Stop speech recognition and synthesis
    speech.stopListening();
    stopSpeaking();

    // 6. Stop hand tracking
    stopHandTracking();

    // 7. Save meeting transcripts
    saveMeeting({
      ...meeting,
      transcripts: sessionTranscripts,
    });

    // 8. Return to dashboard / previous view
    onLeave();
  };

  // End Call for everyone handler (Host / End Meeting action)
  const handleEndCallConfirmed = () => {
    console.log('[MeetingRoom] Ending call for all participants...');
    setConfirmEndOpen(false);

    // 1. Broadcast end-meeting to all participants via signaling server
    signaling.endMeeting();

    // 2. Mark meeting as completed on backend and local storage
    meetingsAPI.end(meeting.code).catch(() => {});
    saveMeeting({
      ...meeting,
      status: 'completed',
      transcripts: sessionTranscripts,
    });

    // 3. Teardown local WebRTC peer connections
    peerConnectionsRef.current.forEach((peer) => {
      peer.close();
    });
    peerConnectionsRef.current.clear();

    // 4. Stop media and streams
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setIsScreenSharing(false);
    media.stopAllTracks();
    speech.stopListening();
    stopSpeaking();
    stopHandTracking();

    // 5. Return to dashboard / lobby
    onLeave();
  };

  const handleCopyInvite = () => {
    const inviteUrl = `${window.location.origin}/#m/${meeting.code}`;
    navigator.clipboard.writeText(inviteUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleDownloadTranscriptTxt = () => {
    if (sessionTranscripts.length === 0) return;
    const header = `SIGNOVA LIVE SESSION TRANSCRIPT\nTopic: ${meeting.title}\nRoom Code: ${meeting.code}\nLanguage: ${language}\nTotal Recorded Lines: ${sessionTranscripts.length}\n${'='.repeat(50)}\n\n`;
    const body = sessionTranscripts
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
    a.download = `signova-session-${meeting.code}-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleTriggerSamplePhrase = (phrase: {
    english: string;
    hindi: string;
    gloss: string;
  }) => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const displayText = language === 'hi' ? phrase.hindi : phrase.english;

    const newEntry: TranscriptEntry = {
      id: `sample-${Date.now()}`,
      speaker: 'Manual Reference Phrase',
      role: 'isl',
      text: displayText,
      islGloss: phrase.gloss,
      timestamp: timeStr,
      isSimulated: true, // EXPLICITLY MARKED AS SAMPLE REFERENCE
    };

    setSessionTranscripts((prev) => [...prev, newEntry]);
    appendTranscriptToMeeting(meeting.id, newEntry);
    transcriptsAPI.add(meeting.code, newEntry).catch(() => {});

    setActiveCaption({
      speaker: 'Reference Phrase Guide',
      text: displayText,
      islGloss: phrase.gloss,
      type: 'manual',
      source: 'sample-phrase',
      isLive: false,
    });

    if (autoTTS) {
      speakText(displayText, language);
    }
  };

  const SAMPLE_REFERENCE_PHRASES = [
    { label: 'Namaste', english: 'Namaste! Pleased to meet you.', hindi: 'नमस्ते! आपसे मिलकर खुशी हुई।', gloss: '[ISL: NAMASTE]' },
    { label: 'Thank You', english: 'Thank you very much.', hindi: 'बहुत-बहुत धन्यवाद।', gloss: '[ISL: THANK YOU]' },
    { label: 'Need Help', english: 'I need some assistance with this.', hindi: 'मुझे इसमें मदद चाहिए।', gloss: '[ISL: HELP]' },
    { label: 'Doctor', english: 'We should consult the doctor.', hindi: 'हमें डॉक्टर से मिलना चाहिए।', gloss: '[ISL: DOCTOR]' },
  ];

  const hasAnyMediaError = !!media.cameraError || !!media.micError;

  // Active speaker indication logic
  const isLocalActiveSpeaker =
    userRole === 'hearing' ? media.hasAudioActivity : !!detectedSign || holdProgress > 2;

  const myId = signaling.myPeerId || currentUser.email;

  // Filter out ourselves cleanly (using both assigned peer ID and email)
  const remoteParticipants = signaling.participants.filter(
    (p) =>
      p &&
      p.id !== myId &&
      p.email !== myId &&
      p.email !== currentUser.email &&
      p.id !== currentUser.email
  );

  const totalParticipantCount = remoteParticipants.length + 1;
  const remoteParticipant = remoteParticipants[0] || null;
  const isRemoteHandRaised = remoteParticipants.some((p) => p.hand_raised);

  // AI Status text (truthful inspection of active sub-components)
  const getAIStatusLabel = () => {
    if (userRole === 'isl') {
      if (handModelLoading) return 'AI: Loading MediaPipe Mesh…';
      if (handModelError) return 'AI: ISL Vision Unavailable';
      if (handTrackingActive) return 'AI: ISL 21-pt Mesh Active';
      return 'AI: Hand Tracking Standby';
    } else {
      if (speech.isListening) return 'AI: Live Voice STT Active';
      if (!speech.isSupported) return 'AI: Speech API Unsupported';
      return 'AI: Voice STT Standby';
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col justify-between text-white transition-colors duration-200 overflow-hidden font-sans ${
        highContrast ? 'bg-black' : 'bg-[#0E0919]'
      }`}
    >
      {/* ─── FLOATING EMOJI REACTIONS (Animated overlay) ───────────────── */}
      <div className="absolute inset-x-0 bottom-24 top-16 pointer-events-none z-40 overflow-hidden flex justify-center">
        {floatingReactions.map((r) => (
          <div
            key={r.id}
            className="absolute bottom-4 flex flex-col items-center animate-bounce transition-all duration-700"
            style={{
              left: `${45 + (Math.random() * 15 - 7.5)}%`,
              animationDuration: '2.5s',
            }}
          >
            <span className="text-4xl filter drop-shadow-lg">{r.emoji}</span>
            <span className="text-[10px] font-medium bg-black/60 px-2 py-0.5 rounded-full text-white/90 mt-1">
              {r.senderName}
            </span>
          </div>
        ))}
      </div>

      {/* ─── NOTIFICATION TOAST (Top center) ───────────────────────────── */}
      {notificationToast && (
        <div className="absolute top-18 left-1/2 -translate-x-1/2 z-50 bg-[#1C142E]/95 border border-[#8B5CF6]/50 shadow-2xl px-4 py-2 rounded-2xl flex items-center gap-2 text-xs text-white animate-fade-in pointer-events-auto">
          <Bell className="w-3.5 h-3.5 text-[#C4B5FD]" />
          <span>{notificationToast}</span>
        </div>
      )}

      {/* ─── 1. TOP TOOLBAR ──────────────────────────────────────────────── */}
      <header className="h-14 sm:h-16 px-4 sm:px-6 bg-[#150D24]/90 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-3 shrink-0 z-30">
        
        {/* Left: Meeting Brand & Live Info */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <h1 className="text-xs sm:text-sm font-bold font-display tracking-tight text-white truncate max-w-[140px] sm:max-w-xs md:max-w-sm">
              {meeting.title?.includes('http') || meeting.title?.includes('/m/') || meeting.title?.includes('#m/')
                ? `Room: ${meeting.code}`
                : meeting.title}
            </h1>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 pl-3 border-l border-white/15">
            <button
              onClick={handleCopyInvite}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono text-[#DDD6FE] transition-colors cursor-pointer"
              title="Click to copy meeting invitation"
            >
              <span>{meeting.code}</span>
              {copiedLink ? (
                <Check className="w-3 h-3 text-emerald-400" />
              ) : (
                <Copy className="w-3 h-3 text-white/50" />
              )}
            </button>

            <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/5 text-white/60">
              {formatDuration(callDurationSec)}
            </span>
          </div>

          {/* Simple AI Status Badge */}
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-[11px] font-medium text-purple-200">
            <Sparkles className="w-3 h-3 text-purple-400" />
            <span>{getAIStatusLabel()}</span>
          </div>
        </div>

        {/* Center: Language & Accessibility Switcher */}
        <div className="hidden md:flex items-center gap-2">
          {/* Language Switcher */}
          <div className="flex items-center bg-white/5 rounded-xl p-0.5 border border-white/10 text-xs">
            <Globe className="w-3.5 h-3.5 text-[#DDD6FE] ml-2 mr-1" />
            <button
              onClick={() => setLanguage('en')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-medium ${
                language === 'en'
                  ? 'bg-[#7C3AED] text-white shadow-xs'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              English
            </button>
            <button
              onClick={() => setLanguage('hi')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-medium ${
                language === 'hi'
                  ? 'bg-[#7C3AED] text-white shadow-xs'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              हिंदी
            </button>
          </div>

          {/* Quick Caption Settings */}
          <div className="flex items-center bg-white/5 rounded-xl p-0.5 border border-white/10 text-xs">
            <button
              onClick={() => setCaptionSize(captionSize === 'normal' ? 'large' : 'normal')}
              className="px-2.5 py-1 text-white/70 hover:text-white rounded-lg transition-colors cursor-pointer"
              title="Toggle caption text size"
            >
              Font: <span className="font-semibold text-white">{captionSize === 'normal' ? '1x' : '1.5x'}</span>
            </button>
            <span className="text-white/20">|</span>
            <button
              onClick={() => setHighContrast(!highContrast)}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                highContrast ? 'text-purple-300 font-bold' : 'text-white/70 hover:text-white'
              }`}
              title="Toggle high contrast mode"
            >
              Contrast
            </button>
          </div>
        </div>

        {/* Right: Drawer Toggles & Utilities */}
        <div className="flex items-center gap-1.5 sm:gap-2 text-xs">
          
          {/* 1. Participants Drawer Toggle Button */}
          <button
            onClick={() =>
              setActiveSidePanel(activeSidePanel === 'participants' ? null : 'participants')
            }
            className={`h-9 px-3 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer font-medium ${
              activeSidePanel === 'participants'
                ? 'bg-[#7C3AED] border-[#A855F7] text-white shadow-xs'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/90 hover:text-white'
            }`}
            title="View participants list and statuses"
          >
            <Users className="w-3.5 h-3.5 text-[#DDD6FE]" />
            <span className="hidden sm:inline">People</span>
            <span className="px-1.5 py-0.2 rounded-full bg-white/15 text-[10px] font-mono">
              {totalParticipantCount}
            </span>
          </button>

          {/* 2. Chat Drawer Toggle with Unread Badge */}
          <button
            onClick={() =>
              setActiveSidePanel(activeSidePanel === 'chat' ? null : 'chat')
            }
            className={`h-9 px-3 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer font-medium relative ${
              activeSidePanel === 'chat'
                ? 'bg-[#7C3AED] border-[#A855F7] text-white shadow-xs'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/90 hover:text-white'
            }`}
            title="Open real-time meeting chat"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#DDD6FE]" />
            <span className="hidden sm:inline">Chat</span>
            {unreadChatCount > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-black font-bold text-[10px] animate-pulse">
                {unreadChatCount}
              </span>
            ) : chat.messages.length > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full bg-white/15 text-[10px] font-mono">
                {chat.messages.length}
              </span>
            ) : null}
          </button>

          {/* 3. Transcript Drawer Toggle */}
          <button
            onClick={() =>
              setActiveSidePanel(activeSidePanel === 'transcripts' ? null : 'transcripts')
            }
            className={`h-9 px-3 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer font-medium ${
              activeSidePanel === 'transcripts'
                ? 'bg-[#7C3AED] border-[#A855F7] text-white shadow-xs'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/90 hover:text-white'
            }`}
            title="Open live meeting transcripts"
          >
            <FileText className="w-3.5 h-3.5 text-[#DDD6FE]" />
            <span className="hidden sm:inline">Transcript</span>
            {sessionTranscripts.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-white/15 text-[10px] font-mono">
                {sessionTranscripts.length}
              </span>
            )}
          </button>

          {/* 4. More Options Dropdown Menu (Diagnostics, Pipeline, Auto TTS) */}
          <div className="relative">
            <button
              onClick={() => setMoreMenuOpen(!moreMenuOpen)}
              className={`w-9 h-9 rounded-xl border transition-all flex items-center justify-center cursor-pointer ${
                hasAnyMediaError
                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/80 hover:text-white'
              }`}
              title="More meeting options and diagnostics"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {moreMenuOpen && (
              <div className="absolute right-0 top-11 w-56 bg-[#181126] border border-white/15 shadow-2xl rounded-2xl p-2 z-50 text-xs animate-fade-in space-y-1">
                <button
                  onClick={() => {
                    setDiagnosticsOpen(true);
                    setMoreMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left rounded-xl hover:bg-white/10 flex items-center justify-between text-white transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Activity className="w-3.5 h-3.5 text-[#C4B5FD]" />
                    <span>Media Diagnostics</span>
                  </span>
                  {hasAnyMediaError && <span className="w-2 h-2 rounded-full bg-amber-400" />}
                </button>

                <button
                  onClick={() => {
                    setWebrtcInfoOpen(true);
                    setMoreMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left rounded-xl hover:bg-white/10 flex items-center gap-2 text-white transition-colors cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5 text-[#C4B5FD]" />
                  <span>WebRTC Pipeline</span>
                </button>

                <button
                  onClick={() => {
                    setAutoTTS(!autoTTS);
                    setMoreMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left rounded-xl hover:bg-white/10 flex items-center justify-between text-white transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {autoTTS ? <Volume2 className="w-3.5 h-3.5 text-purple-300" /> : <VolumeX className="w-3.5 h-3.5 text-white/50" />}
                    <span>Auto Voice TTS</span>
                  </span>
                  <span className="text-[10px] text-white/50">{autoTTS ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            )}
          </div>

        </div>
      </header>

      {/* ─── ALERT BANNER (Only on active errors) ───────────────────────── */}
      {hasAnyMediaError && (
        <div className="mx-4 mt-2 p-3 bg-red-950/60 border border-red-500/40 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs text-red-200 z-10 animate-fade-in shrink-0">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <div className="space-y-0.5">
              {media.cameraError && (
                <p>
                  <strong className="text-red-300">Camera ({media.cameraError.name}):</strong>{' '}
                  {media.cameraError.message}
                </p>
              )}
              {media.micError && (
                <p>
                  <strong className="text-red-300">Microphone ({media.micError.name}):</strong>{' '}
                  {media.micError.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={media.retryAll}
              className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry Permission</span>
            </button>
            <button
              onClick={() => setDiagnosticsOpen(true)}
              className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors cursor-pointer"
            >
              Inspect Diagnostics
            </button>
          </div>
        </div>
      )}

      {/* ─── 2. MAIN PARTICIPANT VIDEO STAGE ───────────────────────────── */}
      <main className="flex-1 min-h-0 p-3 sm:p-5 flex items-center justify-center overflow-hidden">
        <div
          className={`grid gap-3 sm:gap-5 w-full h-full max-w-6xl max-h-[72vh] items-stretch overflow-y-auto ${
            remoteParticipants.length >= 2
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              : 'grid-cols-1 md:grid-cols-2'
          }`}
        >
          
          {/* Left Tile: Local Participant (You) */}
          <div
            className={`relative rounded-3xl overflow-hidden bg-[#160E24] border transition-all duration-300 flex flex-col justify-between shadow-xl ${
              isLocalActiveSpeaker
                ? 'border-[#8B5CF6] ring-2 ring-[#8B5CF6]/50 shadow-[0_0_30px_rgba(139,92,246,0.25)]'
                : 'border-white/10 hover:border-white/20'
            }`}
          >
            {/* Top Participant Info Badge */}
            <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between text-xs pointer-events-none">
              <div className="bg-[#120B20]/80 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10 flex items-center gap-2 text-white shadow-sm pointer-events-auto">
                <span
                  className={`w-2 h-2 rounded-full ${
                    media.cameraOn && media.cameraStatus === 'ready'
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                  }`}
                />
                <span className="font-semibold">{currentUser.name} (You)</span>
                {isHandRaised && (
                  <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] px-1.5 py-0.2 rounded-md font-medium flex items-center gap-1">
                    ✋ Raised
                  </span>
                )}
                {isScreenSharing && (
                  <span className="bg-purple-500/20 text-purple-300 border border-purple-500/40 text-[10px] px-1.5 py-0.2 rounded-md font-medium">
                    Screen Sharing
                  </span>
                )}
                <span className="text-white/30">·</span>
                <span className="text-[#DDD6FE] font-medium text-[11px]">
                  {userRole === 'isl' ? 'ISL Signer' : 'Hearing Speaker'}
                </span>
              </div>

              {/* Role Quick Toggle */}
              <div className="bg-[#120B20]/80 backdrop-blur-md p-1 rounded-full border border-white/10 flex items-center gap-1 pointer-events-auto text-[11px]">
                <button
                  onClick={() => setUserRole('hearing')}
                  className={`px-2.5 py-0.5 rounded-full transition-all cursor-pointer font-medium ${
                    userRole === 'hearing'
                      ? 'bg-[#7C3AED] text-white shadow-xs'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  Hearing
                </button>
                <button
                  onClick={() => setUserRole('isl')}
                  className={`px-2.5 py-0.5 rounded-full transition-all cursor-pointer font-medium ${
                    userRole === 'isl'
                      ? 'bg-[#7C3AED] text-white shadow-xs'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  ISL Signer
                </button>
              </div>
            </div>

            {/* Camera Video Feed + Canvas Overlay */}
            <div className="relative w-full h-full min-h-[220px] sm:min-h-[280px] flex items-center justify-center bg-black/60">
              <video
                ref={media.setVideoRefCallback}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover transition-opacity duration-200 ${
                  media.cameraOn && media.cameraStatus === 'ready'
                    ? 'opacity-100'
                    : 'opacity-0 absolute pointer-events-none'
                }`}
              />

              {/* MediaPipe Hand Landmarks Canvas Overlay */}
              {media.cameraOn && userRole === 'isl' && (
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none z-10"
                />
              )}

              {/* Camera OFF Placeholder */}
              {(!media.cameraOn || media.cameraStatus !== 'ready') && (
                <div className="text-center p-6 flex flex-col items-center justify-center">
                  <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#7C3AED]/40 to-[#9333EA]/10 border border-[#A855F7]/40 flex items-center justify-center text-2xl font-bold font-display text-white mb-3 shadow-[0_0_25px_rgba(124,58,237,0.2)]">
                    {currentUser.name.charAt(0).toUpperCase()}
                  </div>
                  <h3 className="text-sm font-semibold text-white/90 mb-1">
                    {currentUser.name}
                  </h3>
                  <p className="text-xs text-white/60 max-w-xs">
                    {media.cameraStatus === 'requesting' && 'Requesting Camera Access…'}
                    {media.cameraStatus === 'denied' && 'Camera Permission Denied'}
                    {media.cameraStatus === 'error' && 'Camera Device Unavailable'}
                    {media.cameraStatus === 'disabled' && 'Camera is turned off'}
                    {media.cameraStatus === 'uninitialized' && 'Camera uninitialized'}
                  </p>
                  {media.cameraStatus === 'denied' || media.cameraStatus === 'error' ? (
                    <button
                      onClick={media.requestCamera}
                      className="mt-3 px-3 py-1.5 bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl text-xs font-semibold text-white transition-colors cursor-pointer"
                    >
                      Request Camera Access
                    </button>
                  ) : (
                    <button
                      onClick={media.toggleCamera}
                      className="mt-3 px-3.5 py-1.5 bg-white/10 hover:bg-white/15 border border-white/15 rounded-xl text-xs font-medium text-white transition-colors cursor-pointer"
                    >
                      Turn On Camera
                    </button>
                  )}
                </div>
              )}

              {/* ISL Hand Tracking Live Banner */}
              {media.cameraOn && userRole === 'isl' && (
                <div className="absolute top-14 left-3 right-3 pointer-events-none flex flex-col gap-2 z-20">
                  <div className="flex items-center justify-between">
                    <div className="bg-[#120B20]/80 backdrop-blur-md px-3 py-1 rounded-full border border-white/10 text-[11px] text-[#DDD6FE] flex items-center gap-1.5 shadow-sm">
                      <Hand className="w-3.5 h-3.5 text-[#C4B5FD]" />
                      <span>{handStatusMessage}</span>
                    </div>

                    {detectedSign ? (
                      <div className="bg-emerald-500 text-white font-bold px-3 py-1 rounded-full shadow-lg text-xs animate-bounce flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{detectedSign.name}</span>
                      </div>
                    ) : holdProgress > 0 && candidateSignName ? (
                      <div className="bg-[#120B20]/85 backdrop-blur-md px-2.5 py-1 rounded-full border border-[#A855F7]/40 flex items-center gap-2 text-[10px] text-white">
                        <span className="text-purple-300 font-semibold">{candidateSignName}</span>
                        <div className="w-12 h-1.5 bg-white/20 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-purple-400 to-emerald-400 transition-all duration-75"
                            style={{ width: `${(holdProgress / 6) * 100}%` }}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Audio / Status Tag */}
            <div className="absolute bottom-3 left-3 right-3 z-20 flex items-center justify-between text-xs pointer-events-none">
              <div className="bg-[#120B20]/80 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/10 flex items-center gap-1.5 text-white/80 shadow-sm pointer-events-auto">
                {media.micOn && media.micStatus === 'ready' ? (
                  <>
                    <Mic className={`w-3.5 h-3.5 ${media.hasAudioActivity ? 'text-emerald-400 animate-pulse' : 'text-purple-300'}`} />
                    <span className="text-[11px]">
                      {media.hasAudioActivity
                        ? `Speaking (${media.audioLevel} dB)`
                        : 'Microphone Active'}
                    </span>
                  </>
                ) : (
                  <>
                    <MicOff className="w-3.5 h-3.5 text-red-400" />
                    <span className="text-[11px] text-red-300">
                      {media.micStatus === 'denied'
                        ? 'Mic Denied'
                        : media.micStatus === 'error'
                        ? 'Mic Error'
                        : 'Muted'}
                    </span>
                  </>
                )}
              </div>

              {/* Hearing STT Status Badge */}
              {userRole === 'hearing' && (
                <div className="bg-[#120B20]/80 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/10 text-[10px] text-purple-200 flex items-center gap-1.5 pointer-events-auto shadow-sm">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      speech.isListening ? 'bg-emerald-400 animate-ping' : 'bg-white/40'
                    }`}
                  />
                  <span>
                    {speech.isListening
                      ? 'Listening (Speak now)'
                      : speech.state === 'starting'
                      ? 'Starting STT…'
                      : 'STT Inactive'}
                  </span>
                  <button
                    onClick={speech.toggleListening}
                    className="ml-1 px-2 py-0.5 bg-white/10 hover:bg-white/20 rounded-md text-[10px] text-white cursor-pointer font-medium transition-colors"
                  >
                    {speech.isListening ? 'Stop' : 'Start'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Tile(s): Remote Participant(s) / Waiting State */}
          {remoteParticipants.length <= 1 ? (
            <div
              className={`relative rounded-3xl overflow-hidden bg-[#160E24] border transition-all duration-300 flex flex-col justify-between shadow-xl ${
                remoteParticipant
                  ? 'border-white/10 hover:border-white/20'
                  : 'border-white/10'
              }`}
            >
              {remoteParticipant ? (
                // Connected Remote Participant Video Tile
                (() => {
                  const pStream = remoteStreams[remoteParticipant.id] || (remoteParticipant.email ? remoteStreams[remoteParticipant.email] : null);
                  const pState = peerConnectionStates[remoteParticipant.id] || (remoteParticipant.email ? peerConnectionStates[remoteParticipant.email] : null);
                  const isPeerConnected = pState === 'connected' || Boolean(pStream && pStream.getTracks().length > 0);

                  return (
                    <div className="w-full h-full relative aspect-video flex items-center justify-center bg-black min-h-[220px] sm:min-h-[280px]">
                      {/* Always-mounted video element with dynamic ref callback */}
                      <video
                        ref={(el) => {
                          if (el && pStream && el.srcObject !== pStream) {
                            el.srcObject = pStream;
                            el.play().catch((e) => console.warn('[WebRTC Debug] Remote video play error:', e));
                            console.log('[WebRTC Debug] Attached remote stream to video element for', remoteParticipant.name);
                          }
                        }}
                        autoPlay
                        playsInline
                        className={`w-full h-full object-cover transition-opacity duration-200 ${
                          pStream && remoteParticipant.cam_on !== false
                            ? 'opacity-100'
                            : 'opacity-0 absolute pointer-events-none'
                        }`}
                      />

                      {/* Remote Camera OFF / Stream Connecting Placeholder */}
                      {(!pStream || remoteParticipant.cam_on === false) && (
                        <div className="text-center p-6 flex flex-col items-center justify-center z-10">
                          <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#7C3AED]/40 to-[#9333EA]/10 border border-[#A855F7]/40 flex items-center justify-center text-2xl font-bold font-display text-white mb-3 shadow-[0_0_25px_rgba(124,58,237,0.2)]">
                            {remoteParticipant.name.charAt(0).toUpperCase()}
                          </div>
                          <h3 className="text-sm font-semibold text-white/90 mb-1 flex items-center gap-1.5 justify-center">
                            <span>{remoteParticipant.name}</span>
                            {remoteParticipant.is_host && (
                              <span className="bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] px-1.5 py-0.2 rounded-md font-medium flex items-center gap-1">
                                <Crown className="w-2.5 h-2.5" />
                                <span>Host</span>
                              </span>
                            )}
                          </h3>
                          <p className="text-xs text-white/60 max-w-xs">
                            {remoteParticipant.cam_on === false
                              ? 'Participant camera is turned off'
                              : isPeerConnected
                              ? 'Audio stream active'
                              : pState === 'connecting'
                              ? 'Negotiating WebRTC stream…'
                              : 'Establishing P2P stream…'}
                          </p>
                        </div>
                      )}

                      {/* Remote Participant Tag */}
                      <div className="absolute top-3 left-3 bg-[#120B20]/80 backdrop-blur-md px-3 py-1.5 rounded-full text-xs text-white flex items-center gap-2 border border-white/10 shadow-sm z-20">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            isPeerConnected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                          }`}
                        ></span>
                        <span className="font-semibold">{remoteParticipant.name}</span>
                        {isRemoteHandRaised && (
                          <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] px-1.5 py-0.2 rounded-md font-medium flex items-center gap-1">
                            ✋ Hand Raised
                          </span>
                        )}
                        <span className="text-white/40">·</span>
                        <span className="text-purple-200 font-medium text-[11px]">
                          {isPeerConnected ? 'Peer Connected' : (pState === 'connecting' ? 'Negotiating…' : 'Connecting P2P…')}
                        </span>
                      </div>

                      <div className="absolute bottom-3 left-3 bg-[#120B20]/80 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] text-white/70 border border-white/10 shadow-sm z-20 flex items-center gap-2">
                        <span>
                          {isPeerConnected ? 'WebRTC P2P Stream Active' : 'Signaling Synchronized'}
                        </span>
                        {remoteParticipant.mic_on === false && (
                          <span className="text-red-400 flex items-center gap-1">
                            <MicOff className="w-3 h-3" /> Muted
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                // Waiting for Participant State
                <div className="w-full h-full min-h-[220px] sm:min-h-[280px] flex flex-col items-center justify-center p-6 text-center">
                  <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#7C3AED]/20 to-[#9333EA]/5 border border-purple-500/20 flex items-center justify-center text-white/50 mb-4 shadow-[0_0_30px_rgba(124,58,237,0.15)]">
                    <Users className="w-8 h-8 text-[#DDD6FE]" />
                  </div>

                  <h3 className="text-base font-display font-bold text-white mb-1.5">
                    Waiting for participant to join
                  </h3>

                  <p className="text-xs text-white/60 max-w-xs mb-5 leading-relaxed">
                    Share this invitation link or room code with your colleague to begin bidirectional calling.
                  </p>

                  {/* Quick Share Pill */}
                  <div className="flex items-center gap-2 bg-white/5 px-4 py-2 rounded-2xl border border-white/10 mb-5">
                    <span className="font-mono text-sm text-[#DDD6FE] font-medium tracking-wide">
                      {meeting.code}
                    </span>
                    <button
                      onClick={handleCopyInvite}
                      className="ml-2 text-xs text-purple-300 hover:text-white transition-colors cursor-pointer font-medium flex items-center gap-1"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Verified Connection Status Pill */}
                  <div className="flex items-center gap-2 text-[11px] text-white/50 bg-black/40 px-3 py-1 rounded-full border border-white/5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        signaling.isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span>
                      {signaling.isConnected
                        ? 'Signaling Gateway Connected · Waiting for peer'
                        : 'Connecting to signaling server…'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            // Multi-remote participant tiles (3+ participants)
            remoteParticipants.map((peer) => {
              const pStream = remoteStreams[peer.id] || (peer.email ? remoteStreams[peer.email] : null);
              const pState = peerConnectionStates[peer.id] || (peer.email ? peerConnectionStates[peer.email] : null);
              const isPeerConnected = pState === 'connected' || Boolean(pStream && pStream.getTracks().length > 0);

              return (
                <div
                  key={peer.id}
                  className="relative rounded-3xl overflow-hidden bg-[#160E24] border border-white/10 hover:border-white/20 transition-all duration-300 flex flex-col justify-between shadow-xl min-h-[220px] sm:min-h-[280px]"
                >
                  <div className="w-full h-full relative aspect-video flex items-center justify-center bg-black">
                    <video
                      ref={(el) => {
                        if (el && pStream && el.srcObject !== pStream) {
                          el.srcObject = pStream;
                          el.play().catch((e) => console.warn('[WebRTC Debug] Remote video play error:', e));
                          console.log('[WebRTC Debug] Attached remote stream to video element for', peer.name);
                        }
                      }}
                      autoPlay
                      playsInline
                      className={`w-full h-full object-cover transition-opacity duration-200 ${
                        pStream && peer.cam_on !== false
                          ? 'opacity-100'
                          : 'opacity-0 absolute pointer-events-none'
                      }`}
                    />

                    {(!pStream || peer.cam_on === false) && (
                      <div className="text-center p-6 flex flex-col items-center justify-center z-10">
                        <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#7C3AED]/40 to-[#9333EA]/10 border border-[#A855F7]/40 flex items-center justify-center text-xl font-bold font-display text-white mb-2 shadow-[0_0_20px_rgba(124,58,237,0.2)]">
                          {peer.name.charAt(0).toUpperCase()}
                        </div>
                        <h3 className="text-sm font-semibold text-white/90 mb-1 flex items-center gap-1.5 justify-center">
                          <span>{peer.name}</span>
                          {peer.is_host && (
                            <span className="bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] px-1.5 py-0.2 rounded-md font-medium flex items-center gap-1">
                              <Crown className="w-2.5 h-2.5" />
                              <span>Host</span>
                            </span>
                          )}
                        </h3>
                        <p className="text-xs text-white/60 max-w-xs">
                          {peer.cam_on === false
                            ? 'Camera turned off'
                            : isPeerConnected
                            ? 'Audio stream active'
                            : 'Connecting P2P…'}
                        </p>
                      </div>
                    )}

                    <div className="absolute top-3 left-3 bg-[#120B20]/80 backdrop-blur-md px-3 py-1.5 rounded-full text-xs text-white flex items-center gap-2 border border-white/10 shadow-sm z-20">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isPeerConnected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                        }`}
                      ></span>
                      <span className="font-semibold">{peer.name}</span>
                      {peer.hand_raised && (
                        <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] px-1.5 py-0.2 rounded-md font-medium flex items-center gap-1">
                          ✋ Hand Raised
                        </span>
                      )}
                      <span className="text-white/40">·</span>
                      <span className="text-purple-200 font-medium text-[11px]">
                        {isPeerConnected ? 'Connected' : 'Connecting…'}
                      </span>
                    </div>

                    <div className="absolute bottom-3 left-3 bg-[#120B20]/80 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] text-white/70 border border-white/10 shadow-sm z-20 flex items-center gap-2">
                      <span>
                        {isPeerConnected ? 'WebRTC P2P Active' : 'Signaling Synchronized'}
                      </span>
                      {peer.mic_on === false && (
                        <span className="text-red-400 flex items-center gap-1">
                          <MicOff className="w-3 h-3" /> Muted
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}

        </div>
      </main>

      {/* ─── 3. SIGN LANGUAGE & LIVE CAPTION BANNER ────────────────────── */}
      <div className="max-w-3xl mx-auto w-full px-4 mb-2 shrink-0 z-30">
        <div
          className={`rounded-2xl p-3.5 sm:p-4 border transition-all text-center shadow-xl ${
            highContrast
              ? 'bg-black border-white text-white'
              : 'bg-[#150D24]/95 backdrop-blur-md border-[#8B5CF6]/30 text-white'
          }`}
        >
          {/* Caption Header Bar */}
          <div className="flex items-center justify-between text-xs text-[#DDD6FE] mb-2 px-1">
            <span className="flex items-center gap-2 font-medium">
              <Sparkles className="w-3.5 h-3.5 text-[#C4B5FD]" />
              <span>
                {activeCaption ? activeCaption.speaker : 'Bidirectional Caption Stream Ready'}
              </span>

              {/* Source Tags */}
              {activeCaption?.source === 'real-hand-tracking' && (
                <span className="text-[10px] bg-purple-500/30 text-purple-200 border border-purple-500/40 px-2 py-0.5 rounded-full font-mono">
                  🖐️ Live ISL Gesture
                </span>
              )}
              {activeCaption?.source === 'live-speech' && (
                <span className="text-[10px] bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 px-2 py-0.5 rounded-full font-mono">
                  🎙️ Live Voice Recognition
                </span>
              )}
              {activeCaption?.source === 'sample-phrase' && (
                <span className="text-[10px] bg-amber-500/30 text-amber-200 border border-amber-500/40 px-2 py-0.5 rounded-full font-mono">
                  📖 Reference Guide Entry
                </span>
              )}
            </span>

            {/* Quick Reference Guide Expander Toggle */}
            <button
              onClick={() => setReferenceGuideOpen(!referenceGuideOpen)}
              className="text-[11px] text-purple-300 hover:text-white flex items-center gap-1 transition-colors cursor-pointer font-medium"
            >
              <span>Sample Guides</span>
              {referenceGuideOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {/* Caption Text Render */}
          {activeCaption ? (
            <div className="py-1">
              <p
                className={`font-semibold tracking-wide text-white leading-relaxed ${
                  captionSize === 'large' ? 'text-lg sm:text-xl' : 'text-sm sm:text-base'
                }`}
              >
                &ldquo;{activeCaption.text}&rdquo;
              </p>
              {activeCaption.translation && (
                <p className="text-xs text-white/70 mt-1">
                  Translation: {activeCaption.translation}
                </p>
              )}
              {activeCaption.islGloss && (
                <p className="text-xs font-mono text-[#DDD6FE] mt-1">
                  ISL Gloss: {activeCaption.islGloss}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-white/50 py-1.5">
              {userRole === 'hearing'
                ? speech.isListening
                  ? 'Listening… Speak now in English or Hindi.'
                  : 'Speech recognition idle. Click "Start STT" in toolbar or bottom dock.'
                : 'ISL Signer Mode: Perform gestures on camera to track hand landmarks and recognize validated signs.'}
            </p>
          )}

          {/* Expandable Tested Signs & Reference Phrases */}
          {referenceGuideOpen && (
            <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs animate-fade-in text-left">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#C4B5FD] font-semibold flex items-center gap-1 mr-1">
                  <Hand className="w-3 h-3" />
                  Tested Signs:
                </span>
                <span className="text-[10px] text-white/80 bg-white/5 border border-white/10 px-2 py-0.5 rounded-md">
                  Namaste (Palms Together)
                </span>
                <span className="text-[10px] text-white/80 bg-white/5 border border-white/10 px-2 py-0.5 rounded-md">
                  Hello (Open Hand)
                </span>
                <span className="text-[10px] text-white/80 bg-white/5 border border-white/10 px-2 py-0.5 rounded-md">
                  Agreed (Thumbs Up)
                </span>
                <span className="text-[10px] text-white/80 bg-white/5 border border-white/10 px-2 py-0.5 rounded-md">
                  Two (V-Sign)
                </span>
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[10px] text-white/40 uppercase font-mono mr-1">
                  Triggers:
                </span>
                {SAMPLE_REFERENCE_PHRASES.map((item, i) => (
                  <button
                    key={i}
                    onClick={() => handleTriggerSamplePhrase(item)}
                    className="px-2 py-0.5 bg-white/5 hover:bg-[#7C3AED] border border-white/10 rounded-md text-[10px] text-white/80 hover:text-white transition-colors cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ─── 4. BOTTOM MEETING CONTROL DOCK ────────────────────────────── */}
      <footer className="h-16 sm:h-20 bg-[#150D24]/90 backdrop-blur-md border-t border-white/10 px-4 flex items-center justify-center shrink-0 z-30">
        <div className="flex items-center gap-2 sm:gap-3">
          
          {/* 1. Mic Toggle */}
          <button
            onClick={media.toggleMic}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border transition-all cursor-pointer flex items-center justify-center shadow-xs ${
              media.micOn && media.micStatus === 'ready'
                ? 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                : 'bg-red-500/90 border-red-500 text-white hover:bg-red-600'
            }`}
            aria-label="Toggle microphone"
            title={media.micOn ? 'Mute Microphone' : 'Unmute Microphone'}
          >
            {media.micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>

          {/* 2. Camera Toggle */}
          <button
            onClick={media.toggleCamera}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border transition-all cursor-pointer flex items-center justify-center shadow-xs ${
              media.cameraOn && media.cameraStatus === 'ready'
                ? 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                : 'bg-red-500/90 border-red-500 text-white hover:bg-red-600'
            }`}
            aria-label="Toggle camera"
            title={media.cameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
          >
            {media.cameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </button>

          {/* 3. Raise Hand Button */}
          <button
            onClick={handleToggleHandRaise}
            className={`h-11 sm:h-12 px-3 sm:px-3.5 rounded-2xl border transition-all cursor-pointer flex items-center gap-1.5 text-xs font-semibold shadow-xs ${
              isHandRaised
                ? 'bg-amber-500 border-amber-400 text-black shadow-[0_0_15px_rgba(245,158,11,0.5)]'
                : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
            }`}
            title={isHandRaised ? 'Lower your hand' : 'Raise your hand'}
          >
            <span className="text-base">✋</span>
            <span className="hidden md:inline">{isHandRaised ? 'Lower Hand' : 'Raise Hand'}</span>
          </button>

          {/* 4. Screen Sharing Button */}
          <button
            onClick={handleToggleScreenShare}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border transition-all cursor-pointer flex items-center justify-center shadow-xs ${
              isScreenSharing
                ? 'bg-purple-600 border-purple-400 text-white shadow-[0_0_15px_rgba(147,51,234,0.4)]'
                : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
            }`}
            title={isScreenSharing ? 'Stop Screen Sharing' : 'Share Screen'}
          >
            {isScreenSharing ? <MonitorOff className="w-5 h-5" /> : <MonitorUp className="w-5 h-5" />}
          </button>

          {/* 5. Emoji Reactions Popover Button */}
          <div className="relative">
            <button
              onClick={() => setReactionsOpen(!reactionsOpen)}
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white transition-all cursor-pointer flex items-center justify-center shadow-xs"
              title="Send an emoji reaction"
            >
              <Smile className="w-5 h-5 text-[#DDD6FE]" />
            </button>

            {reactionsOpen && (
              <div className="absolute bottom-16 left-1/2 -translate-x-1/2 bg-[#1C142E] border border-white/20 shadow-2xl rounded-2xl p-2 flex items-center gap-1.5 animate-fade-in z-50">
                {['👍', '❤️', '👏', '😂', '😮'].map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => handleSendReaction(emoji)}
                    className="w-9 h-9 flex items-center justify-center text-xl hover:scale-125 transition-transform rounded-xl hover:bg-white/10 cursor-pointer"
                    title={`Send ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 6. Mode-Aware AI Action Button */}
          {userRole === 'hearing' && speech.isSupported && (
            <button
              onClick={speech.toggleListening}
              className={`h-11 sm:h-12 px-3.5 sm:px-4 rounded-2xl border transition-all cursor-pointer flex items-center gap-2 text-xs font-semibold shadow-xs ${
                speech.isListening
                  ? 'bg-emerald-600 border-emerald-400 text-white animate-pulse'
                  : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
              }`}
              title="Toggle Live Speech-to-Text Recognition"
            >
              {speech.isListening ? (
                <Square className="w-4 h-4 fill-white" />
              ) : (
                <Play className="w-4 h-4 fill-white" />
              )}
              <span>{speech.isListening ? 'Stop STT' : 'Start STT'}</span>
            </button>
          )}

          {userRole === 'isl' && (
            <button
              onClick={toggleHandTracking}
              className={`h-11 sm:h-12 px-3.5 sm:px-4 rounded-2xl border transition-all cursor-pointer flex items-center gap-2 text-xs font-semibold shadow-xs ${
                handTrackingActive
                  ? 'bg-[#7C3AED] border-[#A855F7] text-white shadow-[0_0_15px_rgba(124,58,237,0.4)]'
                  : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
              }`}
              title="Toggle MediaPipe ISL Hand Tracking"
            >
              <Hand className="w-4 h-4" />
              <span>{handTrackingActive ? 'Tracking On' : 'Track Hands'}</span>
            </button>
          )}

          {/* Divider */}
          <div className="h-7 w-px bg-white/15 mx-1 hidden sm:block" />

          {/* 7. Leave Call (Standard Exit) */}
          <button
            onClick={handleLeaveCall}
            className="h-11 sm:h-12 px-4 sm:px-5 bg-white/10 hover:bg-white/15 text-white/90 text-xs font-semibold rounded-2xl border border-white/15 transition-all cursor-pointer shadow-xs"
            title="Leave the meeting"
          >
            Leave
          </button>

          {/* 8. End Call for All */}
          <button
            onClick={() => setConfirmEndOpen(true)}
            className="h-11 sm:h-12 px-4 sm:px-5 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded-2xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
            title="End meeting for everyone"
          >
            <PhoneOff className="w-4 h-4" />
            <span className="hidden sm:inline">End Call</span>
          </button>
        </div>
      </footer>

      {/* ─── 5. UNIFIED SIDE PANEL (Participants, Chat, Transcripts) ──── */}
      {activeSidePanel && (
        <aside className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-[#160E24] border-l border-white/10 shadow-2xl flex flex-col justify-between animate-fade-in text-white">
          <div className="flex flex-col h-full">
            
            {/* Panel Header & 3-Way Tab Switcher */}
            <div className="p-4 border-b border-white/10 shrink-0">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold font-display uppercase tracking-wider text-[#C4B5FD]">
                  Meeting Room
                </span>
                <button
                  onClick={() => setActiveSidePanel(null)}
                  className="p-1.5 text-white/60 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Close sidebar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 3-Way Tab Switcher: Participants | Chat | Transcripts */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-white/5 rounded-xl border border-white/10 text-xs font-medium">
                <button
                  onClick={() => setActiveSidePanel('participants')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    activeSidePanel === 'participants'
                      ? 'bg-[#7C3AED] text-white shadow-xs font-semibold'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  <Users className="w-3 h-3" />
                  <span>People ({totalParticipantCount})</span>
                </button>

                <button
                  onClick={() => setActiveSidePanel('chat')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 relative ${
                    activeSidePanel === 'chat'
                      ? 'bg-[#7C3AED] text-white shadow-xs font-semibold'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>Chat</span>
                  {unreadChatCount > 0 ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  ) : null}
                </button>

                <button
                  onClick={() => setActiveSidePanel('transcripts')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    activeSidePanel === 'transcripts'
                      ? 'bg-[#7C3AED] text-white shadow-xs font-semibold'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  <FileText className="w-3 h-3" />
                  <span>Captions</span>
                </button>
              </div>
            </div>

            {/* TAB CONTENT 1: PARTICIPANTS LIST */}
            {activeSidePanel === 'participants' && (
              <div className="flex-1 flex flex-col min-h-0 p-4 overflow-y-auto space-y-3">
                <div className="text-[11px] font-semibold text-white/50 uppercase tracking-wider mb-1">
                  In This Meeting ({totalParticipantCount})
                </div>

                {/* Local Participant Entry (You) */}
                <div className="p-3 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#7C3AED] to-[#A855F7] flex items-center justify-center text-sm font-bold text-white shadow-sm">
                      {currentUser.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-sm text-white">
                          {currentUser.name}
                        </span>
                        <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/30 px-1.5 py-0.2 rounded-md font-medium">
                          You
                        </span>
                        {meeting.ownerEmail === currentUser.email && (
                          <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded-md font-medium flex items-center gap-0.5">
                            <Crown className="w-2.5 h-2.5" /> Host
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-white/50">
                        {userRole === 'isl' ? 'ISL Signer' : 'Hearing Speaker'}
                      </span>
                    </div>
                  </div>

                  {/* Status indicators */}
                  <div className="flex items-center gap-2">
                    {isHandRaised && (
                      <span className="text-base" title="Hand is raised">
                        ✋
                      </span>
                    )}
                    {media.micOn && media.micStatus === 'ready' ? (
                      <Mic className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <MicOff className="w-4 h-4 text-red-400" />
                    )}
                    {media.cameraOn && media.cameraStatus === 'ready' ? (
                      <Video className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <VideoOff className="w-4 h-4 text-red-400" />
                    )}
                  </div>
                </div>

                {/* Remote Participants List from Signaling Gateway */}
                {remoteParticipants.map((peer) => {
                  const pStream = remoteStreams[peer.id] || (peer.email ? remoteStreams[peer.email] : null);
                  const pState = peerConnectionStates[peer.id] || (peer.email ? peerConnectionStates[peer.email] : null);
                  const isPeerConnected = pState === 'connected' || Boolean(pStream && pStream.getTracks().length > 0);

                  return (
                    <div
                      key={peer.id}
                      className="p-3 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-sm font-bold text-[#DDD6FE]">
                          {peer.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-sm text-white">
                              {peer.name}
                            </span>
                            {peer.is_host && (
                              <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded-md font-medium flex items-center gap-0.5">
                                <Crown className="w-2.5 h-2.5" /> Host
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-white/50">
                            {isPeerConnected
                              ? 'Connected (WebRTC)'
                              : pState === 'connecting'
                              ? 'Negotiating P2P…'
                              : 'Remote Participant'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {peer.hand_raised && (
                          <span className="text-base" title="Hand is raised">
                            ✋
                          </span>
                        )}
                        {peer.mic_on ? (
                          <Mic className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <MicOff className="w-4 h-4 text-red-400" />
                        )}
                        {peer.cam_on ? (
                          <Video className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <VideoOff className="w-4 h-4 text-red-400" />
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* If alone in the meeting */}
                {remoteParticipants.length === 0 && (
                  <div className="text-center py-8 text-white/40 text-xs space-y-3">
                    <p>No other participants have joined yet.</p>
                    <button
                      onClick={handleCopyInvite}
                      className="px-3.5 py-1.5 bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl text-white font-medium text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Invitation Link</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 2: REAL-TIME CHAT */}
            {activeSidePanel === 'chat' && (
              <div className="flex-1 flex flex-col min-h-0 p-4">
                {/* Chat Messages */}
                <div className="flex-1 overflow-y-auto space-y-3 pr-1 text-xs">
                  {chat.messages.length === 0 ? (
                    <div className="text-center py-16 text-white/40 flex flex-col items-center">
                      <MessageSquare className="w-10 h-10 mb-2 opacity-30 text-[#C4B5FD]" />
                      <p className="font-medium text-white/70">No messages yet</p>
                      <p className="text-[11px] text-white/40 mt-1 max-w-xs">
                        Send a message below to communicate in real-time with participants.
                      </p>
                    </div>
                  ) : (
                    chat.messages.map((m) => {
                      const isMe = m.sender_id === currentUser.email || m.source === 'local';
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                        >
                          <div className="flex items-center gap-1.5 mb-1 text-[10px] text-white/50">
                            <span className="font-semibold text-[#C4B5FD]">{m.sender_name}</span>
                            <span>
                              {new Date(m.sent_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs ${
                              isMe
                                ? 'bg-[#7C3AED] text-white rounded-tr-none shadow-sm'
                                : 'bg-white/10 border border-white/10 text-white rounded-tl-none'
                            }`}
                          >
                            <p className="leading-relaxed break-words">{m.content}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatMessagesEndRef} />
                </div>

                {/* Chat Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (chatInput.trim()) {
                      chat.sendMessage(chatInput);
                      setChatInput('');
                    }
                  }}
                  className="pt-3 border-t border-white/10 flex items-center gap-2 mt-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type a message…"
                    className="flex-1 px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-xs text-white placeholder-white/40 focus:outline-none focus:border-[#7C3AED] transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    className="p-2.5 bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-40 text-white rounded-xl transition-all cursor-pointer shadow-xs"
                    aria-label="Send message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}

            {/* TAB CONTENT 3: TRANSCRIPTS */}
            {activeSidePanel === 'transcripts' && (
              <div className="flex-1 flex flex-col min-h-0 p-4">
                {/* Filter Pills */}
                <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      onClick={() => setTranscriptFilter('all')}
                      className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                        transcriptFilter === 'all'
                          ? 'bg-[#7C3AED] text-white font-semibold'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      All
                    </button>
                    <button
                      onClick={() => setTranscriptFilter('speech')}
                      className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                        transcriptFilter === 'speech'
                          ? 'bg-[#7C3AED] text-white font-semibold'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      Speech
                    </button>
                    <button
                      onClick={() => setTranscriptFilter('isl')}
                      className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                        transcriptFilter === 'isl'
                          ? 'bg-[#7C3AED] text-white font-semibold'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      ISL
                    </button>
                  </div>
                  <span className="text-[11px] text-white/40 font-mono">
                    {displayedTranscripts.length} entries
                  </span>
                </div>

                {/* Transcripts List */}
                <div className="flex-1 overflow-y-auto space-y-3 pr-1 text-xs">
                  {displayedTranscripts.length === 0 ? (
                    <div className="text-center py-16 text-white/40 flex flex-col items-center">
                      <FileText className="w-10 h-10 mb-2 opacity-30 text-[#C4B5FD]" />
                      <p className="font-medium text-white/70">No dialogue recorded yet</p>
                      <p className="text-[11px] text-white/40 mt-1 max-w-xs">
                        Speak into the microphone or perform an ISL sign on camera to generate captions.
                      </p>
                    </div>
                  ) : (
                    displayedTranscripts.map((entry) => (
                      <div
                        key={entry.id}
                        className={`p-3.5 rounded-2xl border text-xs leading-relaxed ${
                          entry.role === 'isl'
                            ? 'bg-purple-950/30 border-purple-500/30'
                            : 'bg-white/5 border-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-bold text-[#DDD6FE]">{entry.speaker}</span>
                          <span className="text-[10px] text-white/40 font-mono">{entry.timestamp}</span>
                        </div>
                        <p className="text-white/95">&ldquo;{entry.text}&rdquo;</p>
                        {entry.islGloss && (
                          <p className="text-[11px] font-mono text-[#C4B5FD] mt-1 bg-black/40 px-2 py-0.5 rounded-md inline-block">
                            ISL Gloss: {entry.islGloss}
                          </p>
                        )}
                        {entry.isSimulated ? (
                          <span className="inline-block mt-1.5 text-[9px] text-amber-300 uppercase font-mono block">
                            [Reference Sample]
                          </span>
                        ) : (
                          <span className="inline-block mt-1.5 text-[9px] text-emerald-400 uppercase font-mono block">
                            [Live Capture]
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Transcripts Export Bar */}
                <div className="pt-3 border-t border-white/10 flex items-center gap-2 mt-2">
                  <button
                    onClick={() => {
                      const textDump = sessionTranscripts
                        .map((t) => `[${t.timestamp}] ${t.speaker}: ${t.text}`)
                        .join('\n');
                      navigator.clipboard.writeText(textDump);
                      showToast('Transcript copied to clipboard!');
                    }}
                    disabled={sessionTranscripts.length === 0}
                    className="flex-1 py-2 text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl text-white transition-colors cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy All</span>
                  </button>

                  <button
                    onClick={handleDownloadTranscriptTxt}
                    disabled={sessionTranscripts.length === 0}
                    className="flex-1 py-2 text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-white transition-colors cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download TXT</span>
                  </button>
                </div>
              </div>
            )}

          </div>
        </aside>
      )}

      {/* ─── 6. WEBRTC PIPELINE MODAL ──────────────────────────────────── */}
      {webrtcInfoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#181126] rounded-3xl max-w-lg w-full p-6 sm:p-8 border border-white/15 shadow-2xl relative text-white">
            <button
              onClick={() => setWebrtcInfoOpen(false)}
              className="absolute top-5 right-5 p-2 text-white/60 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-xs font-semibold text-[#C4B5FD] mb-1">
              <Radio className="w-4 h-4 text-[#7C3AED]" />
              <span>Real-Time WebRTC Architecture</span>
            </div>

            <h3 className="text-xl font-display font-bold text-white mb-2">
              Peer Connection & Signaling
            </h3>

            <p className="text-xs text-white/70 mb-5 leading-relaxed">
              Signova uses an active WebSocket signaling gateway to negotiate standard peer-to-peer WebRTC connections between participants.
            </p>

            <div className="space-y-3 mb-6 text-xs">
              <div className="p-3.5 bg-white/5 rounded-2xl border border-white/10">
                <span className="font-semibold text-[#DDD6FE] block mb-1">Current State:</span>
                <span className="font-mono text-emerald-400 font-medium">{webrtcState}</span>
              </div>

              <div className="p-3.5 bg-white/5 rounded-2xl border border-white/10">
                <span className="font-semibold text-[#DDD6FE] block mb-1">Signaling Server Status:</span>
                <span className="font-mono text-white/80">
                  {signaling.isConnected ? 'WebSocket Connected (Active Gateway)' : 'Signaling Pending / Offline'}
                </span>
              </div>

              <div className="p-3.5 bg-white/5 rounded-2xl border border-white/10">
                <span className="font-semibold text-[#DDD6FE] block mb-1">STUN Servers:</span>
                <span className="font-mono text-white/70">stun:stun.l.google.com:19302</span>
              </div>
            </div>

            <button
              onClick={() => setWebrtcInfoOpen(false)}
              className="w-full py-2.5 text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl text-white transition-colors cursor-pointer"
            >
              Close Information
            </button>
          </div>
        </div>
      )}

      {/* ─── 7. END MEETING CONFIRMATION MODAL ───────────────────────── */}
      {confirmEndOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in">
          <div className="bg-[#181126] rounded-3xl max-w-md w-full p-6 sm:p-7 border border-white/15 shadow-2xl relative text-white">
            <button
              onClick={() => setConfirmEndOpen(false)}
              className="absolute top-5 right-5 p-2 text-white/60 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-center justify-center mb-4">
              <PhoneOff className="w-6 h-6 text-red-400" />
            </div>

            <h3 className="text-lg font-display font-bold text-white mb-2">
              End meeting for everyone?
            </h3>

            <p className="text-xs text-white/70 mb-6 leading-relaxed">
              This will disconnect all participants from <span className="text-[#C4B5FD] font-mono font-medium">{meeting.code}</span>, stop all media streams, and close the meeting room session for everyone.
            </p>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setConfirmEndOpen(false)}
                className="flex-1 py-2.5 px-4 bg-white/10 hover:bg-white/15 text-white/90 text-xs font-semibold rounded-xl border border-white/10 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                onClick={handleEndCallConfirmed}
                className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded-xl shadow-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <PhoneOff className="w-4 h-4" />
                <span>End for All</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── 8. MEDIA DIAGNOSTICS PANEL ────────────────────────────────── */}
      <MediaDiagnosticsPanel
        media={media}
        speech={speech}
        webrtcState={webrtcState}
        signalingConnected={signaling.isConnected}
        isOpen={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
      />
    </div>
  );
};
