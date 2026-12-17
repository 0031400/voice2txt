import { useMemo, useState } from "react";
import {
  AlertCircle,
  Braces,
  Check,
  FileText,
  FolderOpen,
  Play,
  Plus,
  Server,
  Subtitles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { createTasks } from "../services/api";
import type { HealthInfo, TaskFormat, UploadRecord } from "../types/api";
import { formatBytes, formatDuration } from "../lib/format";
import { FsBrowserModal } from "./FsBrowserModal";

interface CreateTaskPanelProps {
  uploads: UploadRecord[];
  health: HealthInfo | null;
}

const FORMAT_META: Record<TaskFormat, { label: string; hint: string; icon: typeof FileText }> = {
  txt: { label: "TXT 纯文本", hint: "整段文本", icon: FileText },
  srt: { label: "SRT 字幕", hint: "带句级时间轴", icon: Subtitles },
  json: { label: "JSON 原始结果", hint: "含完整时间戳", icon: Braces },
};

export function CreateTaskPanel({ uploads, health }: CreateTaskPanelProps) {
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
        local_paths: [...localPaths, ...extraPaths],
        output_dir: outputDir.trim(),
        format,
        timestamps: format === "txt" ? timestamps : false,
        hotword: hotword.trim(),
        batch_size_s: batchSizeS,
        recursive,
      });
      const waiting = res.created.filter((t) => t.status === "waiting_upload").length;
      setNotice(
        waiting > 0
          ? `已创建 ${res.count} 个任务（其中 ${waiting} 个等待上传完成后自动开始），实时进展见右侧`
          : `已创建 ${res.count} 个任务，实时进展见右侧`,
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
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl shadow-black/20">
      <div className="mb-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Play className="h-4 w-4 text-emerald-300" />
          创建转换任务
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">
          可同时选择「上传文件（含正在上传）」与「服务端本机路径」，一次批量创建转写任务
        </p>
      </div>

      {/* 来源一：上传文件 */}
      <div className="mb-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Upload className="h-3.5 w-3.5 text-indigo-300" />
            上传文件（{selectedUploads.length}/{selectableUploads.length}）
          </span>
          {selectableUploads.length > 0 && (
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  setSelectedUploadIds(new Set(selectableUploads.map((u) => u.id)))
                }
                className="text-indigo-300 hover:text-indigo-200"
              >
                全选
              </button>
              <button
                type="button"
                onClick={() => setSelectedUploadIds(new Set())}
                className="text-slate-400 hover:text-slate-200"
              >
                清空
              </button>
            </div>
          )}
        </div>

        {selectableUploads.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 px-3 py-4 text-center text-xs text-slate-500">
            暂无上传文件，可在上方上传面板拖入文件
          </div>
        ) : (
          <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {selectableUploads.map((up) => {
              const checked = selectedUploadIds.has(up.id);
              return (
                <li key={up.id}>
                  <button
                    type="button"
                    onClick={() => toggleUpload(up.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                      checked
                        ? "border-indigo-500/60 bg-indigo-500/10"
                        : "border-slate-800 bg-slate-950/40 hover:border-slate-700"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked ? "border-indigo-400 bg-indigo-500 text-white" : "border-slate-600"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-100" title={up.filename}>
                        {up.filename}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        {up.status === "uploading" ? (
                          <span className="text-amber-300">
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

      {/* 来源二：服务端本机路径 */}
      <div className="mb-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Server className="h-3.5 w-3.5 text-sky-300" />
            服务端本机路径（文件或文件夹）
          </span>
          <button
            type="button"
            onClick={() => {
              setBrowserInitialPath(pathInput.trim() || "");
              setBrowserMode("files");
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/60 px-2 py-1 text-[11px] text-slate-300 transition hover:border-sky-500/60 hover:text-sky-200"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            浏览服务端
          </button>
        </div>

        {localPaths.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {localPaths.map((p) => (
              <li
                key={p}
                className="inline-flex max-w-full items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-xs text-sky-200"
              >
                <span className="truncate" title={p}>
                  {p}
                </span>
                <button
                  type="button"
                  onClick={() => setLocalPaths((prev) => prev.filter((x) => x !== p))}
                  className="shrink-0 rounded p-0.5 text-sky-300/70 hover:bg-sky-500/20 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex gap-2">
          <textarea
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            rows={2}
            placeholder={"D:\\file\\download\\example.mp4 或目录路径（每行一个，支持拖入文件）"}
            className="min-h-[54px] min-w-0 flex-1 resize-y rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-xs text-slate-100 outline-none placeholder:text-slate-600 focus:border-sky-500"
          />
          <button
            type="button"
            onClick={handleAddPathInput}
            className="inline-flex shrink-0 items-center gap-1 self-start rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs text-slate-200 transition hover:border-sky-500/60 hover:text-sky-200"
          >
            <Plus className="h-3.5 w-3.5" />
            添加
          </button>
        </div>
        <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-400">
          <input
            type="checkbox"
            checked={recursive}
            onChange={(e) => setRecursive(e.target.checked)}
            className="h-3.5 w-3.5 accent-indigo-500"
          />
          路径为文件夹时递归扫描子目录中的音视频文件
        </label>
      </div>

      {/* 参数 */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-medium text-slate-300">输出格式</span>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(FORMAT_META) as TaskFormat[]).map((f) => {
              const meta = FORMAT_META[f];
              const Icon = meta.icon;
              const active = format === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(f)}
                  className={`rounded-xl border px-2.5 py-2 text-left transition ${
                    active
                      ? "border-indigo-500/70 bg-indigo-500/15 text-indigo-100"
                      : "border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                    <Icon className="h-3.5 w-3.5" />
                    {meta.label}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-slate-500">{meta.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        <label
          className={`flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs ${
            format === "txt" ? "text-slate-300" : "text-slate-600"
          }`}
        >
          <input
            type="checkbox"
            disabled={format !== "txt"}
            checked={timestamps && format === "txt"}
            onChange={(e) => setTimestamps(e.target.checked)}
            className="h-3.5 w-3.5 accent-indigo-500"
          />
          TXT 输出附带每句时间戳
        </label>

        <label className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-xs text-slate-300">
          <span className="shrink-0">批处理时长(秒)</span>
          <input
            type="number"
            min={30}
            max={600}
            step={30}
            value={batchSizeS}
            onChange={(e) => setBatchSizeS(Number(e.target.value) || 180)}
            className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-center text-xs text-slate-100 outline-none focus:border-indigo-500"
          />
        </label>

        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-medium text-slate-300">热词（可选，空格分隔）</span>
          <input
            value={hotword}
            onChange={(e) => setHotword(e.target.value)}
            placeholder="例如：Paraformer FunASR 专有名词"
            className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-xs text-slate-100 outline-none placeholder:text-slate-600 focus:border-indigo-500"
          />
        </div>

        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-xs font-medium text-slate-300">
            服务端输出目录（留空默认 {health?.default_out_dir ?? "out"}）
          </span>
          <div className="flex gap-2">
            <input
              value={outputDir}
              onChange={(e) => setOutputDir(e.target.value)}
              placeholder={health?.default_out_dir ?? "默认 out 目录"}
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-xs text-slate-100 outline-none placeholder:text-slate-600 focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={() => {
                setBrowserInitialPath(outputDir.trim() || "");
                setBrowserMode("dir");
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs text-slate-200 transition hover:border-indigo-500/60 hover:text-indigo-200"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              浏览
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setSelectedUploadIds(new Set());
            setLocalPaths([]);
            setPathInput("");
          }}
          disabled={totalSources === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" />
          重置选择
        </button>
        <button
          type="button"
          disabled={submitting || totalSources === 0}
          onClick={() => void handleSubmit()}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-indigo-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Play className="h-4 w-4" />
          {submitting ? "正在创建..." : `创建转换任务${totalSources > 0 ? ` (${totalSources})` : ""}`}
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
    </section>
  );
}
