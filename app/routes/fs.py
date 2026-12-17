from __future__ import annotations

import os
import string
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.auth import require_admin
from app.config import (
    BASE_DIR,
    DEFAULT_IN_DIR,
    DEFAULT_OUT_DIR,
    MEDIA_EXTENSIONS,
    clean_user_path,
)

router = APIRouter(
    prefix="/api/fs",
    tags=["filesystem"],
    dependencies=[Depends(require_admin)],
)


@router.get("/browse")
def browse_filesystem(path: str = Query(default="")) -> dict[str, Any]:
    shortcuts = [
        {"label": "默认输入目录 (in)", "path": str(DEFAULT_IN_DIR)},
        {"label": "默认输出目录 (out)", "path": str(DEFAULT_OUT_DIR)},
        {"label": "项目根目录", "path": str(BASE_DIR)},
    ]
    downloads_dir = Path.home() / "Downloads"
    if downloads_dir.is_dir():
        shortcuts.append({"label": "用户下载目录", "path": str(downloads_dir)})
    alt_dl = Path("D:/file/download")
    if alt_dl.is_dir():
        shortcuts.append({"label": "D:\\file\\download", "path": str(alt_dl)})

    cleaned = clean_user_path(path)
    if not cleaned:
        entries: list[dict[str, Any]] = []
        if os.name == "nt":
            for letter in string.ascii_uppercase:
                drive = Path(f"{letter}:\\")
                if drive.exists():
                    entries.append(
                        {
                            "name": f"{letter}:\\",
                            "path": str(drive),
                            "is_dir": True,
                            "is_media": False,
                            "size_bytes": None,
                        }
                    )
        else:
            entries.append(
                {
                    "name": "/",
                    "path": "/",
                    "is_dir": True,
                    "is_media": False,
                    "size_bytes": None,
                }
            )
        return {
            "current_path": "",
            "parent_path": "",
            "shortcuts": shortcuts,
            "entries": entries,
        }

    target = Path(cleaned).expanduser()
    if not target.exists() or not target.is_dir():
        raise HTTPException(status_code=400, detail=f"目录不存在: {cleaned}")

    dirs: list[dict[str, Any]] = []
    files: list[dict[str, Any]] = []
    try:
        for child in target.iterdir():
            try:
                if child.is_dir():
                    dirs.append(
                        {
                            "name": child.name,
                            "path": str(child),
                            "is_dir": True,
                            "is_media": False,
                            "size_bytes": None,
                        }
                    )
                elif child.is_file():
                    ext = child.suffix.lower()
                    if ext in MEDIA_EXTENSIONS:
                        files.append(
                            {
                                "name": child.name,
                                "path": str(child),
                                "is_dir": False,
                                "is_media": True,
                                "size_bytes": child.stat().st_size,
                            }
                        )
            except PermissionError:
                continue
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=f"无权访问目录: {target}") from exc

    dirs.sort(key=lambda x: x["name"].lower())
    files.sort(key=lambda x: x["name"].lower())
    parent = str(target.parent) if target.parent != target else ""

    return {
        "current_path": str(target),
        "parent_path": parent,
        "shortcuts": shortcuts,
        "entries": dirs + files,
    }
