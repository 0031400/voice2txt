import { useRef, useState } from "react";
import {
  Check,
  CircleAlert,
  CirclePlus,
  FileAudio,
  FileVideo,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { deleteUpload, initUpload, renameUpload, uploadFileContent } from "../services/api";
import type { UploadRecord } from "../types/api";
import { UPLOAD_STATUS_META, formatBytes, formatDuration } from "../lib/format";

interface UploadPanelProps {
  uploads: UploadRecord[];
  showOwner?: boolean;
}

const VIDEO_EXT = /\.(mp4|mkv|mov|avi|flv|wmv|webm|m4v|ts)$/i;

function storedFileName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function UploadPanel({ uploads, showOwner = false }: UploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [clientProgress, setClientProgress] = useState<
    Record<string, { loaded: number; total: number }>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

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
    setError(null);
    setBusyId(upload.id);
    try {
      await deleteUpload(upload.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    } finally {
      setBusyId(null);
    }
  }

  function startRename(upload: UploadRecord) {
    setError(null);
    setEditingId(upload.id);
    setEditName(upload.filename);
  }

  async function confirmRename(upload: UploadRecord) {
    const name = editName.trim();
    if (!name) {
      setError("文件名不能为空");
      return;
    }
    if (name === upload.filename) {
      setEditingId(null);
      return;
    }
    setError(null);
    setBusyId(upload.id);
    try {
      await renameUpload(upload.id, name);
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "重命名失败");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-3xl border border-[#e5e5e5] bg-white p-5 sm:p-6">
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
        className={`flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-3xl border border-dashed px-4 py-12 text-center transition ${
          dragging
            ? "border-[#0d0d0d] bg-[#f4f4f4]"
            : "border-[#d4d4d4] bg-[#fafafa] hover:border-[#8f8f8f] hover:bg-[#f7f7f7]"
        }`}
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#e5e5e5] bg-white text-[#0d0d0d]">
          <Upload className="h-5 w-5" />
        </div>
        <div className="text-sm font-medium text-[#0d0d0d]">
          拖拽音视频文件到此处，或 <span className="underline underline-offset-4">点击选择文件</span>
        </div>
        <div className="max-w-md text-xs leading-relaxed text-[#8f8f8f]">
          文件将保存到服务端 <code className="rounded-md bg-white px-1.5 py-0.5 text-[#5d5d5d] ring-1 ring-[#e5e5e5]">in/&lt;用户名&gt;/&lt;uuid&gt;.&lt;后缀&gt;</code>，可一次选择多个文件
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
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#0d0d0d]">
            文件列表
            <span className="ml-1.5 text-xs font-normal text-[#8f8f8f]">({uploads.length})</span>
          </h2>
          <Link
            to="/new"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3 py-1.5 text-xs font-medium text-[#0d0d0d] transition hover:bg-[#f7f7f7]"
          >
            <CirclePlus className="h-3.5 w-3.5" />
            用这些文件新建任务
          </Link>
        </div>

        {uploads.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#e5e5e5] py-12 text-center text-sm text-[#8f8f8f]">
            还没有上传文件
          </div>
        ) : (
          <ul className="space-y-2">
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
              const isEditing = editingId === up.id;
              const busy = busyId === up.id;
              const inProgress = up.status === "uploading" || up.status === "downloading";

              return (
                <li
                  key={up.id}
                  className="rounded-2xl border border-[#e5e5e5] bg-white px-4 py-3 transition hover:bg-[#fafafa]"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f4f4f4] text-[#5d5d5d]">
                      {isVideo ? <FileVideo className="h-4 w-4" /> : <FileAudio className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            value={editName}
                            autoFocus
                            disabled={busy}
                            onChange={(e) => setEditName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void confirmRename(up);
                              if (e.key === "Escape") setEditingId(null);
                            }}
                            className="min-w-0 flex-1 rounded-xl border border-[#0d0d0d] bg-white px-3 py-1.5 text-sm text-[#0d0d0d] outline-none focus:ring-2 focus:ring-black/5"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void confirmRename(up)}
                            title="保存名称"
                            className="rounded-full bg-[#0d0d0d] p-1.5 text-white transition hover:bg-[#2f2f2f] disabled:opacity-40"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setEditingId(null)}
                            title="取消"
                            className="rounded-full p-1.5 text-[#8f8f8f] transition hover:bg-[#f0f0f0] hover:text-[#0d0d0d] disabled:opacity-40"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="truncate text-sm font-medium text-[#0d0d0d]"
                            title={up.source_url ? `${up.filename}\n${up.source_url}` : up.filename}
                          >
                            {up.filename}
                          </span>
                          {up.source_url && (
                            <span
                              className="shrink-0 rounded-full bg-[#f4f4f4] px-2 py-0.5 text-[10px] font-medium text-[#5d5d5d]"
                              title={up.source_url}
                            >
                              链接下载
                            </span>
                          )}
                          {showOwner && (
                            <span
                              className="shrink-0 rounded-full bg-[#f4f4f4] px-2 py-0.5 text-[10px] font-medium text-[#5d5d5d]"
                              title="文件所属用户"
                            >
                              归属 {up.owner || "未知"}
                            </span>
                          )}
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                          >
                            {inProgress ? `${meta.label} ${pct}%` : meta.label}
                          </span>
                        </div>
                      )}
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#8f8f8f]">
                        <span>
                          {formatBytes(bytes)} / {formatBytes(totalBytes)}
                        </span>
                        {up.audio_duration_seconds != null && (
                          <span>时长 {formatDuration(up.audio_duration_seconds)}</span>
                        )}
                        <span
                          className="font-mono text-[11px] text-[#a3a3a3]"
                          title={`存储路径: ${up.stored_path}`}
                        >
                          存储文件 {storedFileName(up.stored_path)}
                        </span>
                        {up.error && <span className="text-rose-600">{up.error}</span>}
                      </div>
                    </div>
                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={busy || inProgress}
                          onClick={() => startRename(up)}
                          title={inProgress ? "上传/下载中无法重命名" : "重命名"}
                          className="rounded-full p-2 text-[#8f8f8f] transition hover:bg-[#f0f0f0] hover:text-[#0d0d0d] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy || inProgress}
                          onClick={() => void handleDelete(up)}
                          title={inProgress ? "上传/下载中无法删除" : "删除文件"}
                          className="rounded-full p-2 text-[#8f8f8f] transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {inProgress && (
                    <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-[#ececec]">
                      <div
                        className="h-full rounded-full bg-[#0d0d0d] transition-[width] duration-200"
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
