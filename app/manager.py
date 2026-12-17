from __future__ import annotations

import gc
import json
import os
import queue
import re
import shutil
import threading
import time
import urllib.parse
import uuid
from dataclasses import asdict
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from app.config import (
    BASE_DIR,
    DEFAULT_IN_DIR,
    DEFAULT_OUT_DIR,
    TASKS_DB_PATH,
    TMP_DIR,
    UPLOAD_DIR,
    UPLOADS_DB_PATH,
    now_iso,
    sanitize_filename,
)
from app.engine import (
    ParaformerEngine,
    TranscribeCancelled,
    probe_media_duration,
    unique_output_path,
)
from app.schemas import (
    CreateTasksRequest,
    RetranscribeRequest,
    TaskRecord,
    UploadRecord,
)
from app.ws import ConnectionManager

_SAFE_EXT_RE = re.compile(r"^\.[A-Za-z0-9]{1,8}$")


def _owned(rec_owner: str, scope: str | None) -> bool:
    """scope=None means unrestricted (admin); otherwise only records of that user are visible."""
    return scope is None or rec_owner == scope


def _safe_ext(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    return ext if _SAFE_EXT_RE.match(ext) else ""


def user_inbox_dir(username: str) -> Path:
    """Per-user upload directory: in/<username>/."""
    return DEFAULT_IN_DIR / username


def user_out_dir(username: str) -> Path:
    """Per-user output directory: out/<username>/."""
    return DEFAULT_OUT_DIR / username


class _DownloadStopped(Exception):
    """Raised from a yt-dlp progress hook when the service is shutting down."""


class ServiceManager:
    def __init__(self, engine_cfg: dict[str, Any], ws_manager: ConnectionManager) -> None:
        self.engine_cfg = engine_cfg
        self.ws = ws_manager
        self.engine: ParaformerEngine | None = None
        self.model_status: str = "loading"  # "loading" | "ready" | "error"
        self.model_error: str | None = None
        self.lock = threading.RLock()

        self.uploads: dict[str, UploadRecord] = {}
        self.upload_order: list[str] = []
        self._upload_last_push: dict[str, tuple[float, int]] = {}
        self._upload_activity: dict[str, float] = {}

        self.tasks: dict[str, TaskRecord] = {}
        self.task_order: list[str] = []
        self._pending_requeue: list[str] = []
        self.work_queue: queue.Queue[str] = queue.Queue()
        self.cancelled_ids: set[str] = set()
        self.cancel_requested: set[str] = set()
        self.active_task_id: str | None = None

        self.download_queue: queue.Queue[str] = queue.Queue()
        self._download_jobs: dict[str, str] = {}

        self._stop_event = threading.Event()
        self._worker: threading.Thread | None = None
        self._reaper: threading.Thread | None = None
        self._download_worker: threading.Thread | None = None
        self._loader: threading.Thread | None = None

        DEFAULT_IN_DIR.mkdir(parents=True, exist_ok=True)
        DEFAULT_OUT_DIR.mkdir(parents=True, exist_ok=True)
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        self._load_history()

    def start(self) -> None:
        """Start background workers and return immediately so HTTP can serve while the model loads."""
        self._reaper = threading.Thread(target=self._reaper_loop, daemon=True, name="v2t-reaper")
        self._reaper.start()
        self._download_worker = threading.Thread(
            target=self._download_worker_loop, daemon=True, name="v2t-downloader"
        )
        self._download_worker.start()
        if self._pending_requeue:
            with self.lock:
                pending = list(self._pending_requeue)
                self._pending_requeue.clear()
                self._save_tasks_locked()
            # Queued tasks wait in the queue until the transcriber worker starts (after model load).
            for tid in pending:
                self.work_queue.put(tid)
        self._loader = threading.Thread(target=self._load_engine, daemon=True, name="v2t-loader")
        self._loader.start()
        self._broadcast_health()

    def _load_engine(self) -> None:
        print(
            f"[voice2txt-server] 正在后台加载 Paraformer-zh 模型 "
            f"(device={self.engine_cfg['device']})...",
            flush=True,
        )
        try:
            engine = ParaformerEngine(
                device=self.engine_cfg["device"],
                use_vad=True,
                use_punc=True,
                check_remote=self.engine_cfg["check_remote"],
                offline=self.engine_cfg["offline"],
            )
        except Exception as exc:
            msg = " ".join(str(exc).split())[:500] or exc.__class__.__name__
            with self.lock:
                self.model_status = "error"
                self.model_error = msg
            print(f"[voice2txt-server] 模型加载失败: {msg}", flush=True)
            self._broadcast_health()
            return

        with self.lock:
            self.engine = engine
            self.model_status = "ready"
            self.model_error = None
        print(
            f"[voice2txt-server] 模型加载完成，耗时 {engine.load_seconds:.2f}s "
            f"(device={engine.device}, ncpu={engine.ncpu})。",
            flush=True,
        )
        self._worker = threading.Thread(target=self._worker_loop, daemon=True, name="v2t-worker")
        self._worker.start()
        self._broadcast_health()

    def _ensure_model_available(self) -> None:
        if self.model_status == "error":
            raise HTTPException(
                status_code=503,
                detail=f"模型加载失败，无法继续任务: {self.model_error or '未知错误'}",
            )

    def stop(self) -> None:
        """Graceful shutdown: HTTP is already stopped; stop workers in order, then release the model."""
        if self._stop_event.is_set():
            return
        print("[voice2txt-server] 正在停止后台任务（上传清理 / 下载 / 转写）...", flush=True)
        self._stop_event.set()

        with self.lock:
            active = self.active_task_id
            if active:
                # Interrupt the running task; _finish_cancelled_task() will put it back to queued.
                self.cancel_requested.add(active)

        # 1) upload reaper thread
        if self._reaper and self._reaper.is_alive():
            self._reaper.join(timeout=3)

        # 2) download worker: in-flight downloads abort at the next yt-dlp progress callback
        self.download_queue.put("__STOP__")
        if self._download_worker and self._download_worker.is_alive():
            self._download_worker.join(timeout=10)
            if self._download_worker.is_alive():
                print("[voice2txt-server] 下载线程未在超时内退出，将由进程退出终止", flush=True)

        # 3) transcription worker: running task is requeued so it resumes on next startup
        self.work_queue.put("__STOP__")
        if self._worker and self._worker.is_alive():
            self._worker.join(timeout=20)
            if self._worker.is_alive():
                print(
                    "[voice2txt-server] 转写线程未在超时内退出，跳过模型释放（进程退出时由系统回收）",
                    flush=True,
                )
                return

        # 4) release the model last
        self._unload_engine()
        print("[voice2txt-server] 后台任务与模型已停止，服务关闭完成", flush=True)

    def _unload_engine(self) -> None:
        with self.lock:
            engine = self.engine
            self.engine = None
            if engine is not None:
                self.model_status = "stopped"
        if engine is None:
            return
        try:
            del engine
        except Exception:
            pass
        gc.collect()
        try:
            import torch

            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass
        print("[voice2txt-server] 模型已卸载释放", flush=True)

    def _reaper_loop(self) -> None:
        """Mark uploads whose client vanished mid-upload as failed."""
        timeout = 90.0
        while not self._stop_event.wait(5.0):
            now = time.monotonic()
            stale_ids: list[str] = []
            with self.lock:
                for uid, rec in self.uploads.items():
                    if rec.status != "uploading":
                        self._upload_activity.pop(uid, None)
                        continue
                    last = self._upload_activity.get(uid)
                    if last is None:
                        self._upload_activity[uid] = now
                    elif now - last > timeout:
                        stale_ids.append(uid)
            for uid in stale_ids:
                self.mark_upload_failed(uid, "上传超时或客户端连接中断")

    def _load_history(self) -> None:
        if UPLOADS_DB_PATH.is_file():
            try:
                raw = json.loads(UPLOADS_DB_PATH.read_text(encoding="utf-8"))
                if isinstance(raw, list):
                    for item in raw:
                        rec = UploadRecord(**item)
                        if rec.status == "uploading":
                            rec.status = "failed"
                            rec.error = "服务重启，上传已中断"
                            rec.finished_at = now_iso()
                        elif rec.status == "downloading":
                            rec.status = "failed"
                            rec.error = "服务重启，下载已中断"
                            rec.finished_at = now_iso()
                        self.uploads[rec.id] = rec
                        self.upload_order.append(rec.id)
            except Exception:
                pass

        if TASKS_DB_PATH.is_file():
            try:
                raw = json.loads(TASKS_DB_PATH.read_text(encoding="utf-8"))
                if isinstance(raw, list):
                    for item in raw:
                        rec = TaskRecord(**item)
                        if rec.status == "waiting_upload":
                            up = self.uploads.get(rec.upload_id or "")
                            if up and up.status == "ready":
                                rec.status = "queued"
                                rec.stage_message = "服务重启后重新排队..."
                                self._pending_requeue.append(rec.id)
                            else:
                                rec.status = "failed"
                                rec.stage_message = "服务重启，上传任务已中断"
                                rec.error = "上传未完成或已中断"
                                rec.finished_at = now_iso()
                        elif rec.status == "queued":
                            rec.stage_message = "服务重启后重新排队..."
                            self._pending_requeue.append(rec.id)
                        elif rec.status in {"extracting", "transcribing"}:
                            rec.status = "failed"
                            rec.stage_message = "服务重启，任务已中断"
                            rec.error = "服务重启前任务未完成"
                            rec.finished_at = now_iso()
                        self.tasks[rec.id] = rec
                        self.task_order.append(rec.id)
            except Exception:
                pass

    def _save_uploads_locked(self) -> None:
        TMP_DIR.mkdir(parents=True, exist_ok=True)
        payload = [asdict(self.uploads[uid]) for uid in self.upload_order if uid in self.uploads]
        tmp_file = UPLOADS_DB_PATH.with_suffix(".tmp")
        tmp_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp_file.replace(UPLOADS_DB_PATH)

    def _save_tasks_locked(self) -> None:
        TMP_DIR.mkdir(parents=True, exist_ok=True)
        payload = [asdict(self.tasks[tid]) for tid in self.task_order if tid in self.tasks]
        tmp_file = TASKS_DB_PATH.with_suffix(".tmp")
        tmp_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp_file.replace(TASKS_DB_PATH)

    def get_health(self, scope: str | None = None) -> dict[str, Any]:
        with self.lock:
            engine = self.engine
            model_status = self.model_status
            model_error = self.model_error
            tasks = [t for t in self.tasks.values() if _owned(t.owner, scope)]
            uploads = [u for u in self.uploads.values() if _owned(u.owner, scope)]
            queued_count = sum(1 for t in tasks if t.status in {"queued", "waiting_upload"})
            running_count = sum(1 for t in tasks if t.status in {"extracting", "transcribing"})
            uploading_count = sum(1 for u in uploads if u.status == "uploading")
            downloading_count = sum(1 for u in uploads if u.status == "downloading")
            active_id = self.active_task_id
            if scope is not None and active_id is not None:
                active_task = self.tasks.get(active_id)
                if not active_task or active_task.owner != scope:
                    active_id = None
        return {
            "status": "ok",
            "ready": engine is not None and model_status == "ready",
            "model_status": model_status,
            "model_error": model_error,
            "device": engine.device if engine else self.engine_cfg["device"],
            "ncpu": engine.ncpu if engine else max(1, os.cpu_count() or 1),
            "model_load_seconds": engine.load_seconds if engine else None,
            "models": ["paraformer-zh", "fsmn-vad", "ct-punc"],
            "queued_count": queued_count,
            "running_count": running_count,
            "uploading_count": uploading_count,
            "downloading_count": downloading_count,
            "active_task_id": active_id,
            "base_dir": str(BASE_DIR),
            "default_in_dir": str(DEFAULT_IN_DIR),
            "default_out_dir": str(DEFAULT_OUT_DIR),
        }

    def _broadcast_health(self) -> None:
        self.ws.send_health(self.get_health)

    # ------------------------------------------------------------------ uploads
    def list_uploads(self, scope: str | None = None) -> list[dict[str, Any]]:
        with self.lock:
            return [
                self.uploads[uid].to_public()
                for uid in reversed(self.upload_order)
                if uid in self.uploads and _owned(self.uploads[uid].owner, scope)
            ]

    def get_upload(self, upload_id: str, scope: str | None = None) -> UploadRecord | None:
        with self.lock:
            rec = self.uploads.get(upload_id)
            if rec is None or not _owned(rec.owner, scope):
                return None
            return rec

    def init_upload(self, filename: str, size_bytes: int, owner: str) -> UploadRecord:
        upload_id = uuid.uuid4().hex[:12]
        safe_name = sanitize_filename(filename)
        ext = _safe_ext(safe_name)
        inbox = user_inbox_dir(owner)
        inbox.mkdir(parents=True, exist_ok=True)
        # Physical file is always named <uuid>.<ext> (standard dashed UUID, e.g. 3d0d33a6-319b-40f0-91a0-a0bf4bda278b.mp4).
        stored_path = inbox / f"{uuid.uuid4()}{ext}"
        rec = UploadRecord(
            id=upload_id,
            filename=safe_name,
            stored_path=str(stored_path),
            status="uploading",
            file_size_bytes=max(0, size_bytes),
            uploaded_bytes=0,
            progress_percent=0,
            created_at=now_iso(),
            owner=owner,
        )
        with self.lock:
            self.uploads[upload_id] = rec
            self.upload_order.append(upload_id)
            self._upload_last_push[upload_id] = (time.monotonic(), 0)
            self._upload_activity[upload_id] = time.monotonic()
            self._save_uploads_locked()
        self.ws.send_upload(rec.to_public())
        self._broadcast_health()
        return rec

    def rename_upload(
        self,
        upload_id: str,
        new_filename: str,
        scope: str | None = None,
    ) -> UploadRecord:
        raw = new_filename.strip()
        if not raw:
            raise HTTPException(status_code=400, detail="文件名不能为空")
        cleaned = sanitize_filename(raw)
        with self.lock:
            rec = self.uploads.get(upload_id)
            if not rec or not _owned(rec.owner, scope):
                raise HTTPException(status_code=404, detail="上传文件不存在")
            if rec.status in {"uploading", "downloading"}:
                raise HTTPException(status_code=409, detail="文件正在上传或下载中，无法重命名")
            old_ext = Path(rec.filename).suffix
            if old_ext and not Path(cleaned).suffix:
                cleaned = f"{cleaned}{old_ext}"
            if len(cleaned) > 180:
                raise HTTPException(status_code=400, detail="文件名过长（最多 180 字符）")
            rec.filename = cleaned
            self._save_uploads_locked()
            pub = rec.to_public()
        self.ws.send_upload(pub)
        return rec

    # ------------------------------------------------------------------ downloads (yt-dlp)
    @staticmethod
    def _validate_download_url(url: str) -> str:
        cleaned = url.strip()
        parsed = urllib.parse.urlparse(cleaned)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise HTTPException(status_code=400, detail="请输入有效的 http/https 视频链接")
        return cleaned

    @staticmethod
    def _short_ytdlp_error(exc: Exception) -> str:
        msg = " ".join(str(exc).replace("ERROR: ", "").split())
        return msg[:300] or exc.__class__.__name__

    @staticmethod
    def _clean_entry_title(title: str, playlist_title: str) -> str:
        """Bilibili multi-P entries look like '<playlist title> p01 <part title>'; strip the prefix."""
        t = " ".join(str(title or "").split())
        pt = " ".join(str(playlist_title or "").split())
        if pt and t.startswith(pt):
            rest = t[len(pt):].strip()
            rest = re.sub(r"^p\d+\s+", "", rest)
            if rest:
                return rest
        return t or "video"

    @staticmethod
    def _strip_part_prefix(title: str) -> str:
        """Single-URL extraction of a multi-P bilibili video yields '<series> pNN <part>'; keep the part title."""
        t = " ".join(str(title or "").split())
        m = re.match(r"^.*?\s+p\d+\s+(.+)$", t)
        if m and m.group(1).strip():
            return m.group(1).strip()
        return t or "video"

    @staticmethod
    def _fetch_bilibili_pages(bvid: str) -> tuple[list[dict[str, Any]], str | None]:
        """Fetch multi-P page list (part title + duration) from Bilibili's public view API."""
        import urllib.request

        try:
            api = f"https://api.bilibili.com/x/web-interface/view?bvid={urllib.parse.quote(bvid)}"
            req = urllib.request.Request(
                api,
                headers={
                    "User-Agent": (
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                        "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
                    ),
                    "Referer": "https://www.bilibili.com/",
                },
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            if payload.get("code") != 0:
                return [], None
            data = payload.get("data") or {}
            pages = [p for p in (data.get("pages") or []) if isinstance(p, dict)]
            uploader = (data.get("owner") or {}).get("name")
            return pages, str(uploader) if uploader else None
        except Exception:
            return [], None

    @staticmethod
    def _download_filename(title: str) -> str:
        base = sanitize_filename(title)
        if base.lower().endswith(".m4a"):
            base = base[:-4]
        filename = f"{base}.m4a"
        if len(filename) > 180:
            filename = f"{base[:170]}.m4a"
        return filename

    def probe_download(self, url: str) -> dict[str, Any]:
        """Parse a video/playlist URL and return selectable entries without downloading."""
        from yt_dlp import YoutubeDL

        cleaned = self._validate_download_url(url)
        opts = {
            "quiet": True,
            "no_warnings": True,
            "noprogress": True,
            "skip_download": True,
            "socket_timeout": 30,
            # Flat extraction keeps playlist probing fast: a 100+ part Bilibili video would
            # otherwise be fully resolved page by page (minutes / rate-limited).
            "extract_flat": True,
        }
        try:
            with YoutubeDL(opts) as ydl:
                info = ydl.extract_info(cleaned, download=False)
        except Exception as exc:
            raise HTTPException(
                status_code=400, detail=f"解析视频链接失败: {self._short_ytdlp_error(exc)}"
            ) from exc
        if not isinstance(info, dict):
            raise HTTPException(status_code=400, detail="解析视频链接失败: 未获取到视频信息")

        playlist_title = str(info.get("title") or "").strip()
        raw_entries = info.get("entries")
        uploader = info.get("uploader") or info.get("channel")
        entries_out: list[dict[str, Any]] = []

        if raw_entries is not None:
            entries = [e for e in raw_entries if isinstance(e, dict)]
            bilibili_pages: list[dict[str, Any]] = []
            if entries and any(not e.get("title") for e in entries):
                first_url = str(entries[0].get("webpage_url") or entries[0].get("url") or "")
                bvid_match = re.search(r"(BV[0-9A-Za-z]{10})", first_url)
                if bvid_match:
                    bilibili_pages, page_uploader = self._fetch_bilibili_pages(bvid_match.group(1))
                    if page_uploader and not uploader:
                        uploader = page_uploader

            for idx, e in enumerate(entries, start=1):
                entry_url = str(e.get("webpage_url") or e.get("url") or cleaned)
                raw_title = str(e.get("title") or "").strip()
                dur = e.get("duration")
                # Bilibili flat entries only carry a URL: fill title/duration from the page list.
                if (not raw_title or dur is None) and bilibili_pages:
                    page_no: int | None = None
                    try:
                        qs = urllib.parse.parse_qs(urllib.parse.urlparse(entry_url).query)
                        if qs.get("p"):
                            page_no = int(qs["p"][0])
                    except (TypeError, ValueError):
                        page_no = None
                    if page_no is None and len(bilibili_pages) == len(entries):
                        page_no = idx
                    if page_no is not None and 1 <= page_no <= len(bilibili_pages):
                        page_info = bilibili_pages[page_no - 1]
                        if not raw_title:
                            raw_title = str(page_info.get("part") or "").strip() or f"P{page_no}"
                        if dur is None:
                            dur = page_info.get("duration")
                if not raw_title:
                    raw_title = f"视频 {idx}"
                title = self._clean_entry_title(raw_title, playlist_title)
                try:
                    dur_val = float(dur) if dur is not None else None
                except (TypeError, ValueError):
                    dur_val = None
                entries_out.append(
                    {"index": idx, "url": entry_url, "title": title, "duration": dur_val}
                )
                if not uploader:
                    uploader = e.get("uploader") or e.get("channel")
            if not entries_out:
                raise HTTPException(status_code=400, detail="该链接中没有可下载的视频")
            is_playlist = len(entries_out) > 1 or info.get("_type") in {"playlist", "multi_video"}
        else:
            title = self._clean_entry_title(playlist_title or "video", "")
            dur = info.get("duration")
            try:
                dur_val = float(dur) if dur is not None else None
            except (TypeError, ValueError):
                dur_val = None
            entries_out = [
                {
                    "index": 1,
                    "url": str(info.get("webpage_url") or cleaned),
                    "title": title,
                    "duration": dur_val,
                }
            ]
            is_playlist = False

        return {
            "title": playlist_title or entries_out[0]["title"],
            "uploader": uploader,
            "is_playlist": is_playlist,
            "entries": entries_out,
        }

    def _extract_download_info(self, url: str) -> dict[str, Any]:
        from yt_dlp import YoutubeDL

        opts = {
            "quiet": True,
            "no_warnings": True,
            "noprogress": True,
            "skip_download": True,
            "noplaylist": True,
            "socket_timeout": 30,
        }
        try:
            with YoutubeDL(opts) as ydl:
                info = ydl.extract_info(url, download=False)
        except Exception as exc:
            raise HTTPException(
                status_code=400, detail=f"解析视频链接失败: {self._short_ytdlp_error(exc)}"
            ) from exc
        if not isinstance(info, dict):
            raise HTTPException(status_code=400, detail="解析视频链接失败: 未获取到视频信息")
        if info.get("_type") == "playlist" or "entries" in info:
            entries = [e for e in (info.get("entries") or []) if isinstance(e, dict)]
            if not entries:
                raise HTTPException(status_code=400, detail="该链接中没有可下载的视频")
            info = entries[0]
        return info

    def _create_download_record(
        self,
        *,
        owner: str,
        title: str,
        duration_val: float | None,
        size_val: int,
        job_url: str,
        source_url: str,
    ) -> UploadRecord:
        upload_id = uuid.uuid4().hex[:12]
        inbox = user_inbox_dir(owner)
        inbox.mkdir(parents=True, exist_ok=True)
        stored_path = inbox / f"{uuid.uuid4()}.m4a"
        rec = UploadRecord(
            id=upload_id,
            filename=self._download_filename(title),
            stored_path=str(stored_path),
            status="downloading",
            file_size_bytes=max(0, size_val),
            uploaded_bytes=0,
            progress_percent=0,
            created_at=now_iso(),
            audio_duration_seconds=duration_val,
            owner=owner,
            source_url=source_url,
        )
        with self.lock:
            self.uploads[upload_id] = rec
            self.upload_order.append(upload_id)
            self._download_jobs[upload_id] = job_url
            self._upload_last_push[upload_id] = (time.monotonic(), 0)
            self._save_uploads_locked()
        self.ws.send_upload(rec.to_public())
        self._broadcast_health()
        self.download_queue.put(upload_id)
        return rec

    def start_download(self, url: str, owner: str) -> UploadRecord:
        cleaned = self._validate_download_url(url)
        info = self._extract_download_info(cleaned)

        title = self._strip_part_prefix(str(info.get("title") or "video"))
        duration = info.get("duration")
        try:
            duration_val = float(duration) if duration is not None else None
        except (TypeError, ValueError):
            duration_val = None
        try:
            size_val = max(0, int(info.get("filesize") or info.get("filesize_approx") or 0))
        except (TypeError, ValueError):
            size_val = 0

        return self._create_download_record(
            owner=owner,
            title=title,
            duration_val=duration_val,
            size_val=size_val,
            job_url=str(info.get("webpage_url") or cleaned),
            source_url=cleaned,
        )

    def start_downloads(self, entries: list[dict[str, Any]], owner: str) -> list[UploadRecord]:
        """Create download jobs for explicitly selected playlist/file entries."""
        if not entries:
            raise HTTPException(status_code=400, detail="请至少选择一个要下载的视频")

        normalized: list[dict[str, Any]] = []
        for entry in entries:
            url = self._validate_download_url(str(entry.get("url") or ""))
            title = str(entry.get("title") or "").strip() or "video"
            dur = entry.get("duration")
            try:
                dur_val = float(dur) if dur is not None else None
            except (TypeError, ValueError):
                dur_val = None
            normalized.append({"url": url, "title": title, "duration": dur_val})

        created: list[UploadRecord] = []
        for item in normalized:
            created.append(
                self._create_download_record(
                    owner=owner,
                    title=item["title"],
                    duration_val=item["duration"],
                    size_val=0,
                    job_url=item["url"],
                    source_url=item["url"],
                )
            )
        return created

    def update_download_progress(
        self,
        upload_id: str,
        downloaded_bytes: int,
        total_bytes: int = 0,
        *,
        force: bool = False,
        postprocess: bool = False,
    ) -> None:
        public_data: dict[str, Any] | None = None
        waiting_tasks: list[dict[str, Any]] = []
        with self.lock:
            rec = self.uploads.get(upload_id)
            if not rec or rec.status != "downloading":
                return
            if downloaded_bytes > 0:
                rec.uploaded_bytes = downloaded_bytes
            if total_bytes > 0:
                rec.file_size_bytes = total_bytes
            if postprocess:
                rec.progress_percent = 99
            elif rec.file_size_bytes > 0:
                rec.progress_percent = min(99, int(rec.uploaded_bytes * 100 / rec.file_size_bytes))
            elif rec.uploaded_bytes > 0:
                rec.progress_percent = max(rec.progress_percent, 50)
            now_mono = time.monotonic()
            last_ts, last_pct = self._upload_last_push.get(upload_id, (0.0, -1))
            if force or (rec.progress_percent - last_pct >= 2) or (now_mono - last_ts >= 0.35):
                self._upload_last_push[upload_id] = (now_mono, rec.progress_percent)
                public_data = rec.to_public()
                for tid in self.task_order:
                    t = self.tasks.get(tid)
                    if t and t.upload_id == upload_id and t.status == "waiting_upload":
                        t.stage_message = f"等待文件下载 ({rec.progress_percent}%)..."
                        waiting_tasks.append(t.to_public())
        if public_data is not None:
            self.ws.send_upload(public_data)
            for t_pub in waiting_tasks:
                self.ws.send_task(t_pub)

    def _download_worker_loop(self) -> None:
        while not self._stop_event.is_set():
            upload_id = self.download_queue.get()
            if upload_id == "__STOP__":
                self.download_queue.task_done()
                break
            try:
                self._process_download(upload_id)
            except _DownloadStopped:
                self.mark_upload_failed(upload_id, "服务关闭，下载已中断")
            except Exception as exc:  # safety net
                self.mark_upload_failed(upload_id, f"下载失败: {self._short_ytdlp_error(exc)}")
            finally:
                self.download_queue.task_done()

    def _process_download(self, upload_id: str) -> None:
        from yt_dlp import YoutubeDL

        with self.lock:
            rec = self.uploads.get(upload_id)
            url = self._download_jobs.get(upload_id)
        if not rec or not url:
            return

        stored = Path(rec.stored_path)
        stem = stored.stem
        out_dir = stored.parent
        out_dir.mkdir(parents=True, exist_ok=True)

        def progress_hook(d: dict[str, Any]) -> None:
            if self._stop_event.is_set():
                raise _DownloadStopped()
            status = d.get("status")
            if status == "downloading":
                downloaded = int(d.get("downloaded_bytes") or 0)
                total = int(d.get("total_bytes") or d.get("total_bytes_estimate") or 0)
                self.update_download_progress(upload_id, downloaded, total)
            elif status == "finished":
                total = int(d.get("total_bytes") or d.get("downloaded_bytes") or 0)
                if total > 0:
                    self.update_download_progress(upload_id, total, total, force=True)
                else:
                    self.update_download_progress(upload_id, 0, 0, force=True, postprocess=True)

        def pp_hook(d: dict[str, Any]) -> None:
            if self._stop_event.is_set():
                raise _DownloadStopped()
            if d.get("status") == "started":
                self.update_download_progress(upload_id, 0, 0, force=True, postprocess=True)

        opts = {
            "quiet": True,
            "no_warnings": True,
            "noprogress": True,
            "noplaylist": True,
            "format": "bestaudio/best",
            "outtmpl": {"default": str(out_dir / f"{stem}.%(ext)s")},
            "postprocessors": [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "m4a",
                    "preferredquality": "0",
                }
            ],
            "progress_hooks": [progress_hook],
            "postprocessor_hooks": [pp_hook],
            "socket_timeout": 30,
            "retries": 3,
        }

        try:
            with YoutubeDL(opts) as ydl:
                ydl.extract_info(url, download=True)

            candidates = [
                p
                for p in out_dir.glob(f"{stem}.*")
                if p.is_file() and p.suffix.lower() not in {".part", ".ytdl", ".temp"}
            ]
            final = next((p for p in candidates if p.suffix.lower() == ".m4a"), None)
            if final is None and candidates:
                final = candidates[0]
            if final is None:
                raise RuntimeError("下载完成但未找到输出音频文件")

            size = final.stat().st_size
            with self.lock:
                latest = self.uploads.get(upload_id)
                if latest is None:
                    raise RuntimeError("下载记录已不存在")
                latest.stored_path = str(final)
            # mark_upload_ready() probes duration, marks ready and wakes tasks waiting on this file
            self.mark_upload_ready(upload_id, size)
        except Exception:
            for p in out_dir.glob(f"{stem}.*"):
                try:
                    if p.is_file():
                        p.unlink(missing_ok=True)
                except Exception:
                    pass
            raise
        finally:
            with self.lock:
                self._download_jobs.pop(upload_id, None)

    def update_upload_progress(self, upload_id: str, uploaded_bytes: int) -> None:
        should_push = False
        public_data: dict[str, Any] | None = None
        waiting_tasks: list[dict[str, Any]] = []
        with self.lock:
            rec = self.uploads.get(upload_id)
            if not rec or rec.status != "uploading":
                return
            self._upload_activity[upload_id] = time.monotonic()
            rec.uploaded_bytes = uploaded_bytes
            if rec.file_size_bytes > 0:
                rec.progress_percent = min(99, int(uploaded_bytes * 100 / rec.file_size_bytes))
            now_mono = time.monotonic()
            last_ts, last_pct = self._upload_last_push.get(upload_id, (0.0, -1))
            if (rec.progress_percent - last_pct >= 2) or (now_mono - last_ts >= 0.35):
                self._upload_last_push[upload_id] = (now_mono, rec.progress_percent)
                should_push = True
                public_data = rec.to_public()
                for tid in self.task_order:
                    t = self.tasks.get(tid)
                    if t and t.upload_id == upload_id and t.status == "waiting_upload":
                        t.stage_message = f"等待文件上传 ({rec.progress_percent}%)..."
                        waiting_tasks.append(t.to_public())
        if should_push and public_data is not None:
            self.ws.send_upload(public_data)
            for t_pub in waiting_tasks:
                self.ws.send_task(t_pub)

    def mark_upload_ready(self, upload_id: str, total_bytes: int) -> UploadRecord:
        waiting_tasks: list[tuple[str, dict[str, Any]]] = []
        with self.lock:
            rec = self.uploads.get(upload_id)
            if not rec:
                raise HTTPException(status_code=404, detail="上传记录不存在")
            self._upload_activity.pop(upload_id, None)
            rec.status = "ready"
            rec.uploaded_bytes = total_bytes
            rec.file_size_bytes = total_bytes
            rec.progress_percent = 100
            rec.finished_at = now_iso()
            rec.error = None
            stored_path = Path(rec.stored_path)
            duration = probe_media_duration(stored_path)
            rec.audio_duration_seconds = duration
            self._save_uploads_locked()
            upload_public = rec.to_public()

            for tid in self.task_order:
                t = self.tasks.get(tid)
                if t and t.upload_id == upload_id and t.status == "waiting_upload":
                    t.status = "queued"
                    t.stage_message = "上传完成，已加入转写队列..."
                    t.file_size_bytes = total_bytes
                    t.audio_duration_seconds = duration
                    waiting_tasks.append((t.id, t.to_public()))
            if waiting_tasks:
                self._save_tasks_locked()

        self.ws.send_upload(upload_public)
        for tid, t_pub in waiting_tasks:
            self.ws.send_task(t_pub)
            self.work_queue.put(tid)
        self._broadcast_health()
        return rec

    def mark_upload_failed(self, upload_id: str, error_msg: str) -> None:
        failed_tasks: list[dict[str, Any]] = []
        with self.lock:
            rec = self.uploads.get(upload_id)
            if not rec or rec.status in {"ready", "failed"}:
                return
            self._upload_activity.pop(upload_id, None)
            rec.status = "failed"
            rec.error = error_msg
            rec.finished_at = now_iso()
            self._save_uploads_locked()
            upload_public = rec.to_public()
            stored = Path(rec.stored_path)
            try:
                stored.unlink(missing_ok=True)
            except Exception:
                pass

            for tid in self.task_order:
                t = self.tasks.get(tid)
                if t and t.upload_id == upload_id and t.status == "waiting_upload":
                    t.status = "failed"
                    t.stage_message = "上传失败，任务已终止"
                    t.error = error_msg
                    t.finished_at = now_iso()
                    failed_tasks.append(t.to_public())
            if failed_tasks:
                self._save_tasks_locked()

        self.ws.send_upload(upload_public)
        for t_pub in failed_tasks:
            self.ws.send_task(t_pub)
        self._broadcast_health()

    def delete_upload(self, upload_id: str, scope: str | None = None) -> None:
        with self.lock:
            rec = self.uploads.get(upload_id)
            if not rec or not _owned(rec.owner, scope):
                raise HTTPException(status_code=404, detail="上传文件不存在")
            if rec.status in {"uploading", "downloading"}:
                raise HTTPException(status_code=409, detail="文件正在上传或下载中，无法删除")
            in_use = any(
                t.upload_id == upload_id
                and t.status in {"waiting_upload", "queued", "extracting", "transcribing"}
                for t in self.tasks.values()
            )
            if in_use:
                raise HTTPException(status_code=409, detail="该文件有未完成的转写任务，无法删除")
            owner = rec.owner
            self.uploads.pop(upload_id, None)
            if upload_id in self.upload_order:
                self.upload_order.remove(upload_id)
            self._save_uploads_locked()

        stored = Path(rec.stored_path)
        try:
            if stored.is_file() and (DEFAULT_IN_DIR in stored.parents or UPLOAD_DIR in stored.parents):
                stored.unlink(missing_ok=True)
        except Exception:
            pass
        self.ws.send_upload_removed(upload_id, owner)
        self._broadcast_health()

    # ------------------------------------------------------------------ tasks
    def list_tasks(self, scope: str | None = None) -> list[dict[str, Any]]:
        with self.lock:
            return [
                self.tasks[tid].to_public()
                for tid in reversed(self.task_order)
                if tid in self.tasks and _owned(self.tasks[tid].owner, scope)
            ]

    def get_task(self, task_id: str, scope: str | None = None) -> TaskRecord | None:
        with self.lock:
            rec = self.tasks.get(task_id)
            if rec is None or not _owned(rec.owner, scope):
                return None
            return rec

    def _enqueue_task(self, rec: TaskRecord, *, push_to_worker: bool = True) -> dict[str, Any]:
        with self.lock:
            self.tasks[rec.id] = rec
            self.task_order.append(rec.id)
            self._save_tasks_locked()
            pub = rec.to_public()
        self.ws.send_task(pub)
        if push_to_worker:
            self.work_queue.put(rec.id)
        self._broadcast_health()
        return pub

    def _enqueue_upload_task(self, rec: TaskRecord, upload_id: str) -> dict[str, Any]:
        push = False
        with self.lock:
            latest_up = self.uploads.get(upload_id)
            if latest_up and latest_up.status == "ready" and rec.status == "waiting_upload":
                rec.status = "queued"
                rec.stage_message = "排队等待转写..."
                rec.file_size_bytes = latest_up.file_size_bytes
                rec.audio_duration_seconds = latest_up.audio_duration_seconds
            # Upload already finished before the task was created: push immediately.
            # Only tasks still waiting for an in-flight upload are pushed later by mark_upload_ready.
            if rec.status == "queued":
                push = True
            self.tasks[rec.id] = rec
            self.task_order.append(rec.id)
            self._save_tasks_locked()
            pub = rec.to_public()
        self.ws.send_task(pub)
        if push:
            self.work_queue.put(rec.id)
        self._broadcast_health()
        return pub

    def create_tasks(
        self,
        req: CreateTasksRequest,
        username: str,
        *,
        is_admin: bool = False,
    ) -> list[dict[str, Any]]:
        self._ensure_model_available()
        if not req.upload_ids:
            raise HTTPException(status_code=400, detail="请至少从文件列表中选择一个文件")

        # Outputs are always stored in the creator's own directory: out/<username>/.
        out_dir = user_out_dir(username)
        out_dir.mkdir(parents=True, exist_ok=True)

        created: list[dict[str, Any]] = []

        # Only files from the uploaded file list can be used to create tasks.
        for uid in req.upload_ids:
            with self.lock:
                up = self.uploads.get(uid)
            if not up or (not is_admin and up.owner != username):
                raise HTTPException(status_code=404, detail=f"文件列表中不存在该文件: {uid}")
            if up.status == "failed":
                raise HTTPException(status_code=400, detail=f"文件上传失败，无法创建任务: {up.filename}")
            if up.status == "ready" and not Path(up.stored_path).is_file():
                raise HTTPException(status_code=400, detail=f"文件已丢失: {up.filename}")

            task_id = uuid.uuid4().hex[:12]
            out_path = unique_output_path(out_dir, Path(up.filename).stem, req.format)
            is_uploading = up.status == "uploading"
            rec = TaskRecord(
                id=task_id,
                source_type="upload",
                source_label=up.filename,
                input_path=up.stored_path,
                output_path=str(out_path),
                format=req.format,
                timestamps=req.timestamps,
                hotword=req.hotword.strip(),
                batch_size_s=req.batch_size_s,
                status="waiting_upload" if is_uploading else "queued",
                progress_percent=0,
                stage_message=(
                    f"等待上传完成 ({up.progress_percent}%)..." if is_uploading else "排队等待转写..."
                ),
                created_at=now_iso(),
                upload_id=up.id,
                file_size_bytes=up.file_size_bytes,
                audio_duration_seconds=up.audio_duration_seconds,
                owner=username,
            )
            # Insert atomically and re-check under lock in case upload finished during setup
            created.append(self._enqueue_upload_task(rec, uid))

        return created

    def retranscribe_task(
        self,
        task_id: str,
        req: RetranscribeRequest,
        scope: str | None = None,
    ) -> dict[str, Any]:
        self._ensure_model_available()
        with self.lock:
            old = self.tasks.get(task_id)
        if not old or not _owned(old.owner, scope):
            raise HTTPException(status_code=404, detail="原任务不存在")
        src_path = Path(old.input_path)
        if not src_path.is_file():
            raise HTTPException(status_code=400, detail="原音视频文件已不存在，无法重转")

        out_dir = Path(old.output_path).parent
        stem = Path(old.source_label).stem if old.source_type == "upload" else src_path.stem
        new_id = uuid.uuid4().hex[:12]
        out_path = unique_output_path(out_dir, stem, req.format)
        rec = TaskRecord(
            id=new_id,
            source_type=old.source_type,
            source_label=old.source_label,
            input_path=str(src_path),
            output_path=str(out_path),
            format=req.format,
            timestamps=req.timestamps,
            hotword=req.hotword.strip(),
            batch_size_s=req.batch_size_s,
            status="queued",
            progress_percent=0,
            stage_message="排队等待转写...",
            created_at=now_iso(),
            upload_id=old.upload_id,
            file_size_bytes=src_path.stat().st_size,
            audio_duration_seconds=old.audio_duration_seconds,
            owner=old.owner,
        )
        return self._enqueue_task(rec, push_to_worker=True)

    def cancel_task(self, task_id: str, scope: str | None = None) -> dict[str, Any]:
        """Cancel a waiting/queued task immediately, or stop a running one at the next checkpoint."""
        pub: dict[str, Any] | None = None
        with self.lock:
            rec = self.tasks.get(task_id)
            if not rec or not _owned(rec.owner, scope):
                raise HTTPException(status_code=404, detail="任务不存在")
            if rec.status in {"completed", "failed", "cancelled"}:
                raise HTTPException(status_code=409, detail="任务已结束，无法取消")
            if rec.status in {"waiting_upload", "queued"}:
                self.cancelled_ids.add(task_id)
                rec.status = "cancelled"
                rec.stage_message = "已取消"
                rec.finished_at = now_iso()
                rec.error = None
                self._save_tasks_locked()
                pub = rec.to_public()
                self.ws.send_task(pub)
            else:
                # extracting / transcribing: ask the worker to stop at the next checkpoint
                if task_id not in self.cancel_requested:
                    self.cancel_requested.add(task_id)
                    rec.stage_message = "正在停止任务..."
                    self._save_tasks_locked()
                    pub = rec.to_public()
                    self.ws.send_task(pub)
                else:
                    pub = rec.to_public()
        self._broadcast_health()
        assert pub is not None
        return pub

    def _finish_cancelled_task(self, task_id: str) -> None:
        pub: dict[str, Any] | None = None
        with self.lock:
            rec = self.tasks.get(task_id)
            if rec is None:
                return
            try:
                out_path = Path(rec.output_path)
                if out_path.is_file():
                    out_path.unlink(missing_ok=True)
            except Exception:
                pass
            if self._stop_event.is_set():
                # Service is shutting down: put the interrupted task back to queued so the
                # next startup resumes it automatically.
                rec.status = "queued"
                rec.progress_percent = 0
                rec.stage_message = "服务停止，将在下次启动后继续排队"
                rec.started_at = None
                rec.finished_at = None
                rec.error = None
            else:
                rec.status = "cancelled"
                rec.stage_message = "已取消"
                rec.error = None
                rec.finished_at = now_iso()
            self._save_tasks_locked()
            pub = rec.to_public()
        if pub is not None:
            self.ws.send_task(pub)

    def delete_task(self, task_id: str, scope: str | None = None) -> None:
        with self.lock:
            rec = self.tasks.get(task_id)
            if not rec or not _owned(rec.owner, scope):
                raise HTTPException(status_code=404, detail="任务不存在")
            if self.active_task_id == task_id or rec.status in {"extracting", "transcribing"}:
                raise HTTPException(status_code=409, detail="正在执行中的任务无法删除")
            owner = rec.owner
            self.cancelled_ids.add(task_id)
            self.tasks.pop(task_id, None)
            if task_id in self.task_order:
                self.task_order.remove(task_id)
            self._save_tasks_locked()

        self.ws.send_task_removed(task_id, owner)
        self._broadcast_health()

    def _update_task(self, task_id: str, *, persist: bool = True, **updates: Any) -> None:
        pub: dict[str, Any] | None = None
        with self.lock:
            rec = self.tasks.get(task_id)
            if not rec:
                return
            for k, v in updates.items():
                setattr(rec, k, v)
            if persist:
                self._save_tasks_locked()
            pub = rec.to_public()
        if pub is not None:
            self.ws.send_task(pub)

    def _worker_loop(self) -> None:
        while not self._stop_event.is_set():
            task_id = self.work_queue.get()
            if task_id == "__STOP__":
                self.work_queue.task_done()
                break
            try:
                with self.lock:
                    if task_id in self.cancelled_ids or task_id not in self.tasks:
                        continue
                    rec = self.tasks[task_id]
                    if rec.status != "queued":
                        continue
                    self.active_task_id = task_id
                    rec.status = "extracting"
                    rec.progress_percent = 3
                    rec.stage_message = "正在提取 16kHz 音频..."
                    rec.started_at = now_iso()
                    self._save_tasks_locked()
                    pub = rec.to_public()
                self.ws.send_task(pub)
                self._broadcast_health()

                assert self.engine is not None
                input_path = Path(rec.input_path)
                output_path = Path(rec.output_path)
                if not input_path.is_file():
                    raise RuntimeError(f"输入文件不存在: {input_path}")

                def on_progress(stage: str, pct: int, msg: str) -> None:
                    if task_id in self.cancel_requested:
                        return
                    status = "extracting" if stage == "extracting" else "transcribing"
                    self._update_task(
                        task_id,
                        persist=False,
                        status=status,
                        progress_percent=pct,
                        stage_message=msg,
                    )

                try:
                    res = self.engine.transcribe(
                        input_path,
                        output_path,
                        fmt=rec.format,
                        timestamps=rec.timestamps,
                        hotword=rec.hotword,
                        batch_size_s=rec.batch_size_s,
                        on_progress=on_progress,
                        should_cancel=lambda: task_id in self.cancel_requested,
                    )
                except TranscribeCancelled:
                    self._finish_cancelled_task(task_id)
                    continue

                if task_id in self.cancel_requested:
                    self._finish_cancelled_task(task_id)
                    continue

                preview = res.content.strip()
                if len(preview) > 260:
                    preview = preview[:260] + "..."

                self._update_task(
                    task_id,
                    persist=True,
                    status="completed",
                    progress_percent=100,
                    stage_message="转写完成",
                    finished_at=now_iso(),
                    audio_duration_seconds=res.audio_duration_seconds,
                    extract_seconds=res.extract_seconds,
                    transcribe_seconds=res.transcribe_seconds,
                    total_seconds=res.total_seconds,
                    text_preview=preview,
                    error=None,
                )
            except Exception as exc:
                self._update_task(
                    task_id,
                    persist=True,
                    status="failed",
                    stage_message="转写失败",
                    finished_at=now_iso(),
                    error=str(exc),
                )
            finally:
                self.cancel_requested.discard(task_id)
                with self.lock:
                    if self.active_task_id == task_id:
                        self.active_task_id = None
                self._broadcast_health()
                self.work_queue.task_done()
