import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Search,
} from "lucide-react";
import type { TaskRecord } from "../types/api";
import { TaskCard } from "./TaskCard";

interface TaskListProps {
  tasks: TaskRecord[];
  showOwner?: boolean;
  activeTaskId: string | null;
  onOpenResult: (taskId: string) => void;
}

type FilterKey = "all" | "active" | "done" | "failed";
type SortOrder = "desc" | "asc";

const PAGE_SIZE = 10;

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "active", label: "进行中" },
  { key: "done", label: "已完成" },
  { key: "failed", label: "失败" },
];

const ACTIVE_STATUSES = ["waiting_upload", "queued", "extracting", "transcribing"];

function buildPageNumbers(current: number, total: number): (number | "ellipsis")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = new Set<number>([1, total, current, current - 1, current + 1]);
  if (current <= 3) {
    [2, 3, 4].forEach((p) => pages.add(p));
  }
  if (current >= total - 2) {
    [total - 1, total - 2, total - 3].forEach((p) => pages.add(p));
  }
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | "ellipsis")[] = [];
  let prev = 0;
  for (const p of sorted) {
    if (prev && p - prev > 1) out.push("ellipsis");
    out.push(p);
    prev = p;
  }
  return out;
}

export function TaskList({ tasks, showOwner = false, activeTaskId, onOpenResult }: TaskListProps) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [page, setPage] = useState(1);
  const [jumpInput, setJumpInput] = useState("");

  const counts = useMemo(() => {
    return {
      all: tasks.length,
      active: tasks.filter((t) => ACTIVE_STATUSES.includes(t.status)).length,
      done: tasks.filter((t) => t.status === "completed").length,
      failed: tasks.filter((t) => t.status === "failed").length,
    };
  }, [tasks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (filter === "active" && !ACTIVE_STATUSES.includes(t.status)) return false;
      if (filter === "done" && t.status !== "completed") return false;
      if (filter === "failed" && t.status !== "failed") return false;
      if (q && !`${t.source_label} ${t.output_path}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return list.sort((a, b) => {
      const ta = new Date(a.created_at).getTime();
      const tb = new Date(b.created_at).getTime();
      return sortOrder === "desc" ? tb - ta : ta - tb;
    });
  }, [tasks, filter, query, sortOrder]);

  // Reset to first page whenever the filter / search / sort changes.
  useEffect(() => {
    setPage(1);
  }, [filter, query, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const pageNumbers = buildPageNumbers(currentPage, totalPages);

  useEffect(() => {
    if (page !== currentPage) setPage(currentPage);
  }, [page, currentPage]);

  function goTo(target: number) {
    setPage(Math.min(Math.max(1, target), totalPages));
  }

  function handleJump(e: FormEvent) {
    e.preventDefault();
    const n = Number(jumpInput.trim());
    if (!Number.isFinite(n) || n < 1) return;
    goTo(Math.trunc(n));
    setJumpInput("");
  }

  return (
    <section className="rounded-3xl border border-[#e5e5e5] bg-white p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0d0d0d]">
          <ListChecks className="h-4 w-4 text-[#5d5d5d]" />
          任务队列
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === "desc" ? "asc" : "desc"))}
            title="切换按创建时间排序"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3 py-2 text-xs font-medium text-[#0d0d0d] transition hover:bg-[#f7f7f7]"
          >
            {sortOrder === "desc" ? (
              <ArrowDown className="h-3.5 w-3.5" />
            ) : (
              <ArrowUp className="h-3.5 w-3.5" />
            )}
            {sortOrder === "desc" ? "时间倒序" : "时间正序"}
          </button>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#a3a3a3]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="按文件名筛选..."
              className="w-52 rounded-full border border-[#e5e5e5] bg-white py-2 pl-9 pr-4 text-xs text-[#0d0d0d] outline-none placeholder:text-[#b4b4b4] transition focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
            />
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-[#0d0d0d] bg-[#0d0d0d] text-white"
                  : "border-[#e5e5e5] bg-white text-[#5d5d5d] hover:bg-[#f7f7f7] hover:text-[#0d0d0d]"
              }`}
            >
              {f.label}
              <span
                className={`rounded-full px-1.5 text-[10px] tabular-nums ${
                  active ? "bg-white/20 text-white" : "bg-[#f4f4f4] text-[#8f8f8f]"
                }`}
              >
                {counts[f.key]}
              </span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-[#e5e5e5] py-16 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#f4f4f4] text-[#8f8f8f]">
            <ListChecks className="h-5 w-5" />
          </div>
          <p className="text-sm text-[#5d5d5d]">
            {tasks.length === 0 ? "还没有转换任务" : "当前筛选条件下没有任务"}
          </p>
          <p className="text-xs text-[#8f8f8f]">
            {tasks.length === 0
              ? "前往「新建任务」从文件列表中选择文件，模型常驻内存无需等待加载"
              : "切换上方筛选条件查看更多任务"}
          </p>
        </div>
      ) : (
        <>
          <ul className="space-y-2">
            {pageItems.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                showOwner={showOwner}
                isActive={task.id === activeTaskId}
                onOpenResult={() => onOpenResult(task.id)}
              />
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#f0f0f0] pt-4 text-xs text-[#5d5d5d]">
            <span>
              共 {filtered.length} 条 · 第 {currentPage} / {totalPages} 页
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => goTo(currentPage - 1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#e5e5e5] bg-white text-[#0d0d0d] transition hover:bg-[#f7f7f7] disabled:cursor-not-allowed disabled:opacity-40"
                  title="上一页"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                {pageNumbers.map((p, idx) =>
                  p === "ellipsis" ? (
                    <span key={`e-${idx}`} className="px-1 text-[#a3a3a3]">
                      …
                    </span>
                  ) : (
                    <button
                      key={p}
                      type="button"
                      onClick={() => goTo(p)}
                      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full border px-2 text-xs font-medium tabular-nums transition ${
                        p === currentPage
                          ? "border-[#0d0d0d] bg-[#0d0d0d] text-white"
                          : "border-[#e5e5e5] bg-white text-[#0d0d0d] hover:bg-[#f7f7f7]"
                      }`}
                    >
                      {p}
                    </button>
                  ),
                )}

                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => goTo(currentPage + 1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#e5e5e5] bg-white text-[#0d0d0d] transition hover:bg-[#f7f7f7] disabled:cursor-not-allowed disabled:opacity-40"
                  title="下一页"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleJump} className="flex items-center gap-1.5">
                <span className="text-[#8f8f8f]">跳至</span>
                <input
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value.replace(/[^\d]/g, ""))}
                  inputMode="numeric"
                  placeholder={String(currentPage)}
                  aria-label="跳转到指定页"
                  className="h-8 w-12 rounded-full border border-[#e5e5e5] bg-white px-2 text-center text-xs text-[#0d0d0d] outline-none placeholder:text-[#b4b4b4] focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
                />
                <span className="text-[#8f8f8f]">页</span>
                <button
                  type="submit"
                  disabled={!jumpInput}
                  className="h-8 rounded-full border border-[#e5e5e5] bg-white px-3 text-xs font-medium text-[#0d0d0d] transition hover:bg-[#f7f7f7] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  跳转
                </button>
              </form>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
