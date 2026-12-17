import { useCallback, useEffect, useState } from "react";
import { Check, CircleAlert, Copy, Download, FileText, X } from "lucide-react";
import { fetchTaskResult, getTaskDownloadUrl } from "../services/api";
import type { TaskRecord, TaskResultResponse } from "../types/api";
import { fileNameFromPath, formatDateTime } from "../lib/format";

interface ResultDrawerProps {
  taskId: string | null;
  task: TaskRecord | null;
  onClose: () => void;
}

export function ResultDrawer({ taskId, task, onClose }: ResultDrawerProps) {
  const [result, setResult] = useState<TaskResultResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const data = await fetchTaskResult(id);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载结果失败");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!taskId) {
      setResult(null);
      return;
    }
    void load(taskId);
  }, [taskId, load]);

  useEffect(() => {
    if (!taskId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [taskId, onClose]);

  if (!taskId) return null;

  async function handleCopy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("浏览器剪贴板不可用，请手动全选复制");
    }
  }

  const title = task?.source_label ? fileNameFromPath(task.source_label) : "转写结果";

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/25 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-sky-100 bg-white shadow-2xl shadow-sky-900/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-sky-100 px-5 py-4">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <FileText className="h-4 w-4 text-sky-500" />
              <span className="truncate" title={title}>
                {title}
              </span>
            </h3>
            <p className="mt-1 truncate text-xs text-slate-400" title={result?.output_path}>
              {result?.output_path ?? task?.output_path ?? ""}
            </p>
            {task && (
              <p className="mt-0.5 text-[11px] text-slate-400">
                完成于 {formatDateTime(task.finished_at)}
                {task.total_seconds != null ? ` · 转写耗时 ${task.total_seconds.toFixed(1)}s` : ""}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-sky-50 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-sky-100/80 bg-sky-50/40 px-5 py-3">
          <button
            type="button"
            disabled={!result}
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700 disabled:opacity-40"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "已复制" : "复制全文"}
          </button>
          <a
            href={getTaskDownloadUrl(taskId)}
            download
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700"
          >
            <Download className="h-3.5 w-3.5" />
            下载文件
          </a>
          {result && (
            <span className="ml-auto text-[11px] text-slate-400">
              {result.content.length.toLocaleString()} 字符 · {result.format.toUpperCase()}
            </span>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              正在读取转写结果...
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600">
              <CircleAlert className="h-4 w-4 shrink-0" />
              {error}
            </div>
          ) : result ? (
            <pre className="whitespace-pre-wrap break-words rounded-2xl border border-sky-100 bg-sky-50/30 p-4 font-sans text-sm leading-7 text-slate-700">
              {result.content || "（结果为空）"}
            </pre>
          ) : null}
        </div>
      </div>
    </div>
  );
}
