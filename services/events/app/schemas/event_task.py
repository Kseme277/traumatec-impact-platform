import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field

TaskStatus = Literal["backlog", "todo", "doing", "done"]
TaskPriority = Literal["low", "normal", "high", "urgent"]


class EventTaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str | None = None
    status: TaskStatus = "todo"
    due_date: date | None = None
    assignee_name: str | None = Field(default=None, max_length=160)
    assignee_user_id: int | None = None
    priority: TaskPriority = "normal"


class EventTaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    status: TaskStatus | None = None
    position: int | None = Field(default=None, ge=0)
    due_date: date | None = None
    assignee_name: str | None = Field(default=None, max_length=160)
    assignee_user_id: int | None = None
    priority: TaskPriority | None = None


class EventTaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    title: str
    description: str | None = None
    status: TaskStatus
    position: int
    due_date: date | None = None
    assignee_name: str | None = None
    assignee_user_id: int | None = None
    priority: TaskPriority = "normal"
    system_key: str | None = None
    created_at: datetime
    updated_at: datetime

    @computed_field  # type: ignore[prop-decorator]
    @property
    def is_system(self) -> bool:
        return self.system_key is not None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def auto_complete(self) -> bool:
        from app.services.event_task_service import AUTO_KEYS

        return self.system_key in AUTO_KEYS
