from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import get_settings
from database import init_db
from routers import users, meetings, chat, transcripts
from websocket import signaling, chat_ws

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting Signova backend …")
    await init_db()
    logger.info("Database initialised.")
    yield
    logger.info("Shutting down Signova backend.")


app = FastAPI(
    title="Signova API",
    description="Indian Sign Language AI Communication Platform — backend API",
    version="1.0.0",
    lifespan=lifespan,
)

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=r"https?://.*(\.vercel\.app|\.onrender\.com|localhost(:\d+)?)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Routers — REST
# ---------------------------------------------------------------------------
app.include_router(users.router)
app.include_router(meetings.router)
app.include_router(chat.router)
app.include_router(transcripts.router)

# ---------------------------------------------------------------------------
# Routers — WebSocket
# ---------------------------------------------------------------------------
app.include_router(signaling.router)
app.include_router(chat_ws.router)


# ---------------------------------------------------------------------------
# Health & Status Checks
# ---------------------------------------------------------------------------
@app.get("/", tags=["meta"])
async def root():
    return {
        "service": "Signova API",
        "status": "online",
        "docs": "/docs",
        "health": "/health",
        "version": "1.0.0",
    }


@app.get("/health", tags=["meta"])
async def health():
    return {"status": "ok", "service": "signova-backend"}
