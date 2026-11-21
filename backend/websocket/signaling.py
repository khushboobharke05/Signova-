from __future__ import annotations

import json
import logging
import uuid

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from auth import get_user_from_ws_token
from database import AsyncSessionLocal
from models import Meeting
from websocket.manager import ConnectionManager

logger = logging.getLogger(__name__)

router = APIRouter()
manager = ConnectionManager()

RELAY_TYPES = {"offer", "answer", "ice-candidate"}
BROADCAST_TYPES = {"reaction", "raise-hand", "media-state"}


@router.websocket("/ws/signal/{room_code}")
async def signal_endpoint(
    websocket: WebSocket,
    room_code: str,
    token: str = Query(""),
    user_name: str = Query(""),
    user_id: str = Query(""),
):
    user = None
    is_host = False

    if token and not token.startswith("guest:"):
        async with AsyncSessionLocal() as db:
            user = await get_user_from_ws_token(token, db)
            if user:
                res = await db.execute(select(Meeting).where(Meeting.code == room_code))
                meeting = res.scalars().first()
                if meeting and meeting.owner_id == user.id:
                    is_host = True

    if user:
        # Authenticated user: use their verified identity
        resolved_user_id = user.email
        resolved_user_email = user.email
        resolved_user_name = user.name
    else:
        # Fallback to query params if provided by client, or generate guest
        guest_suffix = (token.split(":", 1)[1] if ":" in token else "") or uuid.uuid4().hex[:6]
        resolved_user_name = user_name.strip() if user_name.strip() else f"Guest {guest_suffix[:4].upper()}"
        if user_id.strip():
            resolved_user_id = user_id.strip()
            resolved_user_email = user_id.strip() if "@" in user_id else f"{user_id.strip()}@signova.org"
        else:
            resolved_user_id = f"guest-{guest_suffix}"
            resolved_user_email = f"guest-{guest_suffix}@signova.org"
        is_host = False

    user_id = resolved_user_id
    user_email = resolved_user_email
    user_name = resolved_user_name

    user_info = {
        "id": user_id,
        "name": user_name,
        "email": user_email,
        "mic_on": True,
        "cam_on": True,
        "hand_raised": False,
        "is_host": is_host,
    }

    await manager.connect(room_code, user_id, websocket, user_info)
    logger.info("Signal: %s (%s) joined room %s as %s", user_name, user_email, room_code, user_id)

    # Capture updated member list (includes the new joiner)
    all_members = manager.get_room_members_info(room_code)

    # 1. Send welcome event so the connecting client knows its exact assigned peer ID
    await websocket.send_json(
        {
            "type": "welcome",
            "user_id": user_id,
            "user_info": user_info,
        }
    )

    # 2. Send the full participant list to the newly connected user
    await websocket.send_json(
        {
            "type": "participant-list",
            "participants": all_members,
        }
    )

    # 3. Notify existing room members of the new joiner with the full updated list
    await manager.broadcast(
        room_code,
        {
            "type": "join",
            "from": user_id,
            "from_email": user_email,
            "from_name": user_name,
            "is_host": is_host,
            "participants": all_members,
        },
        exclude={user_id},
    )

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue

            msg_type = msg.get("type", "")
            if msg_type == "ping":
                continue
            target = msg.get("to")

            if msg_type in RELAY_TYPES:
                # Relay to specific peer
                if target:
                    logger.info("Signal: relay %s from %s to %s in room %s", msg_type, user_id, target, room_code)
                    await manager.send_to(
                        room_code,
                        target,
                        {**msg, "from": user_id, "from_email": user_email, "from_name": user_name},
                    )
            elif msg_type == "raise-hand":
                raised = bool(msg.get("raised", False))
                manager.update_member_state(room_code, user_id, {"hand_raised": raised})
                await manager.broadcast(
                    room_code,
                    {
                        "type": "raise-hand",
                        "from": user_id,
                        "from_name": user_name,
                        "raised": raised,
                        "participants": manager.get_room_members_info(room_code),
                    },
                    exclude={user_id},
                )
            elif msg_type == "reaction":
                emoji = str(msg.get("emoji", "👍"))
                await manager.broadcast(
                    room_code,
                    {
                        "type": "reaction",
                        "from": user_id,
                        "from_name": user_name,
                        "emoji": emoji,
                    },
                    exclude={user_id},
                )
            elif msg_type == "media-state":
                updates = {}
                if "mic_on" in msg:
                    updates["mic_on"] = bool(msg["mic_on"])
                if "cam_on" in msg:
                    updates["cam_on"] = bool(msg["cam_on"])
                if updates:
                    manager.update_member_state(room_code, user_id, updates)
                await manager.broadcast(
                    room_code,
                    {
                        "type": "media-state",
                        "from": user_id,
                        "from_name": user_name,
                        **updates,
                        "participants": manager.get_room_members_info(room_code),
                    },
                    exclude={user_id},
                )
            elif msg_type == "join":
                # If client announces a customized or real user name, update roster
                client_name = (msg.get("name") or msg.get("from_name") or "").strip()
                if client_name and client_name != user_name:
                    user_name = client_name
                    user_info["name"] = user_name
                    manager.update_member_state(room_code, user_id, {"name": user_name})
                    await manager.broadcast(
                        room_code,
                        {
                            "type": "participant-list",
                            "participants": manager.get_room_members_info(room_code),
                        },
                    )
            elif msg_type == "leave":
                break
            elif msg_type == "end-meeting":
                logger.info("Signal: Meeting %s ended by %s (%s)", room_code, user_name, user_id)
                await manager.broadcast(
                    room_code,
                    {
                        "type": "room-ended",
                        "by_name": user_name,
                        "by_id": user_id,
                    },
                    exclude={user_id},
                )
                await manager.close_room(room_code, reason=f"Meeting ended by {user_name}")
                break

    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(room_code, user_id)
        remaining_members = manager.get_room_members_info(room_code)
        await manager.broadcast(
            room_code,
            {
                "type": "leave",
                "from": user_id,
                "from_email": user_email,
                "from_name": user_name,
                "participants": remaining_members,
            },
        )
        logger.info("Signal: %s left room %s", user_email, room_code)
