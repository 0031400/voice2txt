import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleAlert,
  FileAudio,
  FileVideo,
  Folder,
  FolderOpen,
  RefreshCw,
  X,
} from "lucide-react";
import { browseServerFs } from "../services/api";
import type { FsBrowseResponse, FsEntry } from "../types/api";
import { formatBytes } from "../lib/format";

interface FsBrowserModalProps {
  open: boolean;
  mode: "files" | "dir";
  initialPath?: string;
  onClose: () => void;
  onPickFiles?: (paths: string[]) => void;
  onPickDir?: (path: string) => void;
}

const VIDEO_EXT = /\.(mp4|mkv|mov|avi|flv|wmv|webm|m4v|ts)$/i;

export function FsBrowserModal({
  open,
  mode,
  initialPath = "",
  onClose,
  onPickFiles,
  onPickDir,
}: FsBrowserModalProps) {
  const [data, setData] = useState<FsBrowseResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pathInput, setPathInput] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const load = useCallback(async (path: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await browseServerFs(path);
      setData(res);
      setPathInput(res.current_path);
      setSelected(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : "读取目录失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void load(initialPath);
  }, [open, initialPath, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function toggleSelect(path: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function handleEntryClick(entry: FsEntry) {
    if (entry.is_dir) {
      void load(entry.path);
      return;
    }
    if (mode === "files" && entry.is_media) {
      toggleSelect(entry.path);
    }
  }

  function handleConfirm() {
    if (mode === "files") {
      if (selected.size === 0) return;
      onPickFiles?.(Array.from(selected));
    } else if (data?.current_path) {
      onPickDir?.(data.current_path);
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-sm">
      <div className="flex h-[80vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-2xl shadow-sky-900/15">
        <div className="flex items-center justify-between border-b border-sky-100 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              {mode === "files" ? "选择服务端本机音视频文件" : "选择服务端输出目录"}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {mode === "files" ? "可多选媒体文件；点击文件夹进入目录" : "进入目标目录后点击确认"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-sky-50 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-sky-100/80 bg-sky-50/40 px-5 py-3">
          {data?.shortcuts.map((sc) => (
            <button
              key={sc.path}
              type="button"
              onClick={() => void load(sc.path)}
              className="rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-xs text-sky-700 transition hover:bg-sky-50"
              title={sc.path}
            >
              {sc.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 border-b border-sky-100/80 px-5 py-3">
          <button
            type="button"
            disabled={!data?.parent_path}
            onClick={() => data?.parent_path && void load(data.parent_path)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            上一级
          </button>
          <input
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void load(pathInput.trim());
            }}
            placeholder="输入服务端目录路径，例如 D:\file\download"
            className="min-w-0 flex-1 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none placeholder:text-slate-300 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
          />
          <button
            type="button"
            onClick={() => void load(pathInput.trim())}
            className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-sky-600"
          >
            前往
          </button>
          <button
            type="button"
            onClick={() => void load(data?.current_path ?? "")}
            className="rounded-lg border border-sky-200 p-1.5 text-slate-500 transition hover:bg-sky-50"
            title="刷新"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
            <CircleAlert className="h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          {loading && !data ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              正在读取目录...
            </div>
          ) : data && data.entries.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-400">
              目录为空（无子目录或媒体文件）
            </div>
          ) : (
            <ul className="space-y-0.5">
              {data?.entries.map((entry) => {
                const isSelected = selected.has(entry.path);
                const isMedia = !entry.is_dir && entry.is_media;
                const disabled = !entry.is_dir && !isMedia;
                return (
                  <li key={entry.path}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleEntryClick(entry)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                        isSelected
                          ? "bg-sky-50 text-sky-800"
                          : "text-slate-700 hover:bg-sky-50/70"
                      } disabled:cursor-not-allowed disabled:opacity-40`}
                    >
                      {entry.is_dir ? (
                        <FolderOpen className="h-4 w-4 shrink-0 text-amber-400" />
                      ) : VIDEO_EXT.test(entry.name) ? (
                        <FileVideo className="h-4 w-4 shrink-0 text-sky-500" />
                      ) : (
                        <FileAudio className="h-4 w-4 shrink-0 text-emerald-500" />
                      )}
                      <span className="min-w-0 flex-1 truncate" title={entry.path}>
                        {entry.name}
                      </span>
                      {!entry.is_dir && entry.size_bytes != null && (
                        <span className="shrink-0 text-xs text-slate-400">
                          {formatBytes(entry.size_bytes)}
                        </span>
                      )}
                      {entry.is_dir ? (
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                      ) : mode === "files" && isMedia ? (
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            isSelected
                              ? "border-sky-500 bg-sky-500 text-white"
                              : "border-slate-300 bg-white"
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3" />}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-sky-100 px-5 py-3.5">
          <div className="min-w-0 flex-1 truncate text-xs text-slate-400" title={data?.current_path}>
            {mode === "files"
              ? `已选 ${selected.size} 个文件`
              : `当前目录：${data?.current_path || "-"}`}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-sky-200 px-3.5 py-1.5 text-sm text-slate-600 transition hover:bg-sky-50"
            >
              取消
            </button>
            <button
              type="button"
              disabled={mode === "files" ? selected.size === 0 : !data?.current_path}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Folder className="h-4 w-4" />
              {mode === "files" ? `添加所选 (${selected.size})` : "选择当前目录"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
