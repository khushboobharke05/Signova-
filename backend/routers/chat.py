from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from auth import get_current_user
from database import get_db
from models import ChatMessage, Meeting, MeetingParticipant, User
from schemas import ChatMessageCreate, ChatMessageOut

router = APIRouter(prefix="/api/meetings", tags=["chat"])


async def _get_meeting_or_404(code: str, db: AsyncSession) -> Meeting:
    result = await db.execute(select(Meeting).where(Meeting.code == code))
    meeting = result.scalars().first()
    if not meeting:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meeting not found")
    return meeting


async def _assert_access(meeting: Meeting, user: User, db: AsyncSession) -> None:
    if meeting.owner_id == user.id:
        return
    result = await db.execute(
        select(MeetingParticipant).where(
            MeetingParticipant.meeting_id == meeting.id,
            MeetingParticipant.user_id == user.id,
        )
    )
    if not result.scalars().first():
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")


@router.get("/{code}/messages", response_model=list[ChatMessageOut])
async def get_messages(
    code: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await _get_meeting_or_404(code, db)
    await _assert_access(meeting, current_user, db)

    result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.meeting_id == meeting.id)
        .order_by(ChatMessage.sent_at.asc())
    )
    messages = result.scalars().all()
    return [ChatMessageOut.model_validate(m) for m in messages]


@router.post("/{code}/messages", response_model=ChatMessageOut, status_code=status.HTTP_201_CREATED)
async def post_message(
    code: str,
    payload: ChatMessageCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await _get_meeting_or_404(code, db)
    await _assert_access(meeting, current_user, db)

    msg = ChatMessage(
        meeting_id=meeting.id,
        sender_id=current_user.id,
        content=payload.content,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    return ChatMessageOut.model_validate(msg)
