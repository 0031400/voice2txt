import type { WsState } from "../hooks/useVoice2TxtWs";
import type { HealthInfo } from "../types/api";

interface TopStatusProps {
  wsState: WsState;
  health: HealthInfo | null;
}

const WS_DOT: Record<WsState, string> = {
  connected: "bg-emerald-500",
  connecting: "bg-amber-400 animate-pulse",
  reconnecting: "bg-rose-400 animate-pulse",
};

const WS_LABEL: Record<WsState, string> = {
  connected: "实时连接",
  connecting: "连接中",
  reconnecting: "重连中",
};

export function TopStatus({ wsState, health }: TopStatusProps) {
  const modelStatus = health?.model_status ?? (health?.ready ? "ready" : "loading");
  const ready = modelStatus === "ready";
  const failed = modelStatus === "error";

  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-end gap-4 border-b border-[#f0f0f0] bg-white/90 px-4 text-xs text-[#6b6b6b] backdrop-blur md:px-8">
      <span className="inline-flex items-center gap-1.5" title="WebSocket 实时连接状态">
        <span className={`h-1.5 w-1.5 rounded-full ${WS_DOT[wsState]}`} />
        <span className="hidden sm:inline">{WS_LABEL[wsState]}</span>
      </span>

      {health && (
        <>
          <span
            className="hidden items-center gap-1.5 sm:inline-flex"
            title={
              failed
                ? health.model_error || "模型加载失败"
                : health.model_load_seconds != null
                  ? `模型加载耗时 ${health.model_load_seconds.toFixed(1)}s`
                  : "模型状态"
            }
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                failed ? "bg-rose-500" : ready ? "bg-emerald-500" : "bg-amber-400 animate-pulse"
              }`}
            />
            <span className={failed ? "text-rose-600" : undefined}>
              {failed ? "模型加载失败" : ready ? "模型已就绪" : "模型加载中..."}
            </span>
            {!failed && (
              <span className="hidden text-[#a3a3a3] md:inline">
                · {health.device} · {health.ncpu} 线程
              </span>
            )}
          </span>

          <span className="hidden items-center gap-1.5 lg:inline-flex">
            队列 {health.queued_count} · 运行 {health.running_count}
            {health.uploading_count > 0 ? ` · 上传中 ${health.uploading_count}` : ""}
            {health.downloading_count > 0 ? ` · 下载中 ${health.downloading_count}` : ""}
          </span>
        </>
      )}
    </header>
  );
}
