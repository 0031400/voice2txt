import { useMemo, useState } from "react";
import {
  Braces,
  Check,
  CircleAlert,
  CirclePlus,
  FileAudio,
  FileVideo,
  FileText,
  FolderOpen,
  Play,
  Plus,
  RotateCcw,
  Server,
  Subtitles,
  Upload,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { createTasks } from "../services/api";
import type { HealthInfo, TaskFormat, UploadRecord } from "../types/api";
import { formatBytes, formatDuration } from "../lib/format";
import { FsBrowserModal } from "./FsBrowserModal";

interface CreateTaskPanelProps {
  uploads: UploadRecord[];
  health: HealthInfo | null;
  isAdmin: boolean;
}

const FORMAT_META: Record<TaskFormat, { label: string; hint: string; icon: typeof FileText }> = {
  txt: { label: "TXT 纯文本", hint: "整段文本", icon: FileText },
  srt: { label: "SRT 字幕", hint: "带句级时间轴", icon: Subtitles },
  json: { label: "JSON 原始结果", hint: "含完整时间戳", icon: Braces },
};

const VIDEO_EXT = /\.(mp4|mkv|mov|avi|flv|wmv|webm|m4v|ts)$/i;

export function CreateTaskPanel({ uploads, health, isAdmin }: CreateTaskPanelProps) {
  const [selectedUploadIds, setSelectedUploadIds] = useState<Set<string>>(new Set());
  const [localPaths, setLocalPaths] = useState<string[]>([]);
  const [pathInput, setPathInput] = useState("");
  const [recursive, setRecursive] = useState(false);
  const [format, setFormat] = useState<TaskFormat>("txt");
  const [timestamps, setTimestamps] = useState(false);
  const [hotword, setHotword] = useState("");
  const [batchSizeS, setBatchSizeS] = useState(180);
  const [outputDir, setOutputDir] = useState("");
  const [browserMode, setBrowserMode] = useState<"files" | "dir" | null>(null);
  const [browserInitialPath, setBrowserInitialPath] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectableUploads = useMemo(
    () => uploads.filter((u) => u.status !== "failed"),
    [uploads],
  );
  const selectedUploads = useMemo(
    () => selectableUploads.filter((u) => selectedUploadIds.has(u.id)),
    [selectableUploads, selectedUploadIds],
  );

  const extraPaths = useMemo(
    () =>
      pathInput
        .split(/\r?\n/)
        .map((s) => s.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean),
    [pathInput],
  );

  const totalSources = selectedUploads.length + localPaths.length + extraPaths.length;

  function toggleUpload(id: string) {
    setSelectedUploadIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addLocalPath(raw: string) {
    const cleaned = raw.trim().replace(/^["']|["']$/g, "");
    if (!cleaned) return;
    setLocalPaths((prev) => (prev.includes(cleaned) ? prev : [...prev, cleaned]));
  }

  function handleAddPathInput() {
    if (!pathInput.trim()) return;
    for (const p of extraPaths) addLocalPath(p);
    setPathInput("");
  }

  async function handleSubmit() {
    setError(null);
    setNotice(null);
    if (totalSources === 0) {
      setError("请至少勾选一个上传文件，或填写一个服务端本机路径");
      return;
    }
    setSubmitting(true);
    try {
      const uploadIds = selectedUploads.map((u) => u.id);
      const res = await createTasks({
        upload_ids: uploadIds,
        local_paths: isAdmin ? [...localPaths, ...extraPaths] : [],
        output_dir: isAdmin ? outputDir.trim() : "",
        format,
        timestamps: format === "txt" ? timestamps : false,
        hotword: hotword.trim(),
        batch_size_s: batchSizeS,
        recursive: isAdmin ? recursive : false,
      });
      const waiting = res.created.filter((t) => t.status === "waiting_upload").length;
      setNotice(
        waiting > 0
          ? `已创建 ${res.count} 个任务（其中 ${waiting} 个等待上传完成后自动开始），可在「转换任务列表」查看实时进展`
          : `已创建 ${res.count} 个任务，可在「转换任务列表」查看实时进展`,
      );
      setSelectedUploadIds(new Set());
      setLocalPaths([]);
      setPathInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建任务失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* 1. 输入来源 */}
      <section className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm shadow-sky-900/5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-100 text-xs font-semibold text-sky-600">
            1
          </span>
          <h2 className="text-sm font-semibold text-slate-700">选择输入来源</h2>
          <span className="ml-auto text-xs text-slate-400">
            已选 {totalSources} 个来源（上传 {selectedUploads.length} · 本机路径{" "}
            {localPaths.length + extraPaths.length}）
          </span>
        </div>

        <div className={`grid grid-cols-1 gap-6 ${isAdmin ? "md:grid-cols-2" : ""}`}>
          {/* 上传文件 */}
          <div className="min-w-0">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <Upload className="h-3.5 w-3.5 text-sky-500" />
                上传文件（{selectedUploads.length}/{selectableUploads.length}）
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                {selectableUploads.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedUploadIds(new Set(selectableUploads.map((u) => u.id)))
                      }
                      className="font-medium text-sky-600 hover:text-sky-700"
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUploadIds(new Set())}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      清空
                    </button>
                  </>
                )}
                <Link to="/uploads" className="font-medium text-sky-600 hover:text-sky-700">
                  去上传
                </Link>
              </div>
            </div>

            {selectableUploads.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-sky-200 bg-sky-50/40 px-3 py-8 text-center text-xs text-slate-400">
                <span>还没有可用的上传文件</span>
                <Link to="/uploads" className="font-medium text-sky-600 hover:text-sky-700">
                  前往上传任务列表
                </Link>
              </div>
            ) : (
              <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {selectableUploads.map((up) => {
                  const checked = selectedUploadIds.has(up.id);
                  const isVideo = VIDEO_EXT.test(up.filename);
                  return (
                    <li key={up.id}>
                      <button
                        type="button"
                        onClick={() => toggleUpload(up.id)}
                        className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                          checked
                            ? "border-sky-400 bg-sky-50"
                            : "border-sky-100 bg-white hover:border-sky-200 hover:bg-sky-50/40"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                            checked
                              ? "border-sky-500 bg-sky-500 text-white"
                              : "border-slate-300 bg-white"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <span className="shrink-0 text-sky-500">
                          {isVideo ? (
                            <FileVideo className="h-4 w-4" />
                          ) : (
                            <FileAudio className="h-4 w-4" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className="block truncate text-sm text-slate-700"
                            title={up.filename}
                          >
                            {up.filename}
                          </span>
                          <span className="block text-[11px] text-slate-400">
                            {up.status === "uploading" ? (
                              <span className="text-amber-600">
                                上传中 {up.progress_percent}% · 可先建任务，传完自动转写
                              </span>
                            ) : (
                              <>
                                {formatBytes(up.file_size_bytes)}
                                {up.audio_duration_seconds != null &&
                                  ` · 时长 ${formatDuration(up.audio_duration_seconds)}`}
                              </>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* 服务端本机路径（仅管理员） */}
          {isAdmin && (
          <div className="min-w-0 md:border-l md:border-sky-100 md:pl-6">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <Server className="h-3.5 w-3.5 text-sky-500" />
                服务端本机路径（文件或文件夹）
              </span>
              <button
                type="button"
                onClick={() => {
                  setBrowserInitialPath(pathInput.trim() || "");
                  setBrowserMode("files");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 transition hover:bg-sky-100"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                浏览服务端
              </button>
            </div>

            {localPaths.length > 0 && (
              <ul className="mb-2 flex flex-col gap-1.5">
                {localPaths.map((p) => (
                  <li
                    key={p}
                    className="flex items-center gap-1.5 rounded-lg border border-sky-100 bg-sky-50/60 px-2.5 py-1.5 text-xs text-sky-800"
                  >
                    <span className="min-w-0 flex-1 truncate" title={p}>
                      {p}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLocalPaths((prev) => prev.filter((x) => x !== p))}
                      className="shrink-0 rounded p-0.5 text-sky-400 transition hover:bg-sky-100 hover:text-sky-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex gap-2">
              <textarea
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                rows={3}
                placeholder={"D:\\file\\download\\example.mp4\n或目录路径，每行一个"}
                className="min-h-[78px] min-w-0 flex-1 resize-y rounded-xl border border-sky-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none placeholder:text-slate-300 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
              />
              <button
                type="button"
                onClick={handleAddPathInput}
                className="inline-flex shrink-0 items-center gap-1 self-start rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-700 transition hover:bg-sky-100"
              >
                <Plus className="h-3.5 w-3.5" />
                添加
              </button>
            </div>
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-500">
              <input
                type="checkbox"
                checked={recursive}
                onChange={(e) => setRecursive(e.target.checked)}
                className="h-3.5 w-3.5 accent-sky-500"
              />
              路径为文件夹时递归扫描子目录中的音视频文件
            </label>
          </div>
          )}
        </div>
      </section>

      {/* 2. 转写参数 */}
      <section className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm shadow-sky-900/5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-100 text-xs font-semibold text-sky-600">
            2
          </span>
          <h2 className="text-sm font-semibold text-slate-700">转写参数</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <span className="mb-2 block text-xs font-medium text-slate-600">输出格式</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(Object.keys(FORMAT_META) as TaskFormat[]).map((f) => {
                const meta = FORMAT_META[f];
                const Icon = meta.icon;
                const active = format === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFormat(f)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                      active
                        ? "border-sky-400 bg-sky-50 text-sky-700 ring-2 ring-sky-100"
                        : "border-sky-100 bg-white text-slate-600 hover:border-sky-200"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <Icon className="h-4 w-4" />
                      {meta.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-400">{meta.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label
            className={`flex items-center gap-2.5 rounded-xl border border-sky-100 bg-sky-50/40 px-3.5 py-2.5 text-xs ${
              format === "txt" ? "text-slate-600" : "text-slate-300"
            }`}
          >
            <input
              type="checkbox"
              disabled={format !== "txt"}
              checked={timestamps && format === "txt"}
              onChange={(e) => setTimestamps(e.target.checked)}
              className="h-3.5 w-3.5 accent-sky-500 disabled:opacity-40"
            />
            TXT 输出附带每句时间戳
          </label>

          <label className="flex items-center justify-between gap-2 rounded-xl border border-sky-100 bg-sky-50/40 px-3.5 py-2.5 text-xs text-slate-600">
            <span>批处理时长（秒）</span>
            <input
              type="number"
              min={30}
              max={600}
              step={30}
              value={batchSizeS}
              onChange={(e) => setBatchSizeS(Number(e.target.value) || 180)}
              className="w-24 rounded-lg border border-sky-200 bg-white px-2 py-1 text-center text-xs text-slate-700 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
            />
          </label>

          <div className="sm:col-span-2">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">
              热词（可选，空格分隔）
            </span>
            <input
              value={hotword}
              onChange={(e) => setHotword(e.target.value)}
              placeholder="例如：Paraformer FunASR 专有名词"
              className="w-full rounded-xl border border-sky-200 bg-white px-3.5 py-2 text-sm text-slate-700 outline-none placeholder:text-slate-300 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
            />
          </div>

          {isAdmin ? (
            <div className="sm:col-span-2">
              <span className="mb-1.5 block text-xs font-medium text-slate-600">
                服务端输出目录（留空默认 {health?.default_out_dir ?? "out"}）
              </span>
              <div className="flex gap-2">
                <input
                  value={outputDir}
                  onChange={(e) => setOutputDir(e.target.value)}
                  placeholder={health?.default_out_dir ?? "默认 out 目录"}
                  className="min-w-0 flex-1 rounded-xl border border-sky-200 bg-white px-3.5 py-2 text-sm text-slate-700 outline-none placeholder:text-slate-300 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    setBrowserInitialPath(outputDir.trim() || "");
                    setBrowserMode("dir");
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-medium text-sky-700 transition hover:bg-sky-100"
                >
                  <FolderOpen className="h-4 w-4" />
                  浏览
                </button>
              </div>
            </div>
          ) : (
            <div className="sm:col-span-2 rounded-xl border border-sky-100 bg-sky-50/40 px-3.5 py-2.5 text-xs text-slate-500">
              输出目录：服务端默认 <code className="rounded bg-white px-1 py-0.5 text-sky-600">out</code>{" "}
              目录（普通账号仅支持上传文件创建任务）
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <Check className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-white px-5 py-4 shadow-sm shadow-sky-900/5">
        <button
          type="button"
          onClick={() => {
            setSelectedUploadIds(new Set());
            setLocalPaths([]);
            setPathInput("");
          }}
          disabled={totalSources === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 px-3.5 py-2 text-xs font-medium text-slate-500 transition hover:bg-sky-50 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重置选择
        </button>
        <button
          type="button"
          disabled={submitting || totalSources === 0}
          onClick={() => void handleSubmit()}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-500 px-5 py-2.5 text-sm font-medium text-white shadow-md shadow-sky-500/25 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {submitting ? (
            <>
              <CirclePlus className="h-4 w-4" />
              正在创建...
            </>
          ) : (
            <>
              <Play className="h-4 w-4" />
              创建转换任务{totalSources > 0 ? ` (${totalSources})` : ""}
            </>
          )}
        </button>
      </div>

      <FsBrowserModal
        open={browserMode !== null}
        mode={browserMode ?? "files"}
        initialPath={browserInitialPath}
        onClose={() => setBrowserMode(null)}
        onPickFiles={(paths) => {
          setLocalPaths((prev) => Array.from(new Set([...prev, ...paths])));
        }}
        onPickDir={(path) => setOutputDir(path)}
      />
    </div>
  );
}
