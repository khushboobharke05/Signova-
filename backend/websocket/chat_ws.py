from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from auth import get_user_from_ws_token
from database import AsyncSessionLocal
from models import ChatMessage, Meeting
from sqlalchemy import select
from websocket.manager import ConnectionManager

logger = logging.getLogger(__name__)

router = APIRouter()
manager = ConnectionManager()


@router.websocket("/ws/chat/{room_code}")
async def chat_endpoint(
    websocket: WebSocket,
    room_code: str,
    token: str = Query(""),
):
    user = None
    if token and not token.startswith("guest:"):
        async with AsyncSessionLocal() as db:
            user = await get_user_from_ws_token(token, db)

    if user:
        user_id = user.id
        user_name = user.name
        user_email = user.email
    else:
        guest_suffix = (token.split(":", 1)[1] if ":" in token else "") or uuid.uuid4().hex[:6]
        user_id = f"guest-{guest_suffix}"
        user_name = f"Guest {guest_suffix[:4].upper()}"
        user_email = f"guest-{guest_suffix}@signova.org"

    await manager.connect(room_code, user_id, websocket)
    logger.info("Chat: %s (%s) joined room %s", user_name, user_id, room_code)

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue

            if msg.get("type") == "ping":
                continue

            if msg.get("type") != "message":
                continue

            content = str(msg.get("content", "")).strip()
            if not content:
                continue

            sent_at = datetime.now(timezone.utc)

            # Persist to DB if authenticated user
            if user:
                async with AsyncSessionLocal() as db:
                    result = await db.execute(
                        select(Meeting).where(Meeting.code == room_code)
                    )
                    meeting = result.scalars().first()
                    if meeting:
                        chat_msg = ChatMessage(
                            meeting_id=meeting.id,
                            sender_id=user_id,
                            content=content,
                            sent_at=sent_at,
                        )
                        db.add(chat_msg)
                        await db.commit()

            # Broadcast to room
            await manager.broadcast(
                room_code,
                {
                    "type": "message",
                    "content": content,
                    "sender_name": user_name,
                    "sender_id": user_id,
                    "sender_email": user_email,
                    "sent_at": sent_at.isoformat(),
                },
            )

    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(room_code, user_id)
        logger.info("Chat: %s left room %s", user_name, room_code)
