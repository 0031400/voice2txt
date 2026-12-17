import { AudioLines, CirclePlus, ListChecks, LogOut, Upload } from "lucide-react";
import { NavLink } from "react-router-dom";
import type { UserInfo } from "../types/api";

interface SidebarProps {
  user: UserInfo;
  onLogout: () => void;
}

const NAV_ITEMS = [
  { to: "/tasks", label: "转换任务列表", icon: ListChecks },
  { to: "/new", label: "新建任务", icon: CirclePlus },
  { to: "/uploads", label: "上传任务列表", icon: Upload },
] as const;

export function Sidebar({ user, onLogout }: SidebarProps) {
  const isAdmin = user.role === "admin";
  const initial = (user.username || "?").slice(0, 1).toUpperCase();

  return (
    <aside className="sticky top-0 z-30 flex h-screen w-[60px] shrink-0 flex-col border-r border-[#ececec] bg-[#f9f9f9] md:w-[260px]">
      <div className="flex h-14 items-center gap-2.5 px-3 md:px-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0d0d0d] text-white">
          <AudioLines className="h-4 w-4" />
        </div>
        <div className="hidden min-w-0 md:block">
          <div className="truncate text-[15px] font-semibold tracking-tight text-[#0d0d0d]">
            Voice2Txt
          </div>
          <div className="truncate text-[11px] leading-tight text-[#8f8f8f]">
            本地语音转文字
          </div>
        </div>
      </div>

      <nav className="mt-1 flex-1 space-y-0.5 px-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              title={item.label}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-sm transition md:px-3 ${
                  isActive
                    ? "bg-[#ececec] font-medium text-[#0d0d0d]"
                    : "text-[#5d5d5d] hover:bg-[#f0f0f0] hover:text-[#0d0d0d]"
                }`
              }
            >
              <Icon className="mx-auto h-[18px] w-[18px] shrink-0 md:mx-0" />
              <span className="hidden md:inline">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-[#ececec] p-2 md:p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-1 py-1.5">
          <div className="mx-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-xs font-semibold text-[#0d0d0d] ring-1 ring-[#e5e5e5] md:mx-0">
            {initial}
          </div>
          <div className="hidden min-w-0 flex-1 md:block">
            <div className="truncate text-sm font-medium text-[#0d0d0d]" title={user.username}>
              {user.username}
            </div>
            <div className="truncate text-[11px] text-[#8f8f8f]">
              {isAdmin ? "管理员 · 可管理所有用户" : "普通用户"}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="退出登录"
            className="hidden shrink-0 rounded-lg p-1.5 text-[#8f8f8f] transition hover:bg-[#ececec] hover:text-[#0d0d0d] md:inline-flex"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={onLogout}
          title="退出登录"
          className="mt-1 flex w-full items-center justify-center rounded-xl py-2 text-[#8f8f8f] transition hover:bg-[#ececec] hover:text-[#0d0d0d] md:hidden"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
