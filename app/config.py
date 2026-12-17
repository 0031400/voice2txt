from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_IN_DIR = BASE_DIR / "in"
DEFAULT_OUT_DIR = BASE_DIR / "out"
TMP_DIR = BASE_DIR / "tmp"
UPLOAD_DIR = TMP_DIR / "uploads"
TASKS_DB_PATH = TMP_DIR / "tasks.json"
UPLOADS_DB_PATH = TMP_DIR / "uploads.json"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"

MEDIA_EXTENSIONS = {
    ".mp4",
    ".mkv",
    ".mov",
    ".avi",
    ".flv",
    ".wmv",
    ".webm",
    ".m4v",
    ".ts",
    ".m4a",
    ".mp3",
    ".wav",
    ".flac",
    ".aac",
    ".ogg",
    ".opus",
    ".wma",
    ".amr",
}


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def clean_user_path(raw: str) -> str:
    cleaned = raw.strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ('"', "'"):
        cleaned = cleaned[1:-1].strip()
    return cleaned


def sanitize_filename(name: str) -> str:
    base = Path(name).name.strip() or "audio"
    base = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", base)
    return base[:180]
