from __future__ import annotations

from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

TaskFormat = Literal["txt", "srt", "json"]
UploadStatus = Literal["uploading", "downloading", "ready", "failed"]
TaskStatus = Literal[
    "waiting_upload",
    "queued",
    "extracting",
    "transcribing",
    "completed",
    "failed",
    "cancelled",
]


@dataclass
class UploadRecord:
    id: str
    filename: str
    stored_path: str
    status: UploadStatus
    file_size_bytes: int
    uploaded_bytes: int
    progress_percent: int
    created_at: str
    finished_at: str | None = None
    audio_duration_seconds: float | None = None
    error: str | None = None
    owner: str = ""
    source_url: str = ""

    def to_public(self) -> dict[str, Any]:
        data = asdict(self)
        data["file_exists"] = Path(self.stored_path).is_file()
        return data


@dataclass
class TaskRecord:
    id: str
    source_type: Literal["local_path", "upload"]
    source_label: str
    input_path: str
    output_path: str
    format: TaskFormat
    timestamps: bool
    hotword: str
    batch_size_s: int
    status: TaskStatus
    progress_percent: int
    stage_message: str
    created_at: str
    upload_id: str | None = None
    started_at: str | None = None
    finished_at: str | None = None
    file_size_bytes: int | None = None
    audio_duration_seconds: float | None = None
    extract_seconds: float | None = None
    transcribe_seconds: float | None = None
    total_seconds: float | None = None
    text_preview: str = ""
    error: str | None = None
    owner: str = ""

    def to_public(self) -> dict[str, Any]:
        data = asdict(self)
        data["input_exists"] = Path(self.input_path).is_file()
        data["output_exists"] = Path(self.output_path).is_file()
        return data


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=256)


class InitUploadRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=255)
    size_bytes: int = Field(default=0, ge=0)


class RenameUploadRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=255)


class ProbeRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048)


class DownloadEntry(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048)
    title: str = Field(default="", max_length=300)
    duration: float | None = Field(default=None, ge=0)


class DownloadRequest(BaseModel):
    url: str | None = Field(default=None, max_length=2048)
    entries: list[DownloadEntry] = Field(default_factory=list, max_length=200)


class CreateTasksRequest(BaseModel):
    upload_ids: list[str] = Field(default_factory=list)
    format: TaskFormat = "txt"
    timestamps: bool = False
    hotword: str = ""
    batch_size_s: int = Field(default=180, ge=30, le=600)


class RetranscribeRequest(BaseModel):
    format: TaskFormat = "txt"
    timestamps: bool = False
    hotword: str = ""
    batch_size_s: int = Field(default=180, ge=30, le=600)
