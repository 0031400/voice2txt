from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.config import FRONTEND_DIST_DIR
from app.manager import ServiceManager
from app.routes.fs import router as fs_router
from app.routes.health import router as health_router
from app.routes.tasks import router as tasks_router
from app.routes.uploads import router as uploads_router
from app.ws import ConnectionManager


def create_app(engine_cfg: dict[str, Any] | None = None) -> FastAPI:
    cfg = engine_cfg or {
        "device": os.environ.get("VOICE2TXT_DEVICE", "auto"),
        "ncpu": int(os.environ.get("VOICE2TXT_NCPU", "0")) or (os.cpu_count() or 4),
        "check_remote": os.environ.get("VOICE2TXT_CHECK_REMOTE", "0") == "1",
        "offline": os.environ.get("VOICE2TXT_OFFLINE", "0") == "1",
    }

    ws_manager = ConnectionManager()
    manager = ServiceManager(cfg, ws_manager)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        ws_manager.set_loop(asyncio.get_running_loop())
        manager.start()
        try:
            yield
        finally:
            manager.stop()

    app = FastAPI(title="Voice2Txt Local Service", lifespan=lifespan)
    app.state.manager = manager
    app.state.ws_manager = ws_manager

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health_router)
    app.include_router(uploads_router)
    app.include_router(tasks_router)
    app.include_router(fs_router)

    @app.websocket("/ws")
    async def websocket_endpoint(websocket: WebSocket) -> None:
        await ws_manager.connect(websocket)
        try:
            await websocket.send_json(
                {
                    "type": "snapshot",
                    "health": manager.get_health(),
                    "uploads": manager.list_uploads(),
                    "tasks": manager.list_tasks(),
                }
            )
            while True:
                msg = await websocket.receive_text()
                if msg == "ping":
                    await websocket.send_json({"type": "pong"})
        except WebSocketDisconnect:
            ws_manager.disconnect(websocket)
        except Exception:
            ws_manager.disconnect(websocket)

    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404, detail="Not Found")
        if FRONTEND_DIST_DIR.is_dir():
            candidate = (FRONTEND_DIST_DIR / full_path).resolve()
            if (
                full_path
                and candidate.is_file()
                and FRONTEND_DIST_DIR.resolve() in candidate.parents
            ):
                return FileResponse(str(candidate))
            index_file = FRONTEND_DIST_DIR / "index.html"
            if index_file.is_file():
                return FileResponse(str(index_file))
        return HTMLResponse(
            content=(
                "<h2>Voice2Txt 后端服务已启动</h2>"
                "<p>前端尚未构建，请先在 <code>frontend</code> 目录运行 "
                "<code>yarn build</code>，或使用 <code>yarn dev</code> 访问开发服务器。</p>"
            ),
            status_code=200,
        )

    return app
