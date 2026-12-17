from __future__ import annotations

import argparse
import sys
from pathlib import Path

import uvicorn

from app.config import load_server_config
from app.main import create_app

DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent / "config.json"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="启动 Voice2Txt 本地 HTTP 服务（所有配置来自配置文件，启动时预加载模型）"
    )
    parser.add_argument(
        "-c",
        "--config",
        type=Path,
        default=DEFAULT_CONFIG_PATH,
        help="配置文件路径（JSON 或 TOML），默认使用项目根目录的 config.json",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    try:
        cfg = load_server_config(args.config)
    except Exception as exc:
        print(f"[voice2txt-server] 配置加载失败: {exc}", file=sys.stderr, flush=True)
        raise SystemExit(1)

    app = create_app(cfg.engine_cfg(), cfg.users)
    print(f"[voice2txt-server] 配置文件: {args.config.expanduser().resolve()}", flush=True)
    print(f"[voice2txt-server] 账号数量: {len(cfg.users)}", flush=True)
    print(f"[voice2txt-server] 访问地址: http://{cfg.host}:{cfg.port}", flush=True)
    uvicorn.run(
        app,
        host=cfg.host,
        port=cfg.port,
        log_level="info",
        timeout_graceful_shutdown=10,
    )


if __name__ == "__main__":
    main()
