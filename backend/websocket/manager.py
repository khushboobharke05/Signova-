from __future__ import annotations

import asyncio
from collections import defaultdict
from typing import Any, Dict, Optional, Set

from fastapi import WebSocket


class ConnectionManager:
    """
    Manages WebSocket connections grouped by room code with live participant metadata.
    """

    def __init__(self) -> None:
        # room_code -> { user_id: WebSocket }
        self._rooms: Dict[str, Dict[str, WebSocket]] = defaultdict(dict)
        # room_code -> { user_id: { id, name, email, mic_on, cam_on, hand_raised, is_host } }
        self._members_info: Dict[str, Dict[str, Dict[str, Any]]] = defaultdict(dict)

    # ------------------------------------------------------------------
    # Connection lifecycle
    # ------------------------------------------------------------------

    async def connect(
        self,
        room_code: str,
        user_id: str,
        websocket: WebSocket,
        info: Optional[Dict[str, Any]] = None,
    ) -> None:
        await websocket.accept()

        # If a connection for this exact user_id or same email already exists, supersede it
        email = info.get("email") if info else None
        stale_uids = []
        for existing_uid, existing_info in self._members_info.get(room_code, {}).items():
            if existing_uid == user_id or (email and existing_info.get("email") == email):
                stale_uids.append(existing_uid)

        for old_uid in stale_uids:
            old_ws = self._rooms[room_code].pop(old_uid, None)
            self._members_info[room_code].pop(old_uid, None)
            if old_ws:
                try:
                    await old_ws.close(code=1000, reason="Superseded by new session")
                except Exception:
                    pass

        self._rooms[room_code][user_id] = websocket
        self._members_info[room_code][user_id] = info or {
            "id": user_id,
            "name": "Participant",
            "email": "",
            "mic_on": True,
            "cam_on": True,
            "hand_raised": False,
            "is_host": len(self._rooms[room_code]) == 1,
        }

    def disconnect(self, room_code: str, user_id: str) -> None:
        room = self._rooms.get(room_code, {})
        room.pop(user_id, None)
        members = self._members_info.get(room_code, {})
        members.pop(user_id, None)
        # Also clean up any matching member info by email
        for uid in list(members.keys()):
            if uid == user_id:
                members.pop(uid, None)
                room.pop(uid, None)
        if not room:
            self._rooms.pop(room_code, None)
            self._members_info.pop(room_code, None)

    async def close_room(self, room_code: str, reason: str = "Meeting ended") -> None:
        """Close all connections in the room and invalidate its session."""
        self._rooms.pop(room_code, None)
        self._members_info.pop(room_code, None)

    def update_member_state(
        self, room_code: str, user_id: str, updates: Dict[str, Any]
    ) -> Optional[Dict[str, Any]]:
        member = self._members_info.get(room_code, {}).get(user_id)
        if member:
            member.update(updates)
            return member
        return None

    def get_room_members_info(self, room_code: str) -> list[Dict[str, Any]]:
        # Deduplicate by email and id to prevent ghost or stale entries
        seen: set[str] = set()
        unique_members = []
        members_dict = self._members_info.get(room_code, {})
        for uid in reversed(list(members_dict.keys())):
            m = members_dict[uid]
            ident = m.get("email") or m.get("id") or uid
            if ident not in seen:
                seen.add(ident)
                unique_members.append(m)
        return list(reversed(unique_members))

    # ------------------------------------------------------------------
    # Messaging
    # ------------------------------------------------------------------

    async def send_to(self, room_code: str, user_id: str, data: dict) -> bool:
        """Send a JSON message to a specific user in a room. Returns True on success."""
        room = self._rooms.get(room_code, {})
        ws = room.get(user_id)
        if ws is None:
            # If user_id is an email or alternate identifier, find matching connection
            for uid, info in self._members_info.get(room_code, {}).items():
                if uid == user_id or info.get("email") == user_id or info.get("id") == user_id:
                    ws = room.get(uid)
                    break
        if ws is None:
            return False
        try:
            await ws.send_json(data)
            return True
        except Exception:
            self.disconnect(room_code, user_id)
            return False

    async def broadcast(
        self,
        room_code: str,
        data: dict,
        exclude: Optional[Set[str]] = None,
    ) -> None:
        """Broadcast a JSON message to all users in the room (optionally excluding some)."""
        exclude = exclude or set()
        room = dict(self._rooms.get(room_code, {}))  # snapshot
        tasks = []
        for uid, ws in room.items():
            if uid in exclude:
                continue
            tasks.append(self._safe_send(ws, uid, room_code, data))
        if tasks:
            await asyncio.gather(*tasks)

    async def _safe_send(
        self, ws: WebSocket, user_id: str, room_code: str, data: dict
    ) -> None:
        try:
            await ws.send_json(data)
        except Exception:
            self.disconnect(room_code, user_id)

    # ------------------------------------------------------------------
    # Introspection
    # ------------------------------------------------------------------

    def room_members(self, room_code: str) -> list[str]:
        return list(self._rooms.get(room_code, {}).keys())

    def is_connected(self, room_code: str, user_id: str) -> bool:
        return user_id in self._rooms.get(room_code, {})
