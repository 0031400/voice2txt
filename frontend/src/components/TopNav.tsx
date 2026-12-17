import {
  AudioLines,
  CirclePlus,
  Cpu,
  ListChecks,
  LogOut,
  ShieldCheck,
  Upload,
  User,
  Wifi,
  WifiOff,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import type { WsState } from "../hooks/useVoice2TxtWs";
import type { HealthInfo, UserInfo } from "../types/api";

interface TopNavProps {
  wsState: WsState;
  health: HealthInfo | null;
  user: UserInfo;
  onLogout: () => void;
}

const NAV_ITEMS = [
  { to: "/tasks", label: "转换任务列表", icon: ListChecks },
  { to: "/new", label: "新建任务", icon: CirclePlus },
  { to: "/uploads", label: "上传任务列表", icon: Upload },
] as const;

const WS_META: Record<WsState, { label: string; dot: string; text: string }> = {
  connecting: { label: "连接中", dot: "bg-amber-400 animate-pulse", text: "text-amber-600" },
  connected: { label: "实时连接", dot: "bg-emerald-500", text: "text-emerald-600" },
  reconnecting: { label: "重连中", dot: "bg-rose-400 animate-pulse", text: "text-rose-600" },
};

export function TopNav({ wsState, health, user, onLogout }: TopNavProps) {
  const ws = WS_META[wsState];
  const ready = health?.ready ?? false;
  const isAdmin = user.role === "admin";

  return (
    <header className="sticky top-0 z-30 border-b border-sky-100/90 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-4 lg:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-5">
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-500 shadow-md shadow-sky-400/30">
              <AudioLines className="h-5 w-5 text-white" />
            </div>
            <div className="hidden lg:block">
              <div className="text-sm font-semibold leading-tight tracking-tight text-slate-800">
                Voice2Txt
              </div>
              <div className="text-[11px] leading-tight text-slate-400">本地语音转文字工作台</div>
            </div>
          </div>

          <nav className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium transition sm:px-3 ${
                      isActive
                        ? "bg-sky-500 text-white shadow-sm shadow-sky-500/30"
                        : "text-slate-500 hover:bg-sky-50 hover:text-sky-600"
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden md:inline">{item.label}</span>
                  <span className="md:hidden">
                    {item.to === "/tasks" ? "任务" : item.to === "/new" ? "新建" : "上传"}
                  </span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 text-xs">
          <span
            className={`hidden items-center gap-1.5 rounded-full border border-sky-100 bg-sky-50/70 px-2.5 py-1 sm:inline-flex ${ws.text}`}
            title="WebSocket 实时连接状态"
          >
            {wsState === "connected" ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span className={`h-1.5 w-1.5 rounded-full ${ws.dot}`} />
            <span className="hidden lg:inline">{ws.label}</span>
          </span>

          <span
            className="hidden items-center gap-1.5 rounded-full border border-sky-100 bg-sky-50/70 px-2.5 py-1 text-sky-700 xl:inline-flex"
            title={
              health?.model_load_seconds != null
                ? `模型加载耗时 ${health.model_load_seconds.toFixed(1)}s`
                : "推理设备"
            }
          >
            <Cpu className="h-3.5 w-3.5" />
            {health ? `${health.device} · ${health.ncpu} 线程` : "读取中..."}
            <span
              className={`ml-0.5 h-1.5 w-1.5 rounded-full ${
                ready ? "bg-emerald-500" : "bg-amber-400 animate-pulse"
              }`}
            />
          </span>

          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium ${
              isAdmin
                ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                : "border-sky-200 bg-sky-50 text-sky-700"
            }`}
            title={isAdmin ? "管理员：可查看与控制所有用户的任务" : "普通用户：只能查看自己的任务"}
          >
            {isAdmin ? <ShieldCheck className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
            <span className="max-w-24 truncate">{user.username}</span>
            <span className="text-[10px] opacity-70">{isAdmin ? "管理员" : "用户"}</span>
          </span>

          <button
            type="button"
            onClick={onLogout}
            title="退出登录"
            className="inline-flex items-center gap-1 rounded-full border border-sky-100 bg-white px-2.5 py-1 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">退出</span>
          </button>
        </div>
      </div>
    </header>
  );
}
