from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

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


_ALLOWED_SERVER_CONFIG_KEYS = {"host", "port", "device", "ncpu", "offline", "check_remote", "users"}
_ALLOWED_USER_KEYS = {"username", "password", "type"}
_USER_TYPES = {"admin", "user"}


@dataclass
class UserConfig:
    username: str
    password: str
    type: str = "user"


@dataclass
class ServerConfig:
    host: str = "127.0.0.1"
    port: int = 8000
    device: str = "auto"
    ncpu: int = 4
    offline: bool = False
    check_remote: bool = False
    users: list[UserConfig] = field(default_factory=list)

    def engine_cfg(self) -> dict[str, Any]:
        return {
            "device": self.device,
            "ncpu": self.ncpu,
            "check_remote": self.check_remote,
            "offline": self.offline,
        }


def _config_bool(value: Any, key: str) -> bool:
    if not isinstance(value, bool):
        raise ValueError(f"配置项 '{key}' 必须是布尔值 (true/false)")
    return value


def _parse_users(raw: Any) -> list[UserConfig]:
    if not isinstance(raw, list) or not raw:
        raise ValueError("配置项 'users' 必须是非空数组，例如 [{\"username\": \"admin\", \"password\": \"...\", \"type\": \"admin\"}]")
    users: list[UserConfig] = []
    seen: set[str] = set()
    for idx, item in enumerate(raw):
        if not isinstance(item, dict):
            raise ValueError(f"users[{idx}] 必须是对象")
        unknown = sorted(set(item) - _ALLOWED_USER_KEYS)
        if unknown:
            raise ValueError(
                f"users[{idx}] 含未知字段: {', '.join(unknown)}（允许: {', '.join(sorted(_ALLOWED_USER_KEYS))}）"
            )
        username = item.get("username")
        password = item.get("password")
        user_type = item.get("type", "user")
        if not isinstance(username, str) or not username.strip():
            raise ValueError(f"users[{idx}].username 必须是非空字符串")
        username = username.strip()
        if len(username) > 32 or username in {".", ".."} or any(c in username for c in '/\\:*?"<>|') or any(c.isspace() for c in username):
            raise ValueError(
                f"users[{idx}].username 含非法字符或过长（不能含空格及 / \\ : * ? \" < > |，最长 32 字符）"
            )
        if username in seen:
            raise ValueError(f"users 中用户名重复: {username}")
        if not isinstance(password, str) or password == "":
            raise ValueError(f"users[{idx}].password 必须是非空字符串")
        if user_type not in _USER_TYPES:
            raise ValueError(f"users[{idx}].type 必须是 admin 或 user")
        seen.add(username)
        users.append(UserConfig(username=username, password=password, type=user_type))
    if not any(u.type == "admin" for u in users):
        raise ValueError("配置项 'users' 中至少需要一个 type 为 admin 的账号")
    return users


def parse_server_config(data: Any) -> ServerConfig:
    if not isinstance(data, dict):
        raise ValueError("配置文件顶层必须是对象/表结构")

    unknown = sorted(set(data) - _ALLOWED_SERVER_CONFIG_KEYS)
    if unknown:
        raise ValueError(
            f"未知配置项: {', '.join(unknown)}"
            f"（允许: {', '.join(sorted(_ALLOWED_SERVER_CONFIG_KEYS))}）"
        )

    host = data.get("host", "127.0.0.1")
    if not isinstance(host, str) or not host.strip():
        raise ValueError("配置项 'host' 必须是非空字符串")

    port = data.get("port", 8000)
    if isinstance(port, bool) or not isinstance(port, int) or not (1 <= port <= 65535):
        raise ValueError("配置项 'port' 必须是 1-65535 的整数")

    device = data.get("device", "auto")
    if not isinstance(device, str) or not device.strip():
        raise ValueError("配置项 'device' 必须是非空字符串，例如 auto / cpu / cuda:0")

    ncpu = data.get("ncpu", 4)
    if isinstance(ncpu, bool) or not isinstance(ncpu, int) or ncpu < 1:
        raise ValueError("配置项 'ncpu' 必须是 >= 1 的整数")

    offline = _config_bool(data.get("offline", False), "offline")
    check_remote = _config_bool(data.get("check_remote", False), "check_remote")
    if offline and check_remote:
        raise ValueError("配置项 'offline' 与 'check_remote' 不能同时为 true")

    if "users" not in data:
        raise ValueError("配置缺少 'users'，至少需要配置一个账号")
    users = _parse_users(data["users"])

    return ServerConfig(
        host=host.strip(),
        port=port,
        device=device.strip(),
        ncpu=ncpu,
        offline=offline,
        check_remote=check_remote,
        users=users,
    )


def load_server_config(path: Path) -> ServerConfig:
    path = path.expanduser()
    if not path.is_file():
        raise FileNotFoundError(f"配置文件不存在: {path}")
    try:
        if path.suffix.lower() == ".toml":
            import tomllib

            with path.open("rb") as fh:
                data = tomllib.load(fh)
        else:
            data = json.loads(path.read_text(encoding="utf-8-sig"))
    except ValueError as exc:
        raise ValueError(f"配置文件解析失败 ({path}): {exc}") from exc
    return parse_server_config(data)
