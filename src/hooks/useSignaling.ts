import { useEffect, useRef, useState, useCallback } from 'react';
import { getToken } from '../services/api';

export interface ParticipantInfo {
  id: string;
  name: string;
  email?: string;
  is_host?: boolean;
  mic_on?: boolean;
  cam_on?: boolean;
  hand_raised?: boolean;
}

export type SignalMessage =
  | { type: 'welcome'; user_id: string; user_info?: ParticipantInfo }
  | { type: 'join'; from: string; name?: string; from_name?: string; from_email?: string; is_host?: boolean; participants?: ParticipantInfo[] }
  | { type: 'offer'; from: string; to: string; payload: RTCSessionDescriptionInit; from_name?: string }
  | { type: 'answer'; from: string; to: string; payload: RTCSessionDescriptionInit; from_name?: string }
  | { type: 'ice-candidate'; from: string; to: string; payload: RTCIceCandidateInit; from_name?: string }
  | { type: 'leave'; from: string; from_name?: string; participants?: ParticipantInfo[] }
  | { type: 'room-ended'; by_name?: string; by_id?: string }
  | { type: 'participant-list'; participants: ParticipantInfo[] }
  | { type: 'raise-hand'; from: string; from_name: string; raised: boolean; participants?: ParticipantInfo[] }
  | { type: 'reaction'; from: string; from_name: string; emoji: string }
  | { type: 'media-state'; from: string; from_name: string; mic_on?: boolean; cam_on?: boolean; participants?: ParticipantInfo[] };

export interface UseSignalingOptions {
  roomCode: string;
  userId: string;
  userName: string;
  onMessage: (msg: SignalMessage) => void;
  onConnected: () => void;
  onDisconnected: () => void;
}

const getWsBase = (): string => {
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL;
  }
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) {
    return import.meta.env.VITE_API_URL.replace(/^http/, 'ws');
  }
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
    const host = window.location.hostname === 'localhost' ? 'localhost:8000' : window.location.host;
    return `${proto}${host}`;
  }
  return 'ws://localhost:8000';
};

const BASE_WS = getWsBase();
const MAX_RETRIES = 5;
const PING_INTERVAL_MS = 25_000;

export function useSignaling({
  roomCode,
  userId,
  userName,
  onMessage,
  onConnected,
  onDisconnected,
}: UseSignalingOptions): {
  sendMessage: (msg: any) => void;
  leaveRoom: () => void;
  endMeeting: () => void;
  isConnected: boolean;
  participants: ParticipantInfo[];
  myPeerId: string | null;
  error: string | null;
} {
  const wsRef = useRef<WebSocket | null>(null);
  const retryCountRef = useRef(0);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const [isConnected, setIsConnected] = useState(false);
  const [participants, setParticipants] = useState<ParticipantInfo[]>([]);
  const [myPeerId, setMyPeerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const deduplicate = (list: ParticipantInfo[]): ParticipantInfo[] => {
    const seen = new Set<string>();
    return list.filter((p) => {
      const key = p.email || p.id;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  // Stable refs for callbacks to avoid re-connecting on every render
  const onMessageRef = useRef(onMessage);
  const onConnectedRef = useRef(onConnected);
  const onDisconnectedRef = useRef(onDisconnected);
  useEffect(() => { onMessageRef.current = onMessage; }, [onMessage]);
  useEffect(() => { onConnectedRef.current = onConnected; }, [onConnected]);
  useEffect(() => { onDisconnectedRef.current = onDisconnected; }, [onDisconnected]);

  const clearPing = () => {
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  };

  const clearReconnect = () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  };

  const connect = useCallback(() => {
    if (!mountedRef.current) return;

    clearReconnect();

    const token = getToken();
    const params = new URLSearchParams();
    if (token) params.set('token', token);
    if (userName) params.set('user_name', userName);
    if (userId) params.set('user_id', userId);

    const url = `${BASE_WS}/ws/signal/${roomCode}?${params.toString()}`;

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      setError('Could not connect to signaling server.');
      return;
    }

    wsRef.current = ws;

    ws.onopen = () => {
      if (!mountedRef.current) return;
      retryCountRef.current = 0;
      setIsConnected(true);
      setError(null);

      // Send join event
      ws.send(JSON.stringify({ type: 'join', from: userId, name: userName }));
      onConnectedRef.current();

      // Keepalive ping every 25 s
      clearPing();
      pingTimerRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, PING_INTERVAL_MS);
    };

    ws.onmessage = (ev) => {
      if (!mountedRef.current) return;
      try {
        const msg = JSON.parse(ev.data) as SignalMessage & { type: string; participants?: ParticipantInfo[]; user_id?: string };
        if (msg.type === 'welcome' && msg.user_id) {
          setMyPeerId(msg.user_id);
        } else if (msg.type === 'participant-list' && Array.isArray(msg.participants)) {
          setParticipants(deduplicate(msg.participants));
        } else if (msg.type === 'leave' && (msg as any).from) {
          if (Array.isArray(msg.participants)) {
            setParticipants(deduplicate(msg.participants));
          } else {
            const leftId = (msg as any).from;
            setParticipants((prev) => prev.filter((p) => p.id !== leftId && p.email !== leftId));
          }
        } else if (msg.participants && Array.isArray(msg.participants)) {
          setParticipants(deduplicate(msg.participants));
        }
        onMessageRef.current(msg);
      } catch {
        // malformed JSON — ignore
      }
    };

    ws.onerror = () => {
      // Will be followed by onclose
    };

    ws.onclose = () => {
      if (!mountedRef.current) return;
      clearPing();
      setIsConnected(false);
      onDisconnectedRef.current();

      if (retryCountRef.current < MAX_RETRIES) {
        const delay = Math.min(1000 * 2 ** retryCountRef.current, 30_000);
        retryCountRef.current += 1;
        setError(`Signaling disconnected. Retrying in ${Math.round(delay / 1000)}s…`);
        reconnectTimerRef.current = setTimeout(connect, delay);
      } else {
        setError('Signaling server unavailable after multiple retries.');
      }
    };
  }, [roomCode, userId, userName]);

  useEffect(() => {
    mountedRef.current = true;
    connect();

    return () => {
      mountedRef.current = false;
      clearPing();
      clearReconnect();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  const sendMessage = useCallback((msg: any) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const leaveRoom = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'leave', from: userId, from_name: userName }));
      } catch (e) {
        console.warn('Error sending leave event', e);
      }
      ws.close(1000, 'User left meeting');
      wsRef.current = null;
    }
    setIsConnected(false);
  }, [userId, userName]);

  const endMeeting = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'end-meeting', from: userId, from_name: userName }));
      } catch (e) {
        console.warn('Error sending end-meeting event', e);
      }
      setTimeout(() => {
        if (wsRef.current) {
          wsRef.current.close(1000, 'Meeting ended by user');
          wsRef.current = null;
        }
      }, 250);
    }
    setIsConnected(false);
  }, [userId, userName]);

  return { sendMessage, leaveRoom, endMeeting, isConnected, participants, myPeerId, error };
}
