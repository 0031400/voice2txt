import type { TaskStatus, UploadStatus } from "../types/api";

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || bytes < 0) return "-";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let val = bytes / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(val >= 100 ? 0 : 1)} ${units[idx]}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return "-";
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function fileNameFromPath(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; badgeClass: string; barClass: string; active: boolean }
> = {
  waiting_upload: {
    label: "等待上传",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    barClass: "bg-amber-400",
    active: true,
  },
  queued: {
    label: "排队中",
    badgeClass: "bg-slate-500/15 text-slate-300 border-slate-500/30",
    barClass: "bg-slate-400",
    active: true,
  },
  extracting: {
    label: "提取音频",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    barClass: "bg-sky-400",
    active: true,
  },
  transcribing: {
    label: "识别转写中",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
    barClass: "bg-indigo-400",
    active: true,
  },
  completed: {
    label: "已完成",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    barClass: "bg-emerald-400",
    active: false,
  },
  failed: {
    label: "失败",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    barClass: "bg-rose-500",
    active: false,
  },
};

export const UPLOAD_STATUS_META: Record<
  UploadStatus,
  { label: string; badgeClass: string }
> = {
  uploading: {
    label: "上传中",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  ready: {
    label: "已就绪",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  failed: {
    label: "失败",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
};
