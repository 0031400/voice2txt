from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable


def format_srt_time(ms: int) -> str:
    ms = max(0, int(ms))
    hours, rem = divmod(ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    seconds, millis = divmod(rem, 1_000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{millis:03d}"


def format_short_time(ms: int) -> str:
    ms = max(0, int(ms))
    total_sec = ms // 1000
    hours, rem = divmod(total_sec, 3600)
    minutes, seconds = divmod(rem, 60)
    if hours > 0:
        return f"{hours:02d}:{minutes:02d}:{seconds:02d}"
    return f"{minutes:02d}:{seconds:02d}"


def probe_media_duration(input_path: Path) -> float | None:
    ffprobe_bin = shutil.which("ffprobe")
    if not ffprobe_bin:
        return None
    try:
        proc = subprocess.run(
            [
                ffprobe_bin,
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(input_path),
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
        )
        if proc.returncode == 0:
            val = proc.stdout.strip()
            if val and val != "N/A":
                return round(float(val), 2)
    except Exception:
        pass
    return None


class TranscribeCancelled(Exception):
    """Raised from inside the engine when the task has been cancelled."""


def extract_wav_16k(
    input_path: Path,
    wav_path: Path,
    should_cancel: Callable[[], bool] | None = None,
) -> None:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError("未找到 ffmpeg，请先安装并加入系统 PATH。")

    cmd = [
        ffmpeg_bin,
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostats",
        "-y",
        "-i",
        str(input_path),
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-ac",
        "1",
        str(wav_path),
    ]
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    stderr_text = ""
    while True:
        try:
            _, stderr_text = proc.communicate(timeout=0.2)
            break
        except subprocess.TimeoutExpired:
            if should_cancel is not None and should_cancel():
                try:
                    proc.kill()
                except Exception:
                    pass
                try:
                    proc.communicate(timeout=5)
                except Exception:
                    pass
                raise TranscribeCancelled()
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg 提取音频失败:\n{(stderr_text or '').strip()}")


def resolve_output_path(input_path: Path, output_arg: Path, fmt: str) -> tuple[Path, str]:
    out_str = str(output_arg)
    is_dir_hint = output_arg.is_dir() or out_str.endswith(("/", "\\"))
    if is_dir_hint:
        resolved_fmt = "txt" if fmt == "auto" else fmt
        out_file = output_arg / f"{input_path.stem}.{resolved_fmt}"
    else:
        out_file = output_arg
        if fmt == "auto":
            ext = out_file.suffix.lower().lstrip(".")
            resolved_fmt = ext if ext in {"txt", "srt", "json"} else "txt"
        else:
            resolved_fmt = fmt

    out_file.parent.mkdir(parents=True, exist_ok=True)
    return out_file, resolved_fmt


def unique_output_path(output_dir: Path, stem: str, fmt: str) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    candidate = output_dir / f"{stem}.{fmt}"
    if not candidate.exists():
        return candidate
    index = 2
    while True:
        candidate = output_dir / f"{stem}_{index}.{fmt}"
        if not candidate.exists():
            return candidate
        index += 1


def build_srt(item: dict[str, Any]) -> str:
    sentences = item.get("sentence_info") or []
    if not sentences:
        text = (item.get("text") or "").strip()
        if not text:
            return ""
        return f"1\n00:00:00,000 --> 00:00:10,000\n{text}\n"

    blocks: list[str] = []
    for idx, seg in enumerate(sentences, start=1):
        text = (seg.get("text") or "").strip()
        if not text:
            continue
        start_ms = int(seg.get("start", 0))
        end_ms = int(seg.get("end", start_ms + 1000))
        blocks.append(f"{idx}\n{format_srt_time(start_ms)} --> {format_srt_time(end_ms)}\n{text}")
    return "\n\n".join(blocks) + ("\n" if blocks else "")


def build_txt(item: dict[str, Any], with_timestamps: bool) -> str:
    if with_timestamps and item.get("sentence_info"):
        lines = []
        for seg in item["sentence_info"]:
            text = (seg.get("text") or "").strip()
            if not text:
                continue
            start = format_short_time(int(seg.get("start", 0)))
            end = format_short_time(int(seg.get("end", 0)))
            lines.append(f"[{start} - {end}] {text}")
        return "\n".join(lines) + ("\n" if lines else "")

    text = (item.get("text") or "").strip()
    return (text + "\n") if text else ""


def resolve_model_source(alias: str, *, check_remote: bool, offline: bool) -> str:
    if os.path.exists(alias) or check_remote:
        return alias

    from funasr.download.name_maps_from_hub import name_maps_ms
    from modelscope.hub.snapshot_download import snapshot_download

    model_id = name_maps_ms.get(alias, alias)
    try:
        local_dir = snapshot_download(model_id, revision="master", local_files_only=True)
        if local_dir and os.path.isdir(local_dir):
            return local_dir
    except Exception as exc:
        if offline:
            raise RuntimeError(
                f"离线模式下未找到本地缓存模型 '{alias}' ({model_id}): {exc}"
            ) from exc

    if offline:
        raise RuntimeError(f"离线模式下未找到本地缓存模型 '{alias}' ({model_id})。")
    return alias


@dataclass
class TranscribeResult:
    output_path: Path
    format: str
    content: str
    audio_duration_seconds: float | None
    extract_seconds: float
    transcribe_seconds: float
    total_seconds: float


ProgressCallback = Callable[[str, int, str], None]


class ParaformerEngine:
    def __init__(
        self,
        *,
        device: str = "auto",
        use_vad: bool = True,
        use_punc: bool = True,
        check_remote: bool = False,
        offline: bool = False,
    ) -> None:
        import torch

        if not hasattr(torch.jit, "script"):
            torch.jit.script = lambda fn, *args, **kwargs: fn  # type: ignore[attr-defined]

        from funasr import AutoModel

        resolved_device = device
        if resolved_device == "auto":
            resolved_device = "cuda:0" if torch.cuda.is_available() else "cpu"

        # Always use the system's logical CPU count for inference threads.
        resolved_ncpu = max(1, os.cpu_count() or 1)

        vad_model = "fsmn-vad" if use_vad else None
        punc_model = "ct-punc" if use_punc else None

        asr_source = resolve_model_source(
            "paraformer-zh", check_remote=check_remote, offline=offline
        )
        vad_source = (
            resolve_model_source(vad_model, check_remote=check_remote, offline=offline)
            if vad_model
            else None
        )
        punc_source = (
            resolve_model_source(punc_model, check_remote=check_remote, offline=offline)
            if punc_model
            else None
        )

        t_load = time.perf_counter()
        model_kwargs: dict[str, Any] = {
            "model": asr_source,
            "device": resolved_device,
            "ncpu": resolved_ncpu,
            "disable_update": True,
        }
        if vad_source:
            model_kwargs["vad_model"] = vad_source
            model_kwargs["vad_kwargs"] = {"max_single_segment_time": 60000}
        if punc_source:
            model_kwargs["punc_model"] = punc_source

        self.model = AutoModel(**model_kwargs)
        self.load_seconds = round(time.perf_counter() - t_load, 2)
        self.device = resolved_device
        self.ncpu = resolved_ncpu
        self.use_vad = use_vad
        self.use_punc = use_punc

    def transcribe(
        self,
        input_path: Path,
        output_path: Path,
        *,
        fmt: str = "txt",
        timestamps: bool = False,
        hotword: str = "",
        batch_size_s: int = 180,
        on_progress: ProgressCallback | None = None,
        should_cancel: Callable[[], bool] | None = None,
    ) -> TranscribeResult:
        t0 = time.perf_counter()

        def check_cancel() -> None:
            if should_cancel is not None and should_cancel():
                raise TranscribeCancelled()

        check_cancel()
        duration = probe_media_duration(input_path)
        need_sentence_ts = (fmt == "srt") or timestamps or (fmt == "json")

        def report(stage: str, pct: int, msg: str) -> None:
            check_cancel()
            if on_progress:
                on_progress(stage, max(0, min(100, pct)), msg)

        with tempfile.TemporaryDirectory(prefix="voice2txt_") as tmp_dir:
            wav_path = Path(tmp_dir) / "audio_16k.wav"
            report("extracting", 5, "正在调用 ffmpeg 提取 16kHz 音频...")
            t_ext = time.perf_counter()
            extract_wav_16k(input_path, wav_path, should_cancel=should_cancel)
            check_cancel()
            extract_seconds = round(time.perf_counter() - t_ext, 2)

            report("transcribing", 15, "正在进行语音活动检测 (VAD)...")
            t_asr = time.perf_counter()
            gen_kwargs: dict[str, Any] = {
                "input": str(wav_path),
                "batch_size_s": batch_size_s,
                "batch_size_threshold_s": 60,
            }
            if hotword.strip():
                gen_kwargs["hotword"] = hotword.strip()
            if need_sentence_ts:
                gen_kwargs["sentence_timestamp"] = True

            orig_inference = self.model.inference
            progress_state = {"total_segments": 0, "done_segments": 0}

            def tracked_inference(inp, *args, **kwargs):
                check_cancel()
                sub_model = kwargs.get("model")
                res = orig_inference(inp, *args, **kwargs)
                check_cancel()
                if sub_model is self.model.vad_model:
                    segs = res[0].get("value", []) if res else []
                    progress_state["total_segments"] = max(1, len(segs))
                    report(
                        "transcribing",
                        25,
                        f"VAD 分段完成（共 {len(segs)} 段），开始语音识别...",
                    )
                elif sub_model is self.model.punc_model:
                    report("transcribing", 95, "正在恢复标点与对齐句级时间轴...")
                elif sub_model is None or sub_model is self.model.model:
                    total_segs = progress_state["total_segments"]
                    if total_segs > 0:
                        batch_len = len(inp) if isinstance(inp, (list, tuple)) else 1
                        progress_state["done_segments"] = min(
                            total_segs, progress_state["done_segments"] + batch_len
                        )
                        done = progress_state["done_segments"]
                        pct = 25 + int(65 * (done / total_segs))
                        report(
                            "transcribing",
                            pct,
                            f"模型常驻识别中 ({done}/{total_segs} 段)...",
                        )
                return res

            self.model.inference = tracked_inference  # type: ignore[method-assign]
            try:
                results = self.model.generate(**gen_kwargs)
            finally:
                self.model.inference = orig_inference  # type: ignore[method-assign]

            check_cancel()
            transcribe_seconds = round(time.perf_counter() - t_asr, 2)

        item: dict[str, Any] = results[0] if results else {"text": ""}
        if fmt == "json":
            content = json.dumps(results, ensure_ascii=False, indent=2)
        elif fmt == "srt":
            content = build_srt(item)
        else:
            content = build_txt(item, with_timestamps=timestamps)

        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(content, encoding="utf-8")
        total_seconds = round(time.perf_counter() - t0, 2)
        return TranscribeResult(
            output_path=output_path,
            format=fmt,
            content=content,
            audio_duration_seconds=duration,
            extract_seconds=extract_seconds,
            transcribe_seconds=transcribe_seconds,
            total_seconds=total_seconds,
        )
