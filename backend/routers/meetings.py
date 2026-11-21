from __future__ import annotations

import random
import string

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from auth import get_current_user
from database import get_db
from models import Meeting, MeetingParticipant, User
from schemas import MeetingCreate, MeetingOut, MeetingParticipantOut, MeetingStatusUpdate

router = APIRouter(prefix="/api/meetings", tags=["meetings"])


def _generate_code() -> str:
    digits = "".join(random.choices(string.digits, k=4))
    return f"sign-{digits}"


async def _unique_code(db: AsyncSession) -> str:
    for _ in range(20):
        code = _generate_code()
        result = await db.execute(select(Meeting).where(Meeting.code == code))
        if not result.scalars().first():
            return code
    raise HTTPException(status_code=500, detail="Could not generate unique meeting code")


async def _get_meeting_by_code(code: str, db: AsyncSession) -> Meeting:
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


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("", response_model=MeetingOut, status_code=status.HTTP_201_CREATED)
async def create_meeting(
    payload: MeetingCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    code = await _unique_code(db)
    meeting = Meeting(
        title=payload.title,
        code=code,
        owner_id=current_user.id,
        mode=payload.mode,
        language=payload.language,
        status=payload.status,
    )
    db.add(meeting)
    await db.flush()

    # Owner is also a participant
    participant = MeetingParticipant(meeting_id=meeting.id, user_id=current_user.id)
    db.add(participant)
    await db.commit()
    await db.refresh(meeting)
    return MeetingOut.model_validate(meeting)


@router.get("", response_model=list[MeetingOut])
async def list_meetings(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Meetings where user is owner OR participant
    participant_subq = (
        select(MeetingParticipant.meeting_id)
        .where(MeetingParticipant.user_id == current_user.id)
        .scalar_subquery()
    )
    result = await db.execute(
        select(Meeting).where(
            or_(Meeting.owner_id == current_user.id, Meeting.id.in_(participant_subq))
        )
    )
    meetings = result.scalars().all()
    return [MeetingOut.model_validate(m) for m in meetings]


@router.get("/{code}", response_model=MeetingOut)
async def get_meeting(
    code: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await _get_meeting_by_code(code, db)
    await _assert_access(meeting, current_user, db)
    return MeetingOut.model_validate(meeting)


@router.patch("/{meeting_id}/status", response_model=MeetingOut)
async def update_status(
    meeting_id: str,
    payload: MeetingStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Meeting).where(Meeting.id == meeting_id))
    meeting = result.scalars().first()
    if not meeting:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meeting not found")
    if meeting.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only owner can update status")
    meeting.status = payload.status
    await db.commit()
    await db.refresh(meeting)
    return MeetingOut.model_validate(meeting)


@router.post("/{code}/join", response_model=MeetingParticipantOut, status_code=status.HTTP_201_CREATED)
async def join_meeting(
    code: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await _get_meeting_by_code(code, db)

    # Check if already a participant
    result = await db.execute(
        select(MeetingParticipant).where(
            MeetingParticipant.meeting_id == meeting.id,
            MeetingParticipant.user_id == current_user.id,
        )
    )
    existing = result.scalars().first()
    if existing:
        return MeetingParticipantOut.model_validate(existing)

    participant = MeetingParticipant(meeting_id=meeting.id, user_id=current_user.id)
    db.add(participant)
    await db.commit()
    await db.refresh(participant)
    return MeetingParticipantOut.model_validate(participant)


@router.post("/{code}/end", response_model=MeetingOut)
async def end_meeting(
    code: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await _get_meeting_by_code(code, db)
    meeting.status = "completed"
    await db.commit()
    await db.refresh(meeting)
    return MeetingOut.model_validate(meeting)
