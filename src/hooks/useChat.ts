import { useEffect, useRef, useState, useCallback } from 'react';
import { getToken, chatAPI } from '../services/api';

export interface ChatMessage {
  id: string;
  content: string;
  sender_name: string;
  sender_id: string;
  sent_at: string;
  source: 'local' | 'remote';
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

export function useChat(
  roomCode: string,
  userId: string,
  userName: string,
  userEmail?: string
): {
  messages: ChatMessage[];
  sendMessage: (content: string) => void;
  isConnected: boolean;
  error: string | null;
} {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);

  const isSelf = useCallback(
    (senderId: string, senderEmail?: string) => {
      if (senderId === userId) return true;
      if (userEmail && (senderEmail === userEmail || senderId === userEmail)) return true;
      return false;
    },
    [userId, userEmail]
  );

  // Load history from API on mount
  useEffect(() => {
    if (!roomCode) return;
    chatAPI
      .getMessages(roomCode)
      .then((history) => {
        if (!mountedRef.current) return;
        setMessages(
          history.map((m) => ({
            ...m,
            source: isSelf(m.sender_id) ? 'local' : 'remote',
          }))
        );
      })
      .catch(() => {
        // Backend not available — start with empty messages
      });
  }, [roomCode, userId, isSelf]);

  // WebSocket connection
  useEffect(() => {
    mountedRef.current = true;
    if (!roomCode) return;

    const token = getToken();
    const url = `${BASE_WS}/ws/chat/${roomCode}?token=${token ?? ''}`;

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      setError('Chat requires backend connection.');
      return;
    }

    wsRef.current = ws;

    const clearPing = () => {
      if (pingTimerRef.current) {
        clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
    };

    ws.onopen = () => {
      if (!mountedRef.current) return;
      setIsConnected(true);
      setError(null);

      // Keepalive ping every 25s for proxy/Render idle timeout
      clearPing();
      pingTimerRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25_000);
    };

    ws.onmessage = (ev) => {
      if (!mountedRef.current) return;
      try {
        const data = JSON.parse(ev.data) as {
          type: string;
          id: string;
          content: string;
          sender_name: string;
          sender_id: string;
          sender_email?: string;
          sent_at: string;
        };
        if (data.type === 'message') {
          const incoming: ChatMessage = {
            id: data.id || `remote-${Date.now()}`,
            content: data.content,
            sender_name: data.sender_name,
            sender_id: data.sender_id,
            sent_at: data.sent_at || new Date().toISOString(),
            source: isSelf(data.sender_id, data.sender_email) ? 'local' : 'remote',
          };
          setMessages((prev) => {
            // Avoid duplicates when our own message echoes back
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
        }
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
      setError('Chat disconnected. Messages shown are from before disconnection.');
    };

    return () => {
      mountedRef.current = false;
      clearPing();
      ws.close();
      wsRef.current = null;
    };
  }, [roomCode, userId]);

  const sendMessage = useCallback(
    (content: string) => {
      if (!content.trim()) return;

      // Optimistic local insertion
      const optimisticMsg: ChatMessage = {
        id: `local-${Date.now()}`,
        content: content.trim(),
        sender_name: userName,
        sender_id: userId,
        sent_at: new Date().toISOString(),
        source: 'local',
      };
      setMessages((prev) => [...prev, optimisticMsg]);

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'message',
            content: content.trim(),
            sender_name: userName,
            sender_id: userId,
          })
        );
      } else {
        // Fallback: try REST
        chatAPI.postMessage(roomCode, content.trim()).catch(() => {
          // Silently ignore when backend is offline
        });
      }
    },
    [roomCode, userId, userName]
  );

  return { messages, sendMessage, isConnected, error };
}
