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
    <div className="fixed inset-0 z-40 flex justify-end bg-black/35 backdrop-blur-sm" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-[#ececec] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#ececec] px-6 py-5">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#0d0d0d]">
              <FileText className="h-4 w-4 text-[#5d5d5d]" />
              <span className="truncate" title={title}>
                {title}
              </span>
            </h3>
            <p className="mt-1 truncate text-xs text-[#8f8f8f]" title={result?.output_path}>
              {result?.output_path ?? task?.output_path ?? ""}
            </p>
            {task && (
              <p className="mt-0.5 text-[11px] text-[#a3a3a3]">
                完成于 {formatDateTime(task.finished_at)}
                {task.total_seconds != null ? ` · 转写耗时 ${task.total_seconds.toFixed(1)}s` : ""}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#8f8f8f] transition hover:bg-[#f4f4f4] hover:text-[#0d0d0d]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-[#f0f0f0] px-6 py-3">
          <button
            type="button"
            disabled={!result}
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0d0d0d] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#2f2f2f] disabled:opacity-40"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "已复制" : "复制全文"}
          </button>
          <a
            href={getTaskDownloadUrl(taskId)}
            download
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0d0d0d] transition hover:bg-[#f7f7f7]"
          >
            <Download className="h-3.5 w-3.5" />
            下载文件
          </a>
          {result && (
            <span className="ml-auto text-[11px] text-[#a3a3a3]">
              {result.content.length.toLocaleString()} 字符 · {result.format.toUpperCase()}
            </span>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-[#fafafa] p-6">
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-[#8f8f8f]">
              正在读取转写结果...
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <CircleAlert className="h-4 w-4 shrink-0" />
              {error}
            </div>
          ) : result ? (
            <pre className="whitespace-pre-wrap break-words rounded-2xl border border-[#e5e5e5] bg-white p-5 font-sans text-[15px] leading-8 text-[#0d0d0d]">
              {result.content || "（结果为空）"}
            </pre>
          ) : null}
        </div>
      </div>
    </div>
  );
}
