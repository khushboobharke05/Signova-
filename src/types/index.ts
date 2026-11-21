export type ViewMode = 'landing' | 'login' | 'register' | 'dashboard' | 'meeting';

export interface UserProfile {
  id?: string;
  name: string;
  email: string;
  role: 'deaf' | 'ally' | 'professional';
}

export interface TranscriptEntry {
  id: string;
  speaker: string;
  role: 'hearing' | 'isl' | 'remote';
  text: string;
  translation?: string;
  islGloss?: string;
  timestamp: string;
  isSimulated?: boolean;
}

export interface MeetingItem {
  id: string;
  title: string;
  code: string;
  date: string;
  time: string;
  duration: string;
  participants: number;
  mode: 'Dual Captions' | 'ISL Translation';
  ownerEmail: string;
  status: 'active' | 'completed' | 'scheduled';
  isDemo?: boolean;
  transcripts: TranscriptEntry[];
  language?: 'en' | 'hi';
}

export interface ChatMessage {
  id: string;
  content: string;
  sender_name: string;
  sender_id: string;
  sent_at: string;
}
