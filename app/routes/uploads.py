from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile

from app.auth import Session, get_current_session
from app.schemas import InitUploadRequest, RenameUploadRequest

router = APIRouter(prefix="/api/uploads", tags=["uploads"])


@router.get("")
def list_uploads(request: Request, session: Session = Depends(get_current_session)):
    return {"uploads": request.app.state.manager.list_uploads(session.scope_owner)}


@router.post("/init")
def init_upload(
    req: InitUploadRequest,
    request: Request,
    session: Session = Depends(get_current_session),
):
    rec = request.app.state.manager.init_upload(req.filename, req.size_bytes, session.username)
    return {"upload": rec.to_public()}


@router.put("/{upload_id}/content")
async def upload_binary_content(
    upload_id: str,
    request: Request,
    session: Session = Depends(get_current_session),
):
    manager = request.app.state.manager
    rec = manager.get_upload(upload_id, session.scope_owner)
    if not rec:
        raise HTTPException(status_code=404, detail="上传任务不存在，请先初始化上传")
    if rec.status != "uploading":
        raise HTTPException(status_code=409, detail="该上传已结束")

    target = Path(rec.stored_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    total_bytes = 0
    try:
        with target.open("wb") as fh:
            async for chunk in request.stream():
                if not chunk:
                    continue
                fh.write(chunk)
                total_bytes += len(chunk)
                manager.update_upload_progress(upload_id, total_bytes)
        if total_bytes == 0:
            raise RuntimeError("上传的文件内容为空")
        updated = manager.mark_upload_ready(upload_id, total_bytes)
        return {"upload": updated.to_public()}
    except Exception as exc:
        manager.mark_upload_failed(upload_id, str(exc))
        raise HTTPException(status_code=400, detail=f"上传失败: {exc}") from exc


@router.post("")
async def upload_multipart(
    request: Request,
    files: list[UploadFile] = File(...),
    session: Session = Depends(get_current_session),
):
    if not files:
        raise HTTPException(status_code=400, detail="请至少选择一个文件")
    manager = request.app.state.manager
    created = []
    for up in files:
        rec = manager.init_upload(up.filename or "audio.wav", up.size or 0, session.username)
        target = Path(rec.stored_path)
        total_bytes = 0
        try:
            with target.open("wb") as fh:
                while True:
                    chunk = await up.read(1024 * 1024)
                    if not chunk:
                        break
                    fh.write(chunk)
                    total_bytes += len(chunk)
                    manager.update_upload_progress(rec.id, total_bytes)
            await up.close()
            if total_bytes == 0:
                raise RuntimeError("上传的文件为空")
            updated = manager.mark_upload_ready(rec.id, total_bytes)
            created.append(updated.to_public())
        except Exception as exc:
            manager.mark_upload_failed(rec.id, str(exc))
            raise HTTPException(status_code=400, detail=f"上传失败: {exc}") from exc
    return {"uploads": created, "count": len(created)}


@router.post("/{upload_id}/rename")
def rename_upload(
    upload_id: str,
    req: RenameUploadRequest,
    request: Request,
    session: Session = Depends(get_current_session),
):
    rec = request.app.state.manager.rename_upload(upload_id, req.filename, session.scope_owner)
    return {"upload": rec.to_public()}


@router.delete("/{upload_id}")
def delete_upload(
    upload_id: str,
    request: Request,
    session: Session = Depends(get_current_session),
):
    request.app.state.manager.delete_upload(upload_id, session.scope_owner)
    return {"ok": True}
