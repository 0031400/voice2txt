import { useState } from "react";
import {
  AlertCircle,
  Braces,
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
  isActive: boolean;
  onOpenResult: () => void;
}

const FORMAT_ICON: Record<TaskFormat, typeof FileText> = {
  txt: FileText,
  srt: Subtitles,
  json: Braces,
};

export function TaskCard({ task, isActive, onOpenResult }: TaskCardProps) {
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
      className={`rounded-2xl border px-4 py-3.5 transition ${
        isActive
          ? "border-indigo-500/50 bg-indigo-500/[0.05]"
          : "border-slate-800 bg-slate-950/40 hover:border-slate-700/80"
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            task.source_type === "upload"
              ? "bg-indigo-500/15 text-indigo-300"
              : "bg-sky-500/15 text-sky-300"
          }`}
        >
          {task.source_type === "upload" ? (
            <Upload className="h-4 w-4" />
          ) : (
            <Server className="h-4 w-4" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="truncate text-sm font-medium text-slate-100"
              title={task.source_label}
            >
              {task.source_label}
            </span>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${statusMeta.badgeClass}`}
            >
              {statusMeta.active && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
              )}
              {statusMeta.label}
              {statusMeta.active && task.status !== "queued" && task.status !== "waiting_upload"
                ? ` ${progress}%`
                : ""}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 text-[10px] uppercase text-slate-400">
              <FormatIcon className="h-3 w-3" />
              {task.format}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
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
              <span className="text-emerald-400/80">
                转写耗时 {task.total_seconds.toFixed(1)}s
                {task.transcribe_seconds != null
                  ? `（识别 ${task.transcribe_seconds.toFixed(1)}s）`
                  : ""}
              </span>
            )}
          </div>

          <div className="mt-1 text-xs text-slate-400">
            {task.status === "failed" && task.error ? (
              <span className="inline-flex items-start gap-1 text-rose-300">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {task.error}
              </span>
            ) : (
              <span>{task.stage_message}</span>
            )}
          </div>

          {statusMeta.active && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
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
            <div className="mt-2 rounded-xl border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-xs leading-relaxed text-slate-400">
              {task.text_preview}
            </div>
          )}

          {isCompleted && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600">
              <FileAudio className="h-3 w-3 shrink-0" />
              <span className="truncate" title={task.output_path}>
                {task.output_path}
              </span>
            </div>
          )}

          {actionError && (
            <div className="mt-1.5 text-[11px] text-rose-400">{actionError}</div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {isCompleted && task.output_exists && (
              <>
                <button
                  type="button"
                  onClick={onOpenResult}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500/90 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-400"
                >
                  <Eye className="h-3.5 w-3.5" />
                  查看结果
                </button>
                <a
                  href={getTaskDownloadUrl(task.id)}
                  download
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-200"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-600 hover:text-slate-100 disabled:opacity-40"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs text-slate-500 transition hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-40"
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
