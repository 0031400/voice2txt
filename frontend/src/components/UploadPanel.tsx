import { useRef, useState } from "react";
import {
  CircleAlert,
  CirclePlus,
  FileAudio,
  FileVideo,
  Trash2,
  Upload,
} from "lucide-react";
import { Link } from "react-router-dom";
import { deleteUpload, initUpload, uploadFileContent } from "../services/api";
import type { UploadRecord } from "../types/api";
import { UPLOAD_STATUS_META, formatBytes, formatDuration } from "../lib/format";

interface UploadPanelProps {
  uploads: UploadRecord[];
  showOwner?: boolean;
}

const VIDEO_EXT = /\.(mp4|mkv|mov|avi|flv|wmv|webm|m4v|ts)$/i;

export function UploadPanel({ uploads, showOwner = false }: UploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [clientProgress, setClientProgress] = useState<
    Record<string, { loaded: number; total: number }>
  >({});
  const [error, setError] = useState<string | null>(null);

  async function startUploads(fileList: FileList | File[] | null) {
    if (!fileList) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setError(null);

    for (const file of files) {
      let uploadId: string | null = null;
      try {
        const { upload } = await initUpload(file.name, file.size);
        uploadId = upload.id;
        setClientProgress((prev) => ({
          ...prev,
          [upload.id]: { loaded: 0, total: file.size },
        }));
        await uploadFileContent(upload.id, file, (loaded, total) => {
          setClientProgress((prev) => ({
            ...prev,
            [upload.id]: { loaded, total },
          }));
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : `上传失败: ${file.name}`);
      } finally {
        if (uploadId) {
          const id = uploadId;
          setClientProgress((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
        }
      }
    }
  }

  async function handleDelete(upload: UploadRecord) {
    try {
      await deleteUpload(upload.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  }

  return (
    <section className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm shadow-sky-900/5 sm:p-6">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void startUploads(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition ${
          dragging
            ? "border-sky-400 bg-sky-50"
            : "border-sky-200 bg-sky-50/40 hover:border-sky-300 hover:bg-sky-50/80"
        }`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-100 text-sky-500">
          <Upload className="h-5 w-5" />
        </div>
        <div className="text-sm font-medium text-slate-700">
          拖拽音视频文件到此处，或 <span className="text-sky-600">点击选择文件</span>
        </div>
        <div className="text-xs text-slate-400">
          支持 m4a / mp3 / wav / mp4 / mkv / mov 等格式，可一次选择多个文件
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            void startUploads(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-700">
            上传记录
            <span className="ml-1.5 text-xs font-normal text-slate-400">({uploads.length})</span>
          </h2>
          <Link
            to="/new"
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 transition hover:bg-sky-100"
          >
            <CirclePlus className="h-3.5 w-3.5" />
            用这些文件新建任务
          </Link>
        </div>

        {uploads.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-sky-200 py-12 text-center text-sm text-slate-400">
            还没有上传文件
          </div>
        ) : (
          <ul className="space-y-2.5">
            {uploads.map((up) => {
              const meta = UPLOAD_STATUS_META[up.status];
              const local = clientProgress[up.id];
              const pct =
                up.status === "ready"
                  ? 100
                  : local && local.total > 0
                    ? Math.min(99, Math.round((local.loaded / local.total) * 100))
                    : up.progress_percent;
              const bytes =
                up.status === "uploading" && local ? local.loaded : up.uploaded_bytes;
              const totalBytes = up.file_size_bytes || (local ? local.total : 0);
              const isVideo = VIDEO_EXT.test(up.filename);

              return (
                <li
                  key={up.id}
                  className="rounded-2xl border border-sky-100 bg-white px-4 py-3 transition hover:border-sky-200"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-500">
                      {isVideo ? <FileVideo className="h-4 w-4" /> : <FileAudio className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="truncate text-sm font-medium text-slate-700"
                          title={up.filename}
                        >
                          {up.filename}
                        </span>
                        {showOwner && (
                          <span
                            className="shrink-0 rounded-full border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-600"
                            title="上传所属用户"
                          >
                            归属 {up.owner || "未知"}
                          </span>
                        )}
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                        >
                          {up.status === "uploading" ? `${meta.label} ${pct}%` : meta.label}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-400">
                        <span>
                          {formatBytes(bytes)} / {formatBytes(totalBytes)}
                        </span>
                        {up.audio_duration_seconds != null && (
                          <span>时长 {formatDuration(up.audio_duration_seconds)}</span>
                        )}
                        {up.error && <span className="text-rose-500">{up.error}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={up.status === "uploading"}
                      onClick={() => void handleDelete(up)}
                      title={up.status === "uploading" ? "上传中无法删除" : "删除上传文件"}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {up.status === "uploading" && (
                    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-sky-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-500 transition-[width] duration-200"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
