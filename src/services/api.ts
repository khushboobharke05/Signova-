// Signova API Service Layer
// Base URL: http://localhost:8000
// All requests include JWT auth header; graceful fallback when backend is offline.

import { UserProfile, MeetingItem, TranscriptEntry } from '../types';

const BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) ||
  (typeof window !== 'undefined' && window.location.hostname !== 'localhost'
    ? `${window.location.protocol}//${window.location.host}`
    : 'http://localhost:8000');
const TOKEN_KEY = 'signova_jwt';

// ─── Token helpers ────────────────────────────────────────────────────────────
export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) =>
  t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY);

// ─── Core request helper ──────────────────────────────────────────────────────
async function request<T>(
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 401) {
    setToken(null);
    throw new Error('Session expired. Please sign in again.');
  }

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;
    try {
      const data = await response.json();
      message = data.detail || data.message || message;
    } catch {
      // ignore parse errors
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export const api = {
  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return request<T>(method, path, body);
  },
  async get<T>(path: string): Promise<T> {
    return request<T>('GET', path);
  },
  async post<T>(path: string, body: unknown): Promise<T> {
    return request<T>('POST', path, body);
  },
  async patch<T>(path: string, body: unknown): Promise<T> {
    return request<T>('PATCH', path, body);
  },
};

// ─── Type aliases matching the backend schemas ────────────────────────────────
export interface ApiUser {
  id: string;
  name: string;
  email: string;
  role: 'deaf' | 'ally' | 'professional';
}

export interface ApiMeeting {
  id: string;
  title: string;
  code: string;
  mode: string;
  language: string;
  status: 'active' | 'completed' | 'scheduled';
  created_at: string;
  owner_id: string;
}

export interface ApiChatMessage {
  id: string;
  content: string;
  sender_name: string;
  sender_id: string;
  sent_at: string;
}

export interface ApiTranscriptEntry {
  id: string;
  speaker_name: string;
  role: 'hearing' | 'isl' | 'remote';
  text: string;
  translation?: string;
  isl_gloss?: string;
  source: string;
  is_simulated: boolean;
  language: string;
  created_at: string;
}

// ─── Helper: convert API meeting → MeetingItem ────────────────────────────────
function apiMeetingToItem(m: ApiMeeting, ownerEmail = ''): MeetingItem {
  const created = new Date(m.created_at);
  return {
    id: m.id,
    title: m.title,
    code: m.code,
    date: created.toLocaleDateString(),
    time: created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    duration: m.status === 'active' ? 'Live' : '',
    participants: 1,
    mode: m.mode === 'isl_translation' ? 'ISL Translation' : 'Dual Captions',
    ownerEmail,
    status: m.status,
    isDemo: false,
    language: (m.language as 'en' | 'hi') || 'en',
    transcripts: [],
  };
}

// ─── Auth API ─────────────────────────────────────────────────────────────────
export const authAPI = {
  async register(data: {
    email: string;
    name: string;
    password: string;
    role: string;
  }): Promise<{ access_token: string; user: UserProfile }> {
    const res = await api.post<{ access_token: string; user: ApiUser }>(
      '/api/auth/register',
      data
    );
    return {
      access_token: res.access_token,
      user: {
        id: res.user.id,
        name: res.user.name,
        email: res.user.email,
        role: res.user.role,
      },
    };
  },

  async login(
    email: string,
    password: string
  ): Promise<{ access_token: string; user: UserProfile }> {
    const res = await api.post<{ access_token: string; user: ApiUser }>(
      '/api/auth/login',
      { email, password }
    );
    return {
      access_token: res.access_token,
      user: {
        id: res.user.id,
        name: res.user.name,
        email: res.user.email,
        role: res.user.role,
      },
    };
  },

  async me(): Promise<UserProfile> {
    const res = await api.get<ApiUser>('/api/auth/me');
    return { id: res.id, name: res.name, email: res.email, role: res.role };
  },
};

// ─── Meetings API ─────────────────────────────────────────────────────────────
export const meetingsAPI = {
  async list(): Promise<MeetingItem[]> {
    const res = await api.get<ApiMeeting[]>('/api/meetings');
    return res.map((m) => apiMeetingToItem(m));
  },

  async create(data: {
    title: string;
    mode: string;
    language: string;
  }): Promise<MeetingItem> {
    const res = await api.post<ApiMeeting>('/api/meetings', data);
    return apiMeetingToItem(res);
  },

  async getByCode(code: string): Promise<MeetingItem | null> {
    try {
      const res = await api.get<ApiMeeting>(`/api/meetings/${code}`);
      return apiMeetingToItem(res);
    } catch {
      return null;
    }
  },

  async join(code: string): Promise<void> {
    await api.post(`/api/meetings/${code}/join`, {});
  },

  async end(code: string): Promise<void> {
    try {
      await api.post(`/api/meetings/${code}/end`, {});
    } catch {
      // Graceful fallback if backend offline
    }
  },
};

// ─── Chat API ─────────────────────────────────────────────────────────────────
export const chatAPI = {
  async getMessages(code: string): Promise<ApiChatMessage[]> {
    return api.get<ApiChatMessage[]>(`/api/meetings/${code}/messages`);
  },

  async postMessage(code: string, content: string): Promise<ApiChatMessage> {
    return api.post<ApiChatMessage>(`/api/meetings/${code}/messages`, {
      content,
    });
  },
};

// ─── Transcripts API ──────────────────────────────────────────────────────────
export const transcriptsAPI = {
  async get(code: string): Promise<TranscriptEntry[]> {
    const res = await api.get<ApiTranscriptEntry[]>(
      `/api/meetings/${code}/transcripts`
    );
    return res.map((t) => ({
      id: t.id,
      speaker: t.speaker_name,
      role: t.role,
      text: t.text,
      translation: t.translation,
      islGloss: t.isl_gloss,
      timestamp: new Date(t.created_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
      isSimulated: t.is_simulated,
    }));
  },

  async add(code: string, entry: Partial<TranscriptEntry>): Promise<void> {
    await api.post(`/api/meetings/${code}/transcripts`, {
      speaker_name: entry.speaker,
      role: entry.role,
      text: entry.text,
      translation: entry.translation,
      isl_gloss: entry.islGloss,
      is_simulated: entry.isSimulated ?? false,
      language: 'en',
      source: entry.role === 'isl' ? 'hand-tracking' : 'live-speech',
    });
  },
};
