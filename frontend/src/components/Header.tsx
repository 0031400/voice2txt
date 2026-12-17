import { AudioLines, Cpu, ListChecks, Upload, Wifi, WifiOff } from "lucide-react";
import type { WsState } from "../hooks/useVoice2TxtWs";
import type { HealthInfo } from "../types/api";

interface HeaderProps {
  wsState: WsState;
  health: HealthInfo | null;
}

const WS_META: Record<WsState, { label: string; dot: string; text: string }> = {
  connecting: { label: "连接中", dot: "bg-amber-400 animate-pulse", text: "text-amber-300" },
  connected: { label: "实时连接", dot: "bg-emerald-400", text: "text-emerald-300" },
  reconnecting: { label: "重连中", dot: "bg-rose-400 animate-pulse", text: "text-rose-300" },
};

export function Header({ wsState, health }: HeaderProps) {
  const ws = WS_META[wsState];
  const ready = health?.ready ?? false;

  return (
    <header className="relative border-b border-slate-800/80 bg-slate-950/70 backdrop-blur">
      <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-4 px-4 py-4 lg:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 shadow-lg shadow-indigo-500/25">
            <AudioLines className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-50">
              Voice2Txt 工作台
            </h1>
            <p className="text-xs text-slate-400">
              Paraformer-zh · 本地常驻模型 · 上传 / 本机路径 · WebSocket 实时进展
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1.5 ${ws.text}`}
          >
            {wsState === "connected" ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span className={`h-1.5 w-1.5 rounded-full ${ws.dot}`} />
            {ws.label}
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-slate-300">
            <Cpu className="h-3.5 w-3.5 text-indigo-300" />
            {health
              ? `${health.device} · ${health.ncpu} 线程`
              : "读取服务状态..."}
          </span>

          {health && (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-slate-300">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    ready ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
                  }`}
                />
                {ready
                  ? `模型已加载${health.model_load_seconds != null ? ` ${health.model_load_seconds.toFixed(1)}s` : ""}`
                  : "模型加载中..."}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-slate-300">
                <ListChecks className="h-3.5 w-3.5 text-sky-300" />
                队列 {health.queued_count} · 运行 {health.running_count}
              </span>
              {health.uploading_count > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-amber-300">
                  <Upload className="h-3.5 w-3.5" />
                  上传中 {health.uploading_count}
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
