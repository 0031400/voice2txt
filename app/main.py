from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.auth import AuthManager
from app.config import FRONTEND_DIST_DIR, UserConfig
from app.manager import ServiceManager
from app.routes.auth import router as auth_router
from app.routes.downloads import router as downloads_router
from app.routes.health import router as health_router
from app.routes.tasks import router as tasks_router
from app.routes.uploads import router as uploads_router
from app.ws import ConnectionManager


def create_app(cfg: dict[str, Any], users: list[UserConfig]) -> FastAPI:
    """Create the FastAPI app. `cfg` provides device/check_remote/offline; `users` are login accounts."""
    auth = AuthManager(users)
    ws_manager = ConnectionManager()
    manager = ServiceManager(cfg, ws_manager)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        ws_manager.set_loop(asyncio.get_running_loop())
        manager.start()
        try:
            yield
        finally:
            print("[voice2txt-server] HTTP 已停止接收新连接，开始优雅停止...", flush=True)
            manager.stop()

    app = FastAPI(title="Voice2Txt Local Service", lifespan=lifespan)
    app.state.auth = auth
    app.state.manager = manager
    app.state.ws_manager = ws_manager

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth_router)
    app.include_router(health_router)
    app.include_router(uploads_router)
    app.include_router(downloads_router)
    app.include_router(tasks_router)

    @app.websocket("/ws")
    async def websocket_endpoint(websocket: WebSocket) -> None:
        token = websocket.query_params.get("token")
        session = auth.get_session(token)
        if not session:
            await websocket.accept()
            await websocket.close(code=4401)
            return

        await ws_manager.connect(websocket, session.username, session.role)
        try:
            scope = session.scope_owner
            await websocket.send_json(
                {
                    "type": "snapshot",
                    "user": session.to_public(),
                    "health": manager.get_health(scope),
                    "uploads": manager.list_uploads(scope),
                    "tasks": manager.list_tasks(scope),
                }
            )
            while True:
                msg = await websocket.receive_text()
                if msg == "ping":
                    if not auth.get_session(token):
                        await websocket.close(code=4401)
                        return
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
