from __future__ import annotations

import asyncio
import threading
from dataclasses import dataclass
from typing import Any, Callable

from fastapi import WebSocket


@dataclass
class Connection:
    websocket: WebSocket
    username: str
    role: str


def _can_see(conn: Connection, owner: str) -> bool:
    if conn.role == "admin":
        return True
    return bool(owner) and conn.username == owner


class ConnectionManager:
    """WebSocket hub that only delivers events to their owner (and admins)."""

    def __init__(self) -> None:
        self._connections: dict[WebSocket, Connection] = {}
        self._lock = threading.Lock()
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect(self, websocket: WebSocket, username: str, role: str) -> None:
        await websocket.accept()
        with self._lock:
            self._connections[websocket] = Connection(websocket=websocket, username=username, role=role)

    def disconnect(self, websocket: WebSocket) -> None:
        with self._lock:
            self._connections.pop(websocket, None)

    def _snapshot(self) -> list[Connection]:
        with self._lock:
            return list(self._connections.values())

    async def _send_many(self, items: list[tuple[WebSocket, dict[str, Any]]]) -> None:
        stale: list[WebSocket] = []
        for ws, payload in items:
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        if stale:
            with self._lock:
                for ws in stale:
                    self._connections.pop(ws, None)

    def _schedule(self, coro) -> None:
        loop = self._loop
        if loop is None or not loop.is_running():
            coro.close()
            return
        try:
            asyncio.run_coroutine_threadsafe(coro, loop)
        except Exception:
            pass

    def send_task(self, task: dict[str, Any]) -> None:
        owner = task.get("owner", "")

        async def run() -> None:
            payload = {"type": "task_updated", "task": task}
            items = [
                (c.websocket, payload)
                for c in self._snapshot()
                if _can_see(c, owner)
            ]
            await self._send_many(items)

        self._schedule(run())

    def send_task_removed(self, task_id: str, owner: str) -> None:
        async def run() -> None:
            payload = {"type": "task_removed", "task_id": task_id}
            items = [
                (c.websocket, payload)
                for c in self._snapshot()
                if _can_see(c, owner)
            ]
            await self._send_many(items)

        self._schedule(run())

    def send_upload(self, upload: dict[str, Any]) -> None:
        owner = upload.get("owner", "")

        async def run() -> None:
            payload = {"type": "upload_updated", "upload": upload}
            items = [
                (c.websocket, payload)
                for c in self._snapshot()
                if _can_see(c, owner)
            ]
            await self._send_many(items)

        self._schedule(run())

    def send_upload_removed(self, upload_id: str, owner: str) -> None:
        async def run() -> None:
            payload = {"type": "upload_removed", "upload_id": upload_id}
            items = [
                (c.websocket, payload)
                for c in self._snapshot()
                if _can_see(c, owner)
            ]
            await self._send_many(items)

        self._schedule(run())

    def send_health(self, provider: Callable[[str | None], dict[str, Any]]) -> None:
        """Send each connection its own scoped health payload (admins get global counts)."""

        async def run() -> None:
            items = []
            for c in self._snapshot():
                owner = None if c.role == "admin" else c.username
                try:
                    health = provider(owner)
                except Exception:
                    continue
                items.append((c.websocket, {"type": "health_updated", "health": health}))
            await self._send_many(items)

        self._schedule(run())
