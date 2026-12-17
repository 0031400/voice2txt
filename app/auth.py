from __future__ import annotations

import secrets
import threading
import time
from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException, Request, status

from app.config import UserConfig

JWT_ALGORITHM = "HS256"
SESSION_TTL_SECONDS = 24 * 3600


@dataclass
class Session:
    username: str
    role: str  # "admin" | "user"
    created_at: float
    last_seen: float
    jti: str = ""

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"

    @property
    def scope_owner(self) -> str | None:
        """None means unrestricted (admin); otherwise restrict to this username."""
        return None if self.is_admin else self.username

    def to_public(self) -> dict[str, str]:
        return {"username": self.username, "role": self.role}


class AuthManager:
    """Issues HS256 JWT tokens.

    The signing secret is randomly generated in memory on every process start, so
    all previously issued tokens become invalid as soon as the service restarts.
    """

    def __init__(self, users: list[UserConfig]) -> None:
        self._users: dict[str, UserConfig] = {u.username: u for u in users}
        self._secret = secrets.token_urlsafe(48)
        self._revoked: dict[str, float] = {}  # jti -> exp timestamp (for logout)
        self._lock = threading.Lock()

    def get_user(self, username: str) -> UserConfig | None:
        return self._users.get(username)

    def login(self, username: str, password: str) -> str | None:
        user = self._users.get(username.strip())
        if not user:
            return None
        if not secrets.compare_digest(password.encode("utf-8"), user.password.encode("utf-8")):
            return None
        now = int(time.time())
        payload = {
            "sub": user.username,
            "role": user.type,
            "jti": secrets.token_hex(12),
            "iat": now,
            "exp": now + SESSION_TTL_SECONDS,
        }
        return jwt.encode(payload, self._secret, algorithm=JWT_ALGORITHM)

    def logout(self, token: str | None) -> None:
        if not token:
            return
        try:
            payload = jwt.decode(token, self._secret, algorithms=[JWT_ALGORITHM])
        except jwt.PyJWTError:
            return
        jti = payload.get("jti")
        exp = payload.get("exp", time.time() + SESSION_TTL_SECONDS)
        if not isinstance(jti, str):
            return
        with self._lock:
            self._prune_locked()
            self._revoked[jti] = float(exp)

    def get_session(self, token: str | None) -> Session | None:
        if not token:
            return None
        try:
            payload = jwt.decode(
                token,
                self._secret,
                algorithms=[JWT_ALGORITHM],
                options={"require": ["exp", "iat", "sub"]},
            )
        except jwt.PyJWTError:
            return None

        username = payload.get("sub")
        user = self._users.get(username) if isinstance(username, str) else None
        if not user:
            return None
        jti = payload.get("jti") if isinstance(payload.get("jti"), str) else ""
        if jti:
            with self._lock:
                self._prune_locked()
                if jti in self._revoked:
                    return None
        # Role is taken from the current config entry so permissions stay in sync with config.
        return Session(
            username=user.username,
            role=user.type,
            created_at=float(payload.get("iat", 0)),
            last_seen=time.time(),
            jti=jti,
        )

    def _prune_locked(self) -> None:
        now = time.time()
        expired = [jti for jti, exp in self._revoked.items() if exp <= now]
        for jti in expired:
            self._revoked.pop(jti, None)


def extract_token(request: Request) -> str | None:
    """Accept `Authorization: Bearer <token>` or `?token=<token>` (for download links)."""
    header = request.headers.get("authorization") or ""
    if header.lower().startswith("bearer "):
        token = header[7:].strip()
        if token:
            return token
    token = request.query_params.get("token")
    return token or None


def get_current_session(request: Request) -> Session:
    auth: AuthManager = request.app.state.auth
    session = auth.get_session(extract_token(request))
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="未登录或登录已过期，请重新登录",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return session


def require_admin(session: Session = Depends(get_current_session)) -> Session:
    if not session.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="仅管理员账号可执行此操作")
    return session
