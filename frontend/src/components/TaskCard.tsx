import { useState } from "react";
import {
  Braces,
  Clock,
  Download,
  Eye,
  FileText,
  RotateCcw,
  Server,
  Square,
  Subtitles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { cancelTask, deleteTask, getTaskDownloadUrl, retranscribeTask } from "../services/api";
import type { TaskFormat, TaskRecord } from "../types/api";
import {
  TASK_STATUS_META,
  formatBytes,
  formatDateTime,
  formatDuration,
} from "../lib/format";

interface TaskCardProps {
  task: TaskRecord;
  showOwner?: boolean;
  isActive: boolean;
  onOpenResult: () => void;
}

const FORMAT_ICON: Record<TaskFormat, typeof FileText> = {
  txt: FileText,
  srt: Subtitles,
  json: Braces,
};

export function TaskCard({ task, showOwner = false, isActive, onOpenResult }: TaskCardProps) {
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const statusMeta = TASK_STATUS_META[task.status];
  const FormatIcon = FORMAT_ICON[task.format];
  const isRunning = task.status === "extracting" || task.status === "transcribing";
  const isWaitingOrQueued = task.status === "waiting_upload" || task.status === "queued";
  const isActiveStatus = isRunning || isWaitingOrQueued;
  const isCompleted = task.status === "completed";
  const progress = Math.max(0, Math.min(100, task.progress_percent));
  const barWidth =
    task.status === "queued" || task.status === "waiting_upload"
      ? progress > 0
        ? progress
        : 8
      : progress;

  async function handleDelete() {
    setActionError(null);
    setBusy(true);
    try {
      await deleteTask(task.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "删除失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleRetranscribe() {
    setActionError(null);
    setBusy(true);
    try {
      await retranscribeTask(task.id, {
        format: task.format,
        timestamps: task.timestamps,
        hotword: task.hotword,
        batch_size_s: task.batch_size_s,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "重新转写失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    setActionError(null);
    setBusy(true);
    try {
      await cancelTask(task.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "取消失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li
      className={`flex items-center gap-3 rounded-2xl border bg-white px-3.5 py-2.5 transition ${
        isActive
          ? "border-[#0d0d0d] bg-[#fafafa]"
          : "border-[#e5e5e5] hover:bg-[#fafafa]"
      }`}
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f4f4f4] text-[#5d5d5d]">
        {task.source_type === "upload" ? (
          <Upload className="h-4 w-4" />
        ) : (
          <Server className="h-4 w-4" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className="truncate text-sm font-medium text-[#0d0d0d]"
            title={task.source_label}
          >
            {task.source_label}
          </span>
          {showOwner && (
            <span
              className="hidden shrink-0 rounded-full bg-[#f0f0f0] px-2 py-0.5 text-[10px] font-medium text-[#5d5d5d] sm:inline"
              title="任务所属用户"
            >
              归属 {task.owner || "未知"}
            </span>
          )}
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.badgeClass}`}
          >
            {statusMeta.active && (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
            )}
            {statusMeta.label}
            {statusMeta.active && task.status !== "queued" && task.status !== "waiting_upload"
              ? ` ${progress}%`
              : ""}
          </span>
          <span className="hidden shrink-0 items-center gap-1 rounded-full border border-[#e5e5e5] px-2 py-0.5 text-[10px] font-medium uppercase text-[#5d5d5d] sm:inline-flex">
            <FormatIcon className="h-3 w-3" />
            {task.format}
          </span>
          {statusMeta.active && (
            <span className="hidden h-1 w-16 shrink-0 overflow-hidden rounded-full bg-[#ececec] md:inline-block">
              <span
                className={`block h-full rounded-full ${statusMeta.barClass} transition-[width] duration-300`}
                style={{ width: `${barWidth}%` }}
              />
            </span>
          )}
        </div>

        <div className="mt-0.5 flex items-center gap-3 overflow-hidden whitespace-nowrap text-[11px] text-[#8f8f8f]">
          <span className="inline-flex shrink-0 items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatDateTime(task.created_at)}
          </span>
          {task.audio_duration_seconds != null && (
            <span className="hidden shrink-0 sm:inline">
              时长 {formatDuration(task.audio_duration_seconds)}
            </span>
          )}
          {task.file_size_bytes != null && (
            <span className="hidden shrink-0 md:inline">{formatBytes(task.file_size_bytes)}</span>
          )}
          {isCompleted && task.total_seconds != null && (
            <span className="hidden shrink-0 text-emerald-700 lg:inline">
              耗时 {task.total_seconds.toFixed(1)}s
            </span>
          )}
          {actionError ? (
            <span className="truncate text-rose-600" title={actionError}>
              {actionError}
            </span>
          ) : task.status === "failed" && task.error ? (
            <span className="truncate text-rose-600" title={task.error}>
              {task.error}
            </span>
          ) : (
            <span className="truncate" title={task.stage_message}>
              {task.stage_message}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {isCompleted && task.output_exists && (
          <>
            <button
              type="button"
              onClick={onOpenResult}
              title="查看结果"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0d0d0d] px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#2f2f2f] sm:px-3"
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">查看结果</span>
            </button>
            <a
              href={getTaskDownloadUrl(task.id)}
              download
              title="下载"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0d0d0d] transition hover:bg-[#f7f7f7] sm:px-3"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">下载</span>
            </a>
          </>
        )}
        {!isRunning && task.status !== "waiting_upload" && task.input_exists && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRetranscribe()}
            title="按相同参数重新转写"
            className="rounded-full border border-[#e5e5e5] bg-white p-1.5 text-[#5d5d5d] transition hover:bg-[#f7f7f7] hover:text-[#0d0d0d] disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
        {isActiveStatus && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCancel()}
            title={isWaitingOrQueued ? "取消任务" : "停止任务"}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0d0d0d] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 sm:px-3"
          >
            {isWaitingOrQueued ? (
              <X className="h-3.5 w-3.5" />
            ) : (
              <Square className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isWaitingOrQueued ? "取消" : "停止"}</span>
          </button>
        )}
        <button
          type="button"
          disabled={busy || isRunning || task.status === "waiting_upload"}
          onClick={() => void handleDelete()}
          title={isRunning ? "正在执行的任务无法删除" : "删除任务"}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs text-[#8f8f8f] transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">删除</span>
        </button>
      </div>
    </li>
  );
}
