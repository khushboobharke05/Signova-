# Signova Backend

FastAPI backend for the Signova Indian Sign Language AI Communication Platform.

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | FastAPI |
| Database | SQLite (dev) / PostgreSQL (prod) via SQLAlchemy 2 async |
| Auth | JWT (HS256) + bcrypt |
| Real-time | WebSockets (signaling + chat) |
| Validation | Pydantic v2 |

## Setup

### 1. Create a virtual environment

```bash
cd backend
python3 -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
```

### 2. Install dependencies

```bash
pip install -r requirements.txt
```

### 3. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and set a strong `SECRET_KEY`:

```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

### 4. Run the server

```bash
uvicorn main:app --reload --port 8000
```

The API will be available at **http://localhost:8000**  
Interactive docs: **http://localhost:8000/docs**

---

## API Overview

### Auth

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/register` | Register a new user |
| POST | `/api/auth/login` | Login and receive JWT |
| GET | `/api/auth/me` | Get current user info |

### Meetings

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/meetings` | Create a meeting |
| GET | `/api/meetings` | List your meetings |
| GET | `/api/meetings/{code}` | Get meeting by code |
| PATCH | `/api/meetings/{id}/status` | Update meeting status |
| POST | `/api/meetings/{code}/join` | Join a meeting |

### Chat

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/meetings/{code}/messages` | Fetch chat history |
| POST | `/api/meetings/{code}/messages` | Post a message |

### Transcripts

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/meetings/{code}/transcripts` | Fetch transcript entries |
| POST | `/api/meetings/{code}/transcripts` | Add a transcript entry |

### WebSocket

| Endpoint | Description |
|----------|-------------|
| `WS /ws/signal/{room_code}?token=<jwt>` | WebRTC signaling (offer/answer/ICE) |
| `WS /ws/chat/{room_code}?token=<jwt>` | Real-time chat |

#### Signaling message format

```json
{ "type": "offer|answer|ice-candidate|join|leave", "to": "<user_id>", "from": "<user_id>", "payload": {} }
```

#### Chat message format

```json
{ "type": "message", "content": "Hello!", "sender_name": "Priya", "sender_id": "<uuid>", "sent_at": "2024-01-01T12:00:00Z" }
```

---

## Project Structure

```
backend/
├── main.py          – FastAPI app, middleware, router registration
├── config.py        – Pydantic Settings (reads .env)
├── database.py      – Async SQLAlchemy engine + session
├── models.py        – ORM models (User, Meeting, …)
├── schemas.py       – Pydantic request/response schemas
├── auth.py          – JWT + bcrypt helpers, FastAPI deps
├── requirements.txt
├── .env.example
├── routers/
│   ├── users.py     – /api/auth/*
│   ├── meetings.py  – /api/meetings/*
│   ├── chat.py      – /api/meetings/{code}/messages
│   └── transcripts.py – /api/meetings/{code}/transcripts
└── websocket/
    ├── manager.py   – ConnectionManager (rooms + broadcast)
    ├── signaling.py – WS /ws/signal/{room}
    └── chat_ws.py   – WS /ws/chat/{room}
```

## Production Notes

- Set `DATABASE_URL` to a PostgreSQL URL (`postgresql+asyncpg://...`)
- Use a secrets manager for `SECRET_KEY`
- Run behind a reverse proxy (nginx/Caddy) with TLS
- Use `uvicorn main:app --workers 4` or deploy with Gunicorn + uvicorn workers
