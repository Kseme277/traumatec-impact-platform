import uuid
from datetime import date, datetime, time

from pydantic import BaseModel, ConfigDict, Field


class EventPresentationCreate(BaseModel):
    day: date
    title: str = Field(min_length=1, max_length=255)
    start_time: time | None = None
    end_time: time | None = None
    speaker_participant_id: uuid.UUID | None = None
    speaker_name: str | None = Field(default=None, max_length=160)
    room: str | None = Field(default=None, max_length=120)
    notes: str | None = None


class EventPresentationUpdate(BaseModel):
    day: date | None = None
    title: str | None = Field(default=None, min_length=1, max_length=255)
    position: int | None = Field(default=None, ge=0)
    start_time: time | None = None
    end_time: time | None = None
    speaker_participant_id: uuid.UUID | None = None
    speaker_name: str | None = Field(default=None, max_length=160)
    room: str | None = Field(default=None, max_length=120)
    notes: str | None = None


class EventPresentationReorder(BaseModel):
    day: date
    ids: list[uuid.UUID]


class EventPresentationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    day: date
    position: int
    start_time: time | None = None
    end_time: time | None = None
    title: str
    speaker_participant_id: uuid.UUID | None = None
    speaker_name: str | None = None
    room: str | None = None
    notes: str | None = None
    created_at: datetime
    updated_at: datetime


class EventSpeaker(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str | None = None
