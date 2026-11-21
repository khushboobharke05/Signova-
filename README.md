# SIGNOVA — Indian Sign Language AI Communication Platform

> **Inclusive, bidirectional communication bridging hearing individuals and Deaf/hard-of-hearing signers through real-time WebRTC video calls, Indian Sign Language (ISL) gesture recognition, live speech-to-text, and dual-caption translation.**

---

## 🌟 Overview

**Signova** is an accessible, real-time video communication platform built to remove communication barriers between Indian Sign Language (ISL) users and hearing peers.

In traditional video calls, Deaf and hard-of-hearing individuals face significant friction due to audio-only captions, absence of visual sign feedback, and high latency. Signova introduces an AI-assisted meeting room with bidirectional translation:
- **For Hearing Users**: Real-time voice speech recognition (English & Hindi) translated into text captions and visual prompts for signers.
- **For ISL Signers**: Real-time 21-point dual-hand mesh tracking via MediaPipe vision, recognizing validated signs with confidence feedback and live text-to-speech synthesis.
- **For Both**: Low-latency peer-to-peer WebRTC video streaming, persistent meeting chat, and synchronized transcript archives.

---

## ✨ Features

- **P2P Video Calling (WebRTC)**: Direct low-latency media streaming with renegotiation resilience and screen sharing.
- **WebSocket Signaling Gateway**: Real-time room management (`join`, `leave`, `end-meeting`, `roster sync`, `offer/answer`, `ICE relay`).
- **21-Point Hand Landmark Tracking**: Client-side MediaPipe dual-hand landmark detection running directly in the browser.
- **Dual-Language Speech-to-Text (STT)**: Browser Web Speech API support for Indian English (`en-IN`) and Hindi (`hi-IN`).
- **Automated Text-to-Speech (TTS)**: Web Speech Synthesis voicing recognized ISL signs for hearing participants.
- **Synchronized Roster & Identity Management**: True participant identities, host indicators, and live participant counting without ghost sessions.
- **Integrated Meeting Chat**: WebSocket-driven real-time chat with message persistence and unread notification badges.
- **Transcript Archival & Export**: Searchable in-call transcript history with one-click clipboard copy and `.txt` file export.
- **Session Controls**: Granular "Leave Call" (individual exit) and host-level "End Meeting for All" with confirmation safeguard.

---

## 🛠️ Technology Stack

### Frontend
- **Framework**: React 19 + TypeScript
- **Styling**: Tailwind CSS 4 + Lucide React
- **Animations**: Motion (Framer Motion)
- **Build System**: Vite 8
- **Computer Vision**: MediaPipe Tasks Vision (`@mediapipe/tasks-vision`)
- **Real-Time APIs**: WebRTC (`RTCPeerConnection`), WebSockets, Web Speech API, Speech Synthesis

### Backend
- **Framework**: FastAPI (Python 3.10+)
- **Server**: Uvicorn (ASGI) with native WebSocket support
- **Database & ORM**: SQLAlchemy 2.0 (Async) with `aiosqlite` (development) / PostgreSQL (production)
- **Authentication**: JWT (HS256 via `python-jose`) with direct `bcrypt` password hashing
- **Data Validation**: Pydantic v2 + Pydantic Settings

---

## 📁 Repository Structure

```
.
├── .env.example              # Frontend environment configuration template
├── .gitignore                # Comprehensive Git ignore rules (node_modules, venv, secrets, db)
├── README.md                 # Main project documentation
├── package.json              # Frontend scripts and dependencies
├── vite.config.ts            # Vite configuration
├── tsconfig.json             # TypeScript configuration
├── src/                      # Frontend source code
│   ├── assets/               # Static images and UI graphics
│   ├── components/           # UI components (Navbar, Hero, MediaDiagnostics, etc.)
│   ├── hooks/                # React custom hooks (useSignaling, useChat, useUserMedia, etc.)
│   ├── services/             # API client, WebRTC manager, TTS, Hand tracking
│   ├── types/                # TypeScript interfaces and type definitions
│   ├── utils/                # Local storage and helper utilities
│   └── views/                # Page views (Dashboard, MeetingRoomModal, Login, Register)
└── backend/                  # FastAPI backend
    ├── .env.example          # Backend environment configuration template
    ├── README.md             # Backend architecture documentation
    ├── main.py               # FastAPI application entry point
    ├── config.py             # Pydantic Settings configuration
    ├── database.py           # Async database engine & session factory
    ├── models.py             # SQLAlchemy ORM database models
    ├── schemas.py            # Pydantic request/response models
    ├── auth.py               # Authentication, password hashing, and JWT utilities
    ├── requirements.txt      # Python dependencies
    ├── routers/              # API REST routes (users, meetings, chat, transcripts)
    ├── websocket/            # WebSocket handlers (signaling gateway, chat)
    └── test_api.py           # Automated backend test suite
```

---

## ⚙️ Environment Variables

### Frontend (`.env` in root)
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

| Variable | Description | Default |
|---|---|---|
| `VITE_API_URL` | Base HTTP URL of the backend API | `http://localhost:8000` |
| `VITE_WS_URL` | Base WebSocket URL of the backend server | `ws://localhost:8000` |
| `VITE_STUN_SERVER` | Primary STUN server for WebRTC ICE gathering | `stun:stun.l.google.com:19302` |
| `VITE_TURN_SERVER` | Optional TURN relay server (for symmetric NATs / firewalls) | _(empty)_ |
| `VITE_TURN_USERNAME` | TURN server username | _(empty)_ |
| `VITE_TURN_PASSWORD` | TURN server password / credential | _(empty)_ |

### Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env`:
```bash
cd backend
cp .env.example .env
```

| Variable | Description | Default |
|---|---|---|
| `SECRET_KEY` | Secret key for JWT token signing (min 32 chars) | `dev-secret-key-change-in-production-please` |
| `DATABASE_URL` | SQLAlchemy connection string | `sqlite+aiosqlite:///./signova.db` |
| `ACCESS_TOKEN_EXPIRE_DAYS` | JWT validity duration in days | `7` |
| `CORS_ORIGINS` | Comma-separated list of allowed frontend origins | `http://localhost:3000,http://localhost:5173` |

---

## 🚀 Local Development Setup

### Prerequisites
- **Node.js**: v18.0+ (v20+ recommended)
- **Python**: v3.10+ (v3.12+ recommended)
- Modern web browser (Chrome, Chromium, Edge, or Safari) with camera and microphone permissions enabled.

### Step 1: Start Backend Server
```bash
# 1. Enter backend directory
cd backend

# 2. Create and activate a virtual environment
python3 -m venv venv
source venv/bin/activate       # On Windows: venv\Scripts\activate

# 3. Install Python dependencies
pip install -r requirements.txt

# 4. Copy environment configuration
cp .env.example .env

# 5. Start the backend with Uvicorn
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```
- Backend API: `http://localhost:8000`
- Interactive OpenAPI Docs: `http://localhost:8000/docs`

### Step 2: Start Frontend Application
In a separate terminal window:
```bash
# 1. From the repository root
cd path/to/signova

# 2. Install Node dependencies
npm install --legacy-peer-deps

# 3. Copy environment configuration
cp .env.example .env

# 4. Start the Vite development server
npm run dev
```
- Frontend Application: `http://localhost:3000`

---

## 🧪 Verification & Testing

### Backend Automated Test Suite
The backend includes automated tests covering health checks, user registration, JWT login, meeting creation, joining, chat messaging, transcripts, and WebSocket signaling:

```bash
cd backend
source venv/bin/activate
python3 test_api.py
```

### Frontend Type Checking & Build
Ensure there are no TypeScript errors or bundling issues:

```bash
# TypeScript strict check
npm run lint

# Production Vite build
npm run build
```

---

## 🌐 Online Deployment Guide (Connecting Two Users Remotely)

To enable two users in different physical locations (e.g., across the internet, mobile networks, or different Wi-Fi connections) to join the same meeting room via an online link, follow these essential deployment requirements:

### 1. Secure Contexts (HTTPS & WSS Mandatory)
Browsers **strictly block** `navigator.mediaDevices.getUserMedia` (camera/mic) and the Web Speech API on insecure origins (`http://` is only allowed on `localhost`).
- **Frontend**: Must be served over **HTTPS** (e.g., via Vercel, Netlify, Cloudflare Pages, or Nginx with Let's Encrypt).
- **Backend & WebSockets**: Must be served over **HTTPS / WSS** (e.g., via Render, Railway, Fly.io, or an Nginx reverse proxy with TLS).

### 2. NAT & Firewall Traversal (STUN / TURN)
- By default, Signova uses Google's public STUN server (`stun:stun.l.google.com:19302`) to discover public IP/port mappings for direct P2P connections.
- If one or both participants are behind **symmetric NATs, enterprise firewalls, or cellular mobile networks (4G/5G)**, direct P2P connection may be blocked.
- **Solution**: Configure a TURN server in your frontend environment variables:
  ```env
  VITE_TURN_SERVER="turn:your-turn-server.com:3478"
  VITE_TURN_USERNAME="turn_user"
  VITE_TURN_PASSWORD="turn_password"
  ```
  *(Free or low-cost TURN providers: OpenRelay, Metered.ca, Twilio Network Traversal, or self-hosted Coturn on an Ubuntu VPS).*

### 3. Production Environment Configuration
When hosting frontend and backend on separate domains (e.g., Frontend on `https://signova.yourdomain.com` and Backend on `https://api.yourdomain.com`):

1. **Frontend `.env`**:
   ```env
   VITE_API_URL="https://api.yourdomain.com"
   VITE_WS_URL="wss://api.yourdomain.com"
   ```

2. **Backend `.env`**:
   ```env
   SECRET_KEY="<strong-random-secret-key-at-least-32-chars>"
   CORS_ORIGINS="https://signova.yourdomain.com"
   DATABASE_URL="postgresql+asyncpg://user:password@db-host:5432/signova"
   ```

3. **Backend Database**:
   For production durability, switch from SQLite to PostgreSQL by installing `asyncpg` (`pip install asyncpg`) and pointing `DATABASE_URL` to your managed PostgreSQL database.

---

## 🔒 Security & Privacy

- **No Plaintext Passwords**: Passwords are encrypted server-side using industry-standard `bcrypt` with automatic salting.
- **Stateless Authorization**: Protected REST and WebSocket routes enforce HMAC-SHA256 JWT tokens.
- **Peer-to-Peer Privacy**: Audio and video media streams travel directly between peers over encrypted WebRTC DTLS-SRTP connections; media frames never pass through third-party servers.
- **Clean Git Repository**: All local database files (`*.db`), secrets (`.env`), Python caches, OS metadata (`.DS_Store`), and virtual environments are excluded from source control.

---

## 📄 License

This project is open-source and intended for educational, research, and assistive accessibility development.
