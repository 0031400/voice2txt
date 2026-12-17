from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any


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


def extract_wav_16k(input_path: Path, wav_path: Path) -> None:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError("未找到 ffmpeg，请先安装并加入系统 PATH。")

    cmd = [
        ffmpeg_bin,
        "-nostdin",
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
    proc = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg 提取音频失败:\n{proc.stderr.strip()}")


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


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="使用 FunASR Paraformer-zh 将音频或视频文件转写为文本"
    )
    parser.add_argument("input_path", type=Path, help="输入音频或视频文件路径")
    parser.add_argument("output_path", type=Path, help="输出文件路径（或输出目录）")
    parser.add_argument(
        "--format",
        "-f",
        choices=["auto", "txt", "srt", "json"],
        default="auto",
        help="输出格式，默认根据输出文件扩展名自动识别 (txt/srt/json)",
    )
    parser.add_argument(
        "--device",
        default="auto",
        help="推理设备，如 cpu、cuda:0，默认 auto（有 CUDA 用 GPU，否则用 CPU）",
    )
    parser.add_argument(
        "--ncpu",
        type=int,
        default=max(1, os.cpu_count() or 4),
        help="CPU 推理线程数，默认使用全部逻辑核心",
    )
    parser.add_argument(
        "--batch-size-s",
        type=int,
        default=180,
        help="动态批处理音频总时长（秒），默认 180",
    )
    parser.add_argument(
        "--hotword",
        default="",
        help="热词字符串（空格分隔）或热词文件路径",
    )
    parser.add_argument(
        "--timestamps",
        action="store_true",
        help="在 txt 输出中为每句话附带 [MM:SS - MM:SS] 时间戳",
    )
    parser.add_argument(
        "--no-vad",
        action="store_true",
        help="禁用 fsmn-vad 语音活动检测（仅建议短音频使用）",
    )
    parser.add_argument(
        "--no-punc",
        action="store_true",
        help="禁用 ct-punc 标点恢复",
    )
    parser.add_argument(
        "--check-remote",
        action="store_true",
        help="启用远端模型版本校验/更新（默认优先直连本地缓存，跳过联网检查）",
    )
    parser.add_argument(
        "--offline",
        action="store_true",
        help="强制纯离线模式，仅使用本地缓存模型，缺失时直接报错",
    )
    return parser.parse_args()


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


def main() -> int:
    args = parse_args()
    input_path: Path = args.input_path.expanduser().resolve()
    if not input_path.is_file():
        print(f"错误: 输入文件不存在: {input_path}", file=sys.stderr)
        return 1

    output_path, out_fmt = resolve_output_path(input_path, args.output_path.expanduser(), args.format)

    import torch

    if not hasattr(torch.jit, "script"):
        torch.jit.script = lambda fn, *args, **kwargs: fn  # type: ignore[attr-defined]

    from funasr import AutoModel

    device = args.device
    if device == "auto":
        device = "cuda:0" if torch.cuda.is_available() else "cpu"

    need_sentence_ts = (out_fmt == "srt") or args.timestamps or (out_fmt == "json")
    vad_model = None if args.no_vad else "fsmn-vad"
    punc_model = None if args.no_punc else "ct-punc"
    if need_sentence_ts and punc_model is None:
        print("提示: 生成时间戳/SRT需要标点模型支持，已自动忽略 --no-punc。", file=sys.stderr)
        punc_model = "ct-punc"

    asr_source = resolve_model_source(
        "paraformer-zh", check_remote=args.check_remote, offline=args.offline
    )
    vad_source = (
        resolve_model_source(vad_model, check_remote=args.check_remote, offline=args.offline)
        if vad_model
        else None
    )
    punc_source = (
        resolve_model_source(punc_model, check_remote=args.check_remote, offline=args.offline)
        if punc_model
        else None
    )

    t0 = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="voice2txt_") as tmp_dir:
        wav_path = Path(tmp_dir) / "audio_16k.wav"
        print(f"[1/3] 正在提取 16kHz 单声道音频: {input_path.name}", file=sys.stderr)
        extract_wav_16k(input_path, wav_path)

        print(f"[2/3] 正在加载 Paraformer-zh 模型 (device={device}, ncpu={args.ncpu})...", file=sys.stderr)
        model_kwargs: dict[str, Any] = {
            "model": asr_source,
            "device": device,
            "ncpu": args.ncpu,
            "disable_update": True,
        }
        if vad_source:
            model_kwargs["vad_model"] = vad_source
            model_kwargs["vad_kwargs"] = {"max_single_segment_time": 60000}
        if punc_source:
            model_kwargs["punc_model"] = punc_source

        model = AutoModel(**model_kwargs)

        print("[3/3] 正在识别转写...", file=sys.stderr)
        gen_kwargs: dict[str, Any] = {
            "input": str(wav_path),
            "batch_size_s": args.batch_size_s,
            "batch_size_threshold_s": 60,
        }
        if args.hotword:
            gen_kwargs["hotword"] = args.hotword
        if need_sentence_ts:
            gen_kwargs["sentence_timestamp"] = True

        results = model.generate(**gen_kwargs)

    item: dict[str, Any] = results[0] if results else {"text": ""}

    if out_fmt == "json":
        content = json.dumps(results, ensure_ascii=False, indent=2)
    elif out_fmt == "srt":
        content = build_srt(item)
    else:
        content = build_txt(item, with_timestamps=args.timestamps)

    output_path.write_text(content, encoding="utf-8")
    elapsed = time.perf_counter() - t0
    print(f"完成! 耗时 {elapsed:.2f}s -> {output_path}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
