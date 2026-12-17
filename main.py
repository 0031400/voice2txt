from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from app.engine import ParaformerEngine, resolve_output_path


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


def main() -> int:
    args = parse_args()
    input_path: Path = args.input_path.expanduser().resolve()
    if not input_path.is_file():
        print(f"错误: 输入文件不存在: {input_path}", file=sys.stderr)
        return 1

    output_path, out_fmt = resolve_output_path(input_path, args.output_path.expanduser(), args.format)
    need_sentence_ts = (out_fmt == "srt") or args.timestamps or (out_fmt == "json")
    use_vad = not args.no_vad
    use_punc = not args.no_punc
    if need_sentence_ts and not use_punc:
        print("提示: 生成时间戳/SRT需要标点模型支持，已自动忽略 --no-punc。", file=sys.stderr)
        use_punc = True

    print(
        f"[1/3] 正在加载 Paraformer-zh 模型 (device={args.device}, ncpu={args.ncpu})...",
        file=sys.stderr,
    )
    engine = ParaformerEngine(
        device=args.device,
        ncpu=args.ncpu,
        use_vad=use_vad,
        use_punc=use_punc,
        check_remote=args.check_remote,
        offline=args.offline,
    )

    last_stage = ""

    def on_progress(stage: str, _pct: int, msg: str) -> None:
        nonlocal last_stage
        if stage != last_stage:
            last_stage = stage
            print(msg, file=sys.stderr)

    res = engine.transcribe(
        input_path,
        output_path,
        fmt=out_fmt,
        timestamps=args.timestamps,
        hotword=args.hotword,
        batch_size_s=args.batch_size_s,
        on_progress=on_progress,
    )
    print(f"完成! 耗时 {res.total_seconds:.2f}s -> {res.output_path}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
