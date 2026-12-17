from __future__ import annotations

import argparse
import os

import uvicorn

from app.main import create_app


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="启动 Voice2Txt 本地 HTTP 服务（启动时预加载模型）")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址，默认 127.0.0.1")
    parser.add_argument("--port", type=int, default=8000, help="监听端口，默认 8000")
    parser.add_argument("--device", default="auto", help="推理设备，如 cpu、cuda:0，默认 auto")
    parser.add_argument(
        "--ncpu",
        type=int,
        default=max(1, os.cpu_count() or 4),
        help="CPU 推理线程数，默认全部逻辑核心",
    )
    parser.add_argument("--check-remote", action="store_true", help="启动时联网校验模型更新")
    parser.add_argument("--offline", action="store_true", help="强制纯离线模式")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    app = create_app(
        {
            "device": args.device,
            "ncpu": args.ncpu,
            "check_remote": args.check_remote,
            "offline": args.offline,
        }
    )
    print(f"[voice2txt-server] 访问地址: http://{args.host}:{args.port}", flush=True)
    uvicorn.run(app, host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
