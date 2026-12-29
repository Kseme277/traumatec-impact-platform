from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, Field

RegistrationRole = Literal["apprenant", "enseignant", "responsable"]
PaymentStatus = Literal["not_required", "pending", "paid"]
# « » (formulaire non renseigné) est traité comme absent.
Gender = Annotated[Literal["F", "M", "X"] | None, BeforeValidator(lambda v: v or None)]


class PublicEventResponse(BaseModel):
    id: UUID
    title: str
    city: str | None = None
    country: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    registration_open: bool
    registration_paid: bool
    registration_fee: Decimal | None = None
    registration_currency: str = "XAF"


class RegistrationPayload(BaseModel):
    last_name: str = Field(min_length=1, max_length=128)
    first_name: str = Field(min_length=1, max_length=128)
    email: str = Field(min_length=3, max_length=255)
    phone: str = Field(min_length=6, max_length=32)
    profession: str | None = Field(default=None, max_length=128)
    institution: str | None = Field(default=None, max_length=255)
    gender: Gender = None
    role: RegistrationRole = "apprenant"
    consent: bool = False


class RegistrationResponse(BaseModel):
    badge_code: str
    payment_status: str
    message: str


class ParticipantCreatePayload(BaseModel):
    last_name: str = Field(min_length=1, max_length=128)
    first_name: str = Field(min_length=1, max_length=128)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    profession: str | None = Field(default=None, max_length=128)
    institution: str | None = Field(default=None, max_length=255)
    gender: Gender = None
    role: RegistrationRole = "apprenant"
    payment_status: PaymentStatus = "not_required"


class ParticipantUpdatePayload(BaseModel):
    last_name: str = Field(min_length=1, max_length=128)
    first_name: str = Field(min_length=1, max_length=128)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    profession: str | None = Field(default=None, max_length=128)
    institution: str | None = Field(default=None, max_length=255)
    gender: Gender = None
    role: RegistrationRole = "apprenant"


class PaymentUpdatePayload(BaseModel):
    payment_status: PaymentStatus


class BlockImportError(BaseModel):
    row: int
    reason: str


class BlockImportResult(BaseModel):
    created: int
    skipped_duplicates: int
    errors: list[BlockImportError] = Field(default_factory=list)


class BadgeItem(BaseModel):
    participant_id: UUID
    full_name: str
    role: str
    institution: str | None = None
    badge_code: str
    has_email: bool = False
    badge_sent_at: datetime | None = None


class CheckInPayload(BaseModel):
    badge_code: str = Field(min_length=1, max_length=32)
    day: date | None = None


class ManualAttendancePayload(BaseModel):
    participant_id: UUID
    day: date
    present: bool


class AttendanceParticipant(BaseModel):
    id: UUID
    full_name: str
    role: str
    institution: str | None = None


class CheckInResponse(BaseModel):
    participant: AttendanceParticipant
    day: date
    already_checked_in: bool


class AttendanceItem(BaseModel):
    participant_id: UUID
    full_name: str
    role: str
    institution: str | None = None
    present: bool
    checked_in_at: datetime | None = None


class AttendanceDaySummary(BaseModel):
    day: date
    total: int
    present: int


class AttendanceListResponse(BaseModel):
    day: date | None = None
    days: list[date] = Field(default_factory=list)
    summary: list[AttendanceDaySummary] = Field(default_factory=list)
    items: list[AttendanceItem]


class ActivityDay(BaseModel):
    day: date
    present: bool
    checked_in_at: datetime | None = None


class ActivityEvent(BaseModel):
    event_id: UUID
    participant_id: UUID
    title: str
    project_number: str | None = None
    city: str | None = None
    country: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    role: str
    payment_status: str
    days: list[ActivityDay]
    present_days: int
    total_days: int


class ParticipantActivityResponse(BaseModel):
    participant_id: UUID
    full_name: str
    email: str | None = None
    events: list[ActivityEvent]
