from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from app.auth import Session, get_current_session
from app.schemas import DownloadRequest

router = APIRouter(prefix="/api/downloads", tags=["downloads"])


@router.post("")
def create_download(
    req: DownloadRequest,
    request: Request,
    session: Session = Depends(get_current_session),
):
    rec = request.app.state.manager.start_download(req.url, session.username)
    return {"upload": rec.to_public()}
