from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request

from app.auth import Session, get_current_session
from app.schemas import DownloadRequest, ProbeRequest

router = APIRouter(prefix="/api/downloads", tags=["downloads"])


@router.post("/probe")
def probe_download(
    req: ProbeRequest,
    request: Request,
    _session: Session = Depends(get_current_session),
):
    """Parse a video / multi-part / playlist URL and return selectable entries."""
    return request.app.state.manager.probe_download(req.url)


@router.post("")
def create_download(
    req: DownloadRequest,
    request: Request,
    session: Session = Depends(get_current_session),
):
    manager = request.app.state.manager
    if req.entries:
        created = manager.start_downloads([e.model_dump() for e in req.entries], session.username)
        uploads = [r.to_public() for r in created]
        return {"uploads": uploads, "upload": uploads[0], "count": len(uploads)}
    if req.url:
        rec = manager.start_download(req.url, session.username)
        pub = rec.to_public()
        return {"uploads": [pub], "upload": pub, "count": 1}
    raise HTTPException(status_code=400, detail="请提供视频链接或选择要下载的视频")
