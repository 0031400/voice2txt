from __future__ import annotations

from fastapi import APIRouter, Request

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
def get_health(request: Request):
    return request.app.state.manager.get_health()
