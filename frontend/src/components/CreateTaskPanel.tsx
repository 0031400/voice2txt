import { useMemo, useState } from "react";
import {
  Braces,
  Check,
  CircleAlert,
  FileAudio,
  FileText,
  FileVideo,
  Play,
  RotateCcw,
  Search,
  Subtitles,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { createTasks } from "../services/api";
import type { HealthInfo, TaskFormat, UploadRecord } from "../types/api";
import { formatBytes, formatDuration } from "../lib/format";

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

type StatusFilter = "all" | "ready" | "uploading" | "downloading";

export function CreateTaskPanel({ uploads, health, isAdmin }: CreateTaskPanelProps) {
  const modelFailed = health?.model_status === "error";
  const [selectedUploadIds, setSelectedUploadIds] = useState<Set<string>>(new Set());
  const [fileQuery, setFileQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [ownerFilter, setOwnerFilter] = useState("all");

  const [format, setFormat] = useState<TaskFormat>("txt");
  const [timestamps, setTimestamps] = useState(false);
  const [hotword, setHotword] = useState("");
  const [batchSizeS, setBatchSizeS] = useState(180);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectableUploads = useMemo(() => uploads.filter((u) => u.status !== "failed"), [uploads]);
  const selectedUploads = useMemo(
    () => selectableUploads.filter((u) => selectedUploadIds.has(u.id)),
    [selectableUploads, selectedUploadIds],
  );
  const readyCount = useMemo(
    () => selectableUploads.filter((u) => u.status === "ready").length,
    [selectableUploads],
  );
  const uploadingCount = useMemo(
    () => selectableUploads.filter((u) => u.status === "uploading").length,
    [selectableUploads],
  );
  const downloadingCount = useMemo(
    () => selectableUploads.filter((u) => u.status === "downloading").length,
    [selectableUploads],
  );

  const owners = useMemo(
    () =>
      Array.from(new Set(selectableUploads.map((u) => u.owner).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [selectableUploads],
  );

  const visibleUploads = useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    return selectableUploads.filter((u) => {
      if (statusFilter === "ready" && u.status !== "ready") return false;
      if (statusFilter === "uploading" && u.status !== "uploading") return false;
      if (statusFilter === "downloading" && u.status !== "downloading") return false;
      if (isAdmin && ownerFilter !== "all" && u.owner !== ownerFilter) return false;
      if (q && !`${u.filename} ${u.owner}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [selectableUploads, fileQuery, statusFilter, ownerFilter, isAdmin]);

  const hasActiveFilter =
    fileQuery.trim() !== "" || statusFilter !== "all" || (isAdmin && ownerFilter !== "all");
  const allVisibleSelected =
    visibleUploads.length > 0 && visibleUploads.every((u) => selectedUploadIds.has(u.id));
  const totalSources = selectedUploads.length;

  function clearFilters() {
    setFileQuery("");
    setStatusFilter("all");
    setOwnerFilter("all");
  }

  function toggleUpload(id: string) {
    setSelectedUploadIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllVisible() {
    setSelectedUploadIds((prev) => {
      const next = new Set(prev);
      for (const u of visibleUploads) next.add(u.id);
      return next;
    });
  }

  function unselectVisible() {
    setSelectedUploadIds((prev) => {
      const next = new Set(prev);
      for (const u of visibleUploads) next.delete(u.id);
      return next;
    });
  }

  function removeSelected(id: string) {
    setSelectedUploadIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  async function handleSubmit() {
    setError(null);
    setNotice(null);
    if (totalSources === 0) {
      setError("请至少从文件列表中选择一个文件");
      return;
    }
    setSubmitting(true);
    try {
      const res = await createTasks({
        upload_ids: selectedUploads.map((u) => u.id),
        format,
        timestamps: format === "txt" ? timestamps : false,
        hotword: hotword.trim(),
        batch_size_s: batchSizeS,
      });
      const waiting = res.created.filter((t) => t.status === "waiting_upload").length;
      setNotice(
        waiting > 0
          ? `已创建 ${res.count} 个任务（其中 ${waiting} 个等待上传完成后自动开始），可在「转换任务列表」查看实时进展`
          : `已创建 ${res.count} 个任务，可在「转换任务列表」查看实时进展`,
      );
      setSelectedUploadIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建任务失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {modelFailed && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <div className="font-medium">模型加载失败，无法继续任务</div>
            {health?.model_error && (
              <div className="mt-0.5 break-all text-xs text-rose-600">{health.model_error}</div>
            )}
          </div>
        </div>
      )}

      {/* 1. 选择文件 */}
      <section className="rounded-3xl border border-[#e5e5e5] bg-white p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0d0d0d] text-[11px] font-semibold text-white">
            1
          </span>
          <h2 className="text-sm font-semibold text-[#0d0d0d]">选择文件</h2>
          <span className="text-xs text-[#8f8f8f]">仅可从文件列表中选择已上传的文件</span>
          <span className="ml-auto text-xs text-[#8f8f8f]">
            共 {selectableUploads.length} 个文件 · 已选{" "}
            <span className="font-medium text-[#0d0d0d]">{totalSources}</span>
          </span>
        </div>

        {selectableUploads.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1.5 rounded-3xl border border-dashed border-[#e5e5e5] bg-[#fafafa] px-3 py-12 text-center text-xs text-[#8f8f8f]">
            <span>文件列表为空，请先上传音视频文件</span>
            <Link
              to="/uploads"
              className="text-sm font-medium text-[#0d0d0d] underline underline-offset-4"
            >
              前往上传任务列表
            </Link>
          </div>
        ) : (
          <>
            {/* 工具栏：搜索 + 状态筛选 + 所属用户（管理员） */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#a3a3a3]" />
                <input
                  value={fileQuery}
                  onChange={(e) => setFileQuery(e.target.value)}
                  placeholder={isAdmin ? "搜索文件名或所属用户..." : "搜索文件名..."}
                  className="w-full rounded-full border border-[#e5e5e5] bg-white py-2 pl-9 pr-8 text-xs text-[#0d0d0d] outline-none placeholder:text-[#b4b4b4] transition focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
                />
                {fileQuery && (
                  <button
                    type="button"
                    onClick={() => setFileQuery("")}
                    title="清空搜索"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#a3a3a3] hover:bg-[#f0f0f0] hover:text-[#0d0d0d]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <FilterPill
                  active={statusFilter === "all"}
                  label="全部"
                  count={selectableUploads.length}
                  onClick={() => setStatusFilter("all")}
                />
                <FilterPill
                  active={statusFilter === "ready"}
                  label="已就绪"
                  count={readyCount}
                  onClick={() => setStatusFilter("ready")}
                />
                {uploadingCount > 0 && (
                  <FilterPill
                    active={statusFilter === "uploading"}
                    label="上传中"
                    count={uploadingCount}
                    onClick={() => setStatusFilter("uploading")}
                  />
                )}
                {downloadingCount > 0 && (
                  <FilterPill
                    active={statusFilter === "downloading"}
                    label="下载中"
                    count={downloadingCount}
                    onClick={() => setStatusFilter("downloading")}
                  />
                )}
              </div>

              {isAdmin && owners.length > 0 && (
                <select
                  value={ownerFilter}
                  onChange={(e) => setOwnerFilter(e.target.value)}
                  aria-label="按所属用户筛选"
                  className="h-8 rounded-full border border-[#e5e5e5] bg-white px-3 text-xs text-[#0d0d0d] outline-none focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
                >
                  <option value="all">全部用户</option>
                  {owners.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#8f8f8f]">
                {hasActiveFilter
                  ? `筛选出 ${visibleUploads.length} / ${selectableUploads.length} 个文件`
                  : "点击文件行即可勾选 / 取消，支持多选"}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={visibleUploads.length === 0 || allVisibleSelected}
                  onClick={selectAllVisible}
                  className="font-medium text-[#0d0d0d] underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-[#b4b4b4] disabled:no-underline"
                >
                  {hasActiveFilter ? `全选筛选结果 (${visibleUploads.length})` : `全选 (${visibleUploads.length})`}
                </button>
                {visibleUploads.some((u) => selectedUploadIds.has(u.id)) && (
                  <button
                    type="button"
                    onClick={unselectVisible}
                    className="text-[#8f8f8f] hover:text-[#0d0d0d]"
                  >
                    取消当前可见
                  </button>
                )}
                {totalSources > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedUploadIds(new Set())}
                    className="text-[#8f8f8f] hover:text-[#0d0d0d]"
                  >
                    清空选择
                  </button>
                )}
                <Link
                  to="/uploads"
                  className="font-medium text-[#0d0d0d] underline-offset-4 hover:underline"
                >
                  去上传 / 管理文件
                </Link>
              </div>
            </div>

            {/* 可滚动文件列表 */}
            {visibleUploads.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#e5e5e5] py-10 text-center text-xs text-[#8f8f8f]">
                <span>没有符合筛选条件的文件</span>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-sm font-medium text-[#0d0d0d] underline underline-offset-4"
                >
                  清除筛选条件
                </button>
              </div>
            ) : (
              <ul className="max-h-[360px] divide-y divide-[#f0f0f0] overflow-y-auto rounded-2xl border border-[#e5e5e5] bg-white">
                {visibleUploads.map((up) => {
                  const checked = selectedUploadIds.has(up.id);
                  const isVideo = VIDEO_EXT.test(up.filename);
                  return (
                    <li key={up.id}>
                      <button
                        type="button"
                        onClick={() => toggleUpload(up.id)}
                        className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition ${
                          checked ? "bg-[#f5f5f5]" : "bg-white hover:bg-[#fafafa]"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition ${
                            checked
                              ? "border-[#0d0d0d] bg-[#0d0d0d] text-white"
                              : "border-[#cfcfcf] bg-white"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <span className="shrink-0 text-[#5d5d5d]">
                          {isVideo ? (
                            <FileVideo className="h-4 w-4" />
                          ) : (
                            <FileAudio className="h-4 w-4" />
                          )}
                        </span>
                        <span
                          className="min-w-0 flex-1 truncate text-sm text-[#0d0d0d]"
                          title={up.filename}
                        >
                          {up.filename}
                        </span>
                        {isAdmin && (
                          <span
                            className="hidden shrink-0 rounded-full bg-[#f0f0f0] px-2 py-0.5 text-[10px] font-medium text-[#5d5d5d] sm:inline"
                            title="文件所属用户"
                          >
                            归属 {up.owner || "未知"}
                          </span>
                        )}
                        <span className="hidden shrink-0 text-xs text-[#8f8f8f] md:inline">
                          {formatBytes(up.file_size_bytes)}
                        </span>
                        {up.audio_duration_seconds != null && (
                          <span className="hidden shrink-0 text-xs text-[#8f8f8f] lg:inline">
                            {formatDuration(up.audio_duration_seconds)}
                          </span>
                        )}
                        {up.status === "uploading" ? (
                          <span className="shrink-0 rounded-full border border-amber-100 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                            上传中 {up.progress_percent}%
                          </span>
                        ) : up.status === "downloading" ? (
                          <span className="shrink-0 rounded-full border border-sky-100 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700">
                            下载中 {up.progress_percent}%
                          </span>
                        ) : (
                          <span className="hidden shrink-0 rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 sm:inline">
                            已就绪
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* 已选文件汇总 */}
            {selectedUploads.length > 0 && (
              <div className="mt-3 rounded-2xl border border-[#e5e5e5] bg-[#fafafa] px-4 py-3">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0d0d0d]">
                    已选 {selectedUploads.length} 个文件
                    {selectedUploads.some(
                      (u) => u.status === "uploading" || u.status === "downloading",
                    ) && (
                      <span className="ml-2 font-normal text-amber-700">
                        （含上传中 / 下载中的文件，完成后自动开始）
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedUploadIds(new Set())}
                    className="text-[#8f8f8f] hover:text-[#0d0d0d]"
                  >
                    清空选择
                  </button>
                </div>
                <ul className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {selectedUploads.map((up) => (
                    <li
                      key={up.id}
                      className="inline-flex max-w-[240px] items-center gap-1 rounded-full border border-[#e5e5e5] bg-white py-1 pl-2.5 pr-1 text-xs text-[#0d0d0d]"
                    >
                      <span className="truncate" title={up.filename}>
                        {up.filename}
                      </span>
                      {isAdmin && up.owner && (
                        <span className="shrink-0 text-[10px] text-[#8f8f8f]">· {up.owner}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeSelected(up.id)}
                        title="移除"
                        className="shrink-0 rounded-full p-0.5 text-[#8f8f8f] transition hover:bg-[#f0f0f0] hover:text-[#0d0d0d]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>

      {/* 2. 转写参数 */}
      <section className="rounded-3xl border border-[#e5e5e5] bg-white p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0d0d0d] text-[11px] font-semibold text-white">
            2
          </span>
          <h2 className="text-sm font-semibold text-[#0d0d0d]">转写参数</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <span className="mb-2 block text-xs font-medium text-[#5d5d5d]">输出格式</span>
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
                    className={`rounded-2xl border px-3.5 py-3 text-left transition ${
                      active
                        ? "border-[#0d0d0d] bg-[#f7f7f7] text-[#0d0d0d]"
                        : "border-[#e5e5e5] bg-white text-[#5d5d5d] hover:bg-[#fafafa]"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <Icon className="h-4 w-4" />
                      {meta.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[#8f8f8f]">{meta.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label
            className={`flex items-center gap-2.5 rounded-2xl border border-[#e5e5e5] bg-[#fafafa] px-3.5 py-2.5 text-xs ${
              format === "txt" ? "text-[#5d5d5d]" : "text-[#c4c4c4]"
            }`}
          >
            <input
              type="checkbox"
              disabled={format !== "txt"}
              checked={timestamps && format === "txt"}
              onChange={(e) => setTimestamps(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#0d0d0d] disabled:opacity-40"
            />
            TXT 输出附带每句时间戳
          </label>

          <label className="flex items-center justify-between gap-2 rounded-2xl border border-[#e5e5e5] bg-[#fafafa] px-3.5 py-2.5 text-xs text-[#5d5d5d]">
            <span>批处理时长（秒）</span>
            <input
              type="number"
              min={30}
              max={600}
              step={30}
              value={batchSizeS}
              onChange={(e) => setBatchSizeS(Number(e.target.value) || 180)}
              className="w-24 rounded-xl border border-[#e5e5e5] bg-white px-2 py-1.5 text-center text-xs text-[#0d0d0d] outline-none focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
            />
          </label>

          <div className="sm:col-span-2">
            <span className="mb-1.5 block text-xs font-medium text-[#5d5d5d]">
              热词（可选，空格分隔）
            </span>
            <input
              value={hotword}
              onChange={(e) => setHotword(e.target.value)}
              placeholder="例如：Paraformer FunASR 专有名词"
              className="w-full rounded-2xl border border-[#e5e5e5] bg-white px-4 py-2.5 text-sm text-[#0d0d0d] outline-none placeholder:text-[#b4b4b4] transition focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
            />
          </div>

          <div className="sm:col-span-2 rounded-2xl border border-[#e5e5e5] bg-[#fafafa] px-4 py-2.5 text-xs text-[#5d5d5d]">
            输出目录：服务端按用户自动保存到{" "}
            <code className="rounded-md bg-white px-1.5 py-0.5 ring-1 ring-[#e5e5e5]">
              out/&lt;用户名&gt;/
            </code>
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#e5e5e5] bg-[#fafafa] px-4 py-3 text-sm text-[#0d0d0d]">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#e5e5e5] bg-white px-5 py-4">
        <button
          type="button"
          onClick={() => setSelectedUploadIds(new Set())}
          disabled={totalSources === 0}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] px-4 py-2 text-xs font-medium text-[#5d5d5d] transition hover:bg-[#f7f7f7] hover:text-[#0d0d0d] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重置选择
        </button>
        <button
          type="button"
          disabled={submitting || totalSources === 0 || modelFailed}
          onClick={() => void handleSubmit()}
          className="inline-flex items-center gap-2 rounded-full bg-[#0d0d0d] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2f2f2f] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Play className="h-4 w-4" />
          {submitting ? "正在创建..." : `创建转换任务${totalSources > 0 ? ` (${totalSources})` : ""}`}
        </button>
      </div>
    </div>
  );
}

interface FilterPillProps {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}

function FilterPill({ active, label, count, onClick }: FilterPillProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
        active
          ? "border-[#0d0d0d] bg-[#0d0d0d] text-white"
          : "border-[#e5e5e5] bg-white text-[#5d5d5d] hover:bg-[#f7f7f7] hover:text-[#0d0d0d]"
      }`}
    >
      {label}
      <span
        className={`rounded-full px-1.5 text-[10px] tabular-nums ${
          active ? "bg-white/20 text-white" : "bg-[#f4f4f4] text-[#8f8f8f]"
        }`}
      >
        {count}
      </span>
    </button>
  );
}
