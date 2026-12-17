from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request

from app.auth import AuthManager, Session, extract_token, get_current_session
from app.schemas import LoginRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login")
def login(req: LoginRequest, request: Request) -> dict:
    auth: AuthManager = request.app.state.auth
    token = auth.login(req.username, req.password)
    session = auth.get_session(token) if token else None
    if not token or not session:
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    return {"token": token, "user": session.to_public()}


@router.post("/logout")
def logout(request: Request, _session: Session = Depends(get_current_session)) -> dict[str, bool]:
    token = extract_token(request)
    if token:
        request.app.state.auth.logout(token)
    return {"ok": True}


@router.get("/me")
def me(session: Session = Depends(get_current_session)) -> dict:
    return {"user": session.to_public()}
