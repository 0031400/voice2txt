import { useRef, useState } from "react";
import { AlertCircle, FileAudio, Trash2, Upload } from "lucide-react";
import { deleteUpload, initUpload, uploadFileContent } from "../services/api";
import type { UploadRecord } from "../types/api";
import { UPLOAD_STATUS_META, formatBytes, formatDuration } from "../lib/format";

interface UploadPanelProps {
  uploads: UploadRecord[];
}

export function UploadPanel({ uploads }: UploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [clientProgress, setClientProgress] = useState<Record<string, { loaded: number; total: number }>>({});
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
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl shadow-black/20">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Upload className="h-4 w-4 text-indigo-300" />
            上传文件
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            支持音视频文件；上传进行中也可在下方创建任务，进度通过 WebSocket 实时推送
          </p>
        </div>
      </div>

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
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition ${
          dragging
            ? "border-indigo-400 bg-indigo-500/10"
            : "border-slate-700 bg-slate-950/40 hover:border-indigo-500/60 hover:bg-slate-900"
        }`}
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-300">
          <Upload className="h-5 w-5" />
        </div>
        <div className="text-sm text-slate-200">
          拖拽文件到此处，或 <span className="text-indigo-300">点击选择文件</span>
        </div>
        <div className="text-xs text-slate-500">m4a / mp3 / wav / mp4 / mkv / mov 等音视频格式</div>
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
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {uploads.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>上传文件列表（{uploads.length}）</span>
            <span>可在下方「创建转换任务」中勾选</span>
          </div>
          <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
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

              return (
                <li
                  key={up.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2.5"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800/80 text-sky-300">
                      <FileAudio className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm text-slate-100" title={up.filename}>
                          {up.filename}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${meta.badgeClass}`}
                        >
                          {up.status === "uploading" ? `${meta.label} ${pct}%` : meta.label}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                        <span>
                          {formatBytes(bytes)} / {formatBytes(totalBytes)}
                        </span>
                        {up.audio_duration_seconds != null && (
                          <span>时长 {formatDuration(up.audio_duration_seconds)}</span>
                        )}
                        {up.error && <span className="text-rose-400">{up.error}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={up.status === "uploading"}
                      onClick={() => void handleDelete(up)}
                      title={up.status === "uploading" ? "上传中无法删除" : "删除上传文件"}
                      className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {up.status === "uploading" && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 to-indigo-400 transition-[width] duration-200"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
