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
    badgeClass: "bg-amber-50 text-amber-700 border-amber-100",
    barClass: "bg-[#0d0d0d]",
    active: true,
  },
  queued: {
    label: "排队中",
    badgeClass: "bg-[#f4f4f4] text-[#5d5d5d] border-transparent",
    barClass: "bg-[#b4b4b4]",
    active: true,
  },
  extracting: {
    label: "提取音频",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-100",
    barClass: "bg-[#0d0d0d]",
    active: true,
  },
  transcribing: {
    label: "识别转写中",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-100",
    barClass: "bg-[#0d0d0d]",
    active: true,
  },
  completed: {
    label: "已完成",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-100",
    barClass: "bg-emerald-500",
    active: false,
  },
  failed: {
    label: "失败",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-100",
    barClass: "bg-rose-500",
    active: false,
  },
  cancelled: {
    label: "已取消",
    badgeClass: "bg-[#f4f4f4] text-[#8f8f8f] border-transparent",
    barClass: "bg-[#b4b4b4]",
    active: false,
  },
};

export const UPLOAD_STATUS_META: Record<
  UploadStatus,
  { label: string; badgeClass: string }
> = {
  uploading: {
    label: "上传中",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-100",
  },
  downloading: {
    label: "下载中",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-100",
  },
  ready: {
    label: "已就绪",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-100",
  },
  failed: {
    label: "失败",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-100",
  },
};
