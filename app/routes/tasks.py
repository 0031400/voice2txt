from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse

from app.auth import Session, get_current_session, require_admin
from app.schemas import CreateTasksRequest, LocalTaskRequest, RetranscribeRequest

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.get("")
def list_tasks(request: Request, session: Session = Depends(get_current_session)):
    return {"tasks": request.app.state.manager.list_tasks(session.scope_owner)}


@router.post("")
def create_tasks(
    req: CreateTasksRequest,
    request: Request,
    session: Session = Depends(get_current_session),
):
    created = request.app.state.manager.create_tasks(
        req, session.username, is_admin=session.is_admin
    )
    return {"created": created, "count": len(created)}


@router.post("/local")
def create_local_tasks(
    req: LocalTaskRequest,
    request: Request,
    session: Session = Depends(require_admin),
):
    unified = CreateTasksRequest(
        local_paths=req.paths,
        output_dir=req.output_dir,
        format=req.format,
        timestamps=req.timestamps,
        hotword=req.hotword,
        batch_size_s=req.batch_size_s,
        recursive=req.recursive,
    )
    created = request.app.state.manager.create_tasks(
        unified, session.username, is_admin=True
    )
    return {"created": created, "count": len(created)}


@router.get("/{task_id}")
def get_task(task_id: str, request: Request, session: Session = Depends(get_current_session)):
    rec = request.app.state.manager.get_task(task_id, session.scope_owner)
    if not rec:
        raise HTTPException(status_code=404, detail="任务不存在")
    return rec.to_public()


@router.get("/{task_id}/result")
def get_task_result(
    task_id: str,
    request: Request,
    session: Session = Depends(get_current_session),
):
    rec = request.app.state.manager.get_task(task_id, session.scope_owner)
    if not rec:
        raise HTTPException(status_code=404, detail="任务不存在")
    out_path = Path(rec.output_path)
    if not out_path.is_file():
        raise HTTPException(status_code=404, detail="输出文件不存在或尚未生成")
    return {
        "id": rec.id,
        "format": rec.format,
        "output_path": str(out_path),
        "content": out_path.read_text(encoding="utf-8", errors="replace"),
    }


@router.get("/{task_id}/download")
def download_task_result(
    task_id: str,
    request: Request,
    session: Session = Depends(get_current_session),
):
    rec = request.app.state.manager.get_task(task_id, session.scope_owner)
    if not rec:
        raise HTTPException(status_code=404, detail="任务不存在")
    out_path = Path(rec.output_path)
    if not out_path.is_file():
        raise HTTPException(status_code=404, detail="输出文件不存在或尚未生成")
    return FileResponse(
        path=str(out_path),
        filename=out_path.name,
        media_type="text/plain; charset=utf-8",
    )


@router.post("/{task_id}/retranscribe")
def retranscribe_task(
    task_id: str,
    req: RetranscribeRequest,
    request: Request,
    session: Session = Depends(get_current_session),
):
    task = request.app.state.manager.retranscribe_task(task_id, req, session.scope_owner)
    return {"task": task}


@router.delete("/{task_id}")
def delete_task(task_id: str, request: Request, session: Session = Depends(get_current_session)):
    request.app.state.manager.delete_task(task_id, session.scope_owner)
    return {"ok": True}
