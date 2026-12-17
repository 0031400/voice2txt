import { useState } from "react";
import {
  Braces,
  CircleAlert,
  Clock,
  Download,
  Eye,
  FileAudio,
  FileText,
  HardDrive,
  RotateCcw,
  Server,
  Subtitles,
  Trash2,
  Upload,
} from "lucide-react";
import { deleteTask, getTaskDownloadUrl, retranscribeTask } from "../services/api";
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
  const isCompleted = task.status === "completed";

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

  const progress = Math.max(0, Math.min(100, task.progress_percent));

  return (
    <li
      className={`rounded-2xl border bg-white px-4 py-4 transition ${
        isActive
          ? "border-[#0d0d0d] bg-[#fafafa]"
          : "border-[#e5e5e5] hover:border-[#cfcfcf]"
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f4f4f4] text-[#5d5d5d]">
          {task.source_type === "upload" ? (
            <Upload className="h-4 w-4" />
          ) : (
            <Server className="h-4 w-4" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="truncate text-sm font-medium text-[#0d0d0d]"
              title={task.source_label}
            >
              {task.source_label}
            </span>
            {showOwner && (
              <span
                className="inline-flex shrink-0 items-center rounded-full bg-[#f0f0f0] px-2 py-0.5 text-[10px] font-medium text-[#5d5d5d]"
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
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#e5e5e5] px-2 py-0.5 text-[10px] font-medium uppercase text-[#5d5d5d]">
              <FormatIcon className="h-3 w-3" />
              {task.format}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#8f8f8f]">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatDateTime(task.created_at)}
            </span>
            {task.audio_duration_seconds != null && (
              <span>音频时长 {formatDuration(task.audio_duration_seconds)}</span>
            )}
            {task.file_size_bytes != null && (
              <span className="inline-flex items-center gap-1">
                <HardDrive className="h-3 w-3" />
                {formatBytes(task.file_size_bytes)}
              </span>
            )}
            {isCompleted && task.total_seconds != null && (
              <span className="text-emerald-700">
                转写耗时 {task.total_seconds.toFixed(1)}s
                {task.transcribe_seconds != null
                  ? `（识别 ${task.transcribe_seconds.toFixed(1)}s）`
                  : ""}
              </span>
            )}
          </div>

          <div className="mt-1 text-xs text-[#5d5d5d]">
            {task.status === "failed" && task.error ? (
              <span className="inline-flex items-start gap-1 text-rose-600">
                <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {task.error}
              </span>
            ) : (
              <span>{task.stage_message}</span>
            )}
          </div>

          {statusMeta.active && (
            <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-[#ececec]">
              <div
                className={`h-full rounded-full ${statusMeta.barClass} transition-[width] duration-300`}
                style={{
                  width: `${
                    task.status === "queued" || task.status === "waiting_upload"
                      ? progress > 0
                        ? progress
                        : 8
                      : progress
                  }%`,
                }}
              />
            </div>
          )}

          {isCompleted && task.text_preview && (
            <div className="mt-3 rounded-2xl bg-[#f7f7f7] px-4 py-3 text-[13px] leading-relaxed text-[#5d5d5d]">
              {task.text_preview}
            </div>
          )}

          {isCompleted && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#a3a3a3]">
              <FileAudio className="h-3 w-3 shrink-0" />
              <span className="truncate" title={task.output_path}>
                {task.output_path}
              </span>
            </div>
          )}

          {actionError && <div className="mt-1.5 text-[11px] text-rose-600">{actionError}</div>}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {isCompleted && task.output_exists && (
              <>
                <button
                  type="button"
                  onClick={onOpenResult}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0d0d0d] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#2f2f2f]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  查看结果
                </button>
                <a
                  href={getTaskDownloadUrl(task.id)}
                  download
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0d0d0d] transition hover:bg-[#f7f7f7]"
                >
                  <Download className="h-3.5 w-3.5" />
                  下载
                </a>
              </>
            )}
            {!isRunning && task.status !== "waiting_upload" && task.input_exists && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRetranscribe()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1.5 text-xs text-[#5d5d5d] transition hover:bg-[#f7f7f7] hover:text-[#0d0d0d] disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                按相同参数重新转写
              </button>
            )}
            <button
              type="button"
              disabled={busy || isRunning || task.status === "waiting_upload"}
              onClick={() => void handleDelete()}
              title={isRunning ? "正在执行的任务无法删除" : "删除任务记录"}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-[#8f8f8f] transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}
