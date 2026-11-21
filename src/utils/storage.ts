import { UserProfile, MeetingItem, TranscriptEntry } from '../types';

const USER_STORAGE_KEY = 'signova_user';
const MEETINGS_STORAGE_KEY = 'signova_meetings';
const SEEDED_FLAG_KEY = 'signova_meetings_seeded_v2';

const INITIAL_DEMO_MEETINGS: MeetingItem[] = [
  {
    id: 'demo-m-1',
    title: 'Consultation with Dr. Ananya (AIIMS)',
    code: 'sign-7821',
    date: 'Today',
    time: '10:30 AM',
    duration: '22 mins',
    participants: 2,
    mode: 'ISL Translation',
    ownerEmail: 'demo@signova.org',
    status: 'completed',
    isDemo: true,
    language: 'en',
    transcripts: [
      {
        id: 't-1-1',
        speaker: 'Dr. Ananya Sharma',
        role: 'hearing',
        text: 'Namaste! How are you feeling today, and when did the symptoms begin?',
        translation: 'नमस्ते! आज आप कैसा महसूस कर रहे हैं?',
        timestamp: '10:30 AM',
        isSimulated: true,
      },
      {
        id: 't-1-2',
        speaker: 'Pooja Verma (ISL User)',
        role: 'isl',
        text: 'I had mild headache and dizziness since yesterday evening.',
        islGloss: '[YESTERDAY] [EVENING] [HEADACHE] [START]',
        translation: 'मुझे कल शाम से हल्का सिरदर्द है।',
        timestamp: '10:31 AM',
        isSimulated: true,
      },
      {
        id: 't-1-3',
        speaker: 'Dr. Ananya Sharma',
        role: 'hearing',
        text: 'Understood. We will check your blood pressure and prescribe mild hydration tablets.',
        translation: 'समझ गई। हम रक्तचाप की जांच करेंगे।',
        timestamp: '10:32 AM',
        isSimulated: true,
      },
    ],
  },
  {
    id: 'demo-m-2',
    title: 'Design Sprint: Accessibility Review',
    code: 'sign-3419',
    date: 'Yesterday',
    time: '03:15 PM',
    duration: '45 mins',
    participants: 4,
    mode: 'Dual Captions',
    ownerEmail: 'demo@signova.org',
    status: 'completed',
    isDemo: true,
    language: 'en',
    transcripts: [
      {
        id: 't-2-1',
        speaker: 'Vikram Mehta (Engineering Lead)',
        role: 'hearing',
        text: 'Can you walk us through the high-contrast caption placement?',
        timestamp: '03:16 PM',
        isSimulated: true,
      },
      {
        id: 't-2-2',
        speaker: 'Sunil Rao (ISL Designer)',
        role: 'isl',
        text: 'We placed captions directly under the signer video to prevent split attention.',
        islGloss: '[CAPTIONS] [BOTTOM] [SIGN] [NATURAL] [EYE-CONTACT]',
        timestamp: '03:18 PM',
        isSimulated: true,
      },
    ],
  },
  {
    id: 'demo-m-3',
    title: 'University Mentorship & Research Check-in',
    code: 'sign-9104',
    date: 'Nov 10, 2026',
    time: '11:00 AM',
    duration: '30 mins',
    participants: 3,
    mode: 'Dual Captions',
    ownerEmail: 'demo@signova.org',
    status: 'completed',
    isDemo: true,
    language: 'en',
    transcripts: [
      {
        id: 't-3-1',
        speaker: 'Prof. Meenakshi Iyer',
        role: 'hearing',
        text: 'Congratulations on submitting the paper on ISL spatial gesture models.',
        timestamp: '11:02 AM',
        isSimulated: true,
      },
    ],
  },
];

// User Session Management (Persistent in localStorage)
export const getStoredUser = (): UserProfile | null => {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.error('Failed to read user from storage', e);
    return null;
  }
};

export const setStoredUser = (user: UserProfile | null): void => {
  try {
    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
  } catch (e) {
    console.error('Failed to write user to storage', e);
  }
};

// Meeting Storage Management (Seed once, never overwrite user data)
export const getStoredMeetings = (): MeetingItem[] => {
  try {
    const raw = localStorage.getItem(MEETINGS_STORAGE_KEY);
    const seeded = localStorage.getItem(SEEDED_FLAG_KEY);

    if (!raw) {
      // First time initialization: seed initial demo meetings
      localStorage.setItem(MEETINGS_STORAGE_KEY, JSON.stringify(INITIAL_DEMO_MEETINGS));
      localStorage.setItem(SEEDED_FLAG_KEY, 'true');
      return INITIAL_DEMO_MEETINGS;
    }

    const parsed: MeetingItem[] = JSON.parse(raw);

    // If existing storage lacks demo meetings and hasn't been seeded with v2, merge safely without overwriting
    if (!seeded) {
      const merged = [...parsed];
      INITIAL_DEMO_MEETINGS.forEach((demo) => {
        if (!merged.some((m) => m.id === demo.id || m.code === demo.code)) {
          merged.push(demo);
        }
      });
      localStorage.setItem(MEETINGS_STORAGE_KEY, JSON.stringify(merged));
      localStorage.setItem(SEEDED_FLAG_KEY, 'true');
      return merged;
    }

    return parsed;
  } catch (e) {
    console.error('Failed to read meetings from storage', e);
    return INITIAL_DEMO_MEETINGS;
  }
};

export const saveMeeting = (meeting: MeetingItem): void => {
  try {
    const current = getStoredMeetings();
    const existingIndex = current.findIndex((m) => m.id === meeting.id || m.code === meeting.code);

    let updated: MeetingItem[];
    if (existingIndex >= 0) {
      updated = [...current];
      updated[existingIndex] = {
        ...updated[existingIndex],
        ...meeting,
        transcripts: meeting.transcripts || updated[existingIndex].transcripts,
      };
    } else {
      updated = [meeting, ...current];
    }

    localStorage.setItem(MEETINGS_STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to save meeting', e);
  }
};

export const appendTranscriptToMeeting = (
  meetingIdOrCode: string,
  entry: TranscriptEntry
): void => {
  try {
    const current = getStoredMeetings();
    const meeting = current.find(
      (m) => m.id === meetingIdOrCode || m.code === meetingIdOrCode
    );

    if (meeting) {
      meeting.transcripts = [...(meeting.transcripts || []), entry];
      meeting.status = 'active';
      localStorage.setItem(MEETINGS_STORAGE_KEY, JSON.stringify(current));
    }
  } catch (e) {
    console.error('Failed to append transcript', e);
  }
};

export const findMeetingByCode = (code: string): MeetingItem | null => {
  const current = getStoredMeetings();
  const normalized = code.trim().toLowerCase();
  return (
    current.find(
      (m) => m.code.toLowerCase() === normalized || m.id.toLowerCase() === normalized
    ) || null
  );
};
