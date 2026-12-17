from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from app.auth import Session, get_current_session

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
def get_health(request: Request, session: Session = Depends(get_current_session)):
    return request.app.state.manager.get_health(session.scope_owner)
