from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from auth import get_current_user
from database import get_db
from models import Meeting, MeetingParticipant, TranscriptEntry, User
from schemas import TranscriptEntryCreate, TranscriptEntryOut

router = APIRouter(prefix="/api/meetings", tags=["transcripts"])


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


@router.get("/{code}/transcripts", response_model=list[TranscriptEntryOut])
async def get_transcripts(
    code: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await _get_meeting_or_404(code, db)
    await _assert_access(meeting, current_user, db)

    result = await db.execute(
        select(TranscriptEntry)
        .where(TranscriptEntry.meeting_id == meeting.id)
        .order_by(TranscriptEntry.created_at.asc())
    )
    entries = result.scalars().all()
    return [TranscriptEntryOut.model_validate(e) for e in entries]


@router.post("/{code}/transcripts", response_model=TranscriptEntryOut, status_code=status.HTTP_201_CREATED)
async def add_transcript(
    code: str,
    payload: TranscriptEntryCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await _get_meeting_or_404(code, db)
    await _assert_access(meeting, current_user, db)

    entry = TranscriptEntry(
        meeting_id=meeting.id,
        speaker_id=payload.speaker_id,
        speaker_name=payload.speaker_name,
        role=payload.role,
        text=payload.text,
        translation=payload.translation,
        isl_gloss=payload.isl_gloss,
        source=payload.source,
        is_simulated=payload.is_simulated,
        language=payload.language,
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)
    return TranscriptEntryOut.model_validate(entry)
