from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, field_validator


# ---------------------------------------------------------------------------
# Shared base
# ---------------------------------------------------------------------------

class OrmBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# User schemas
# ---------------------------------------------------------------------------

class UserCreate(BaseModel):
    email: EmailStr
    name: str
    password: str
    role: Literal["deaf", "ally", "professional"] = "ally"

    @field_validator("password")
    @classmethod
    def password_min_length(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters")
        return v


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserOut(OrmBase):
    id: str
    email: str
    name: str
    role: str
    created_at: datetime
    is_active: bool


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------------------------------------------------------------------------
# Meeting schemas
# ---------------------------------------------------------------------------

class MeetingCreate(BaseModel):
    title: str
    mode: Literal["dual_captions", "isl_translation"] = "dual_captions"
    language: Literal["en", "hi"] = "en"
    status: Literal["active", "completed", "scheduled"] = "active"


class MeetingStatusUpdate(BaseModel):
    status: Literal["active", "completed", "scheduled"]


class MeetingOut(OrmBase):
    id: str
    title: str
    code: str
    owner_id: str
    mode: str
    language: str
    status: str
    created_at: datetime
    updated_at: datetime


class MeetingParticipantOut(OrmBase):
    id: str
    meeting_id: str
    user_id: str
    joined_at: datetime
    left_at: Optional[datetime]


# ---------------------------------------------------------------------------
# Chat schemas
# ---------------------------------------------------------------------------

class ChatMessageCreate(BaseModel):
    content: str


class ChatMessageOut(OrmBase):
    id: str
    meeting_id: str
    sender_id: str
    content: str
    sent_at: datetime


# ---------------------------------------------------------------------------
# Transcript schemas
# ---------------------------------------------------------------------------

class TranscriptEntryCreate(BaseModel):
    speaker_id: Optional[str] = None
    speaker_name: str
    role: Literal["hearing", "isl", "remote"]
    text: str
    translation: Optional[str] = None
    isl_gloss: Optional[str] = None
    source: Literal["live-speech", "hand-tracking", "chat"]
    is_simulated: bool = False
    language: str = "en"


class TranscriptEntryOut(OrmBase):
    id: str
    meeting_id: str
    speaker_id: Optional[str]
    speaker_name: str
    role: str
    text: str
    translation: Optional[str]
    isl_gloss: Optional[str]
    source: str
    is_simulated: bool
    language: str
    created_at: datetime
