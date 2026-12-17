import { useMemo, useState } from "react";
import { ListChecks, Search } from "lucide-react";
import type { TaskRecord } from "../types/api";
import { TaskCard } from "./TaskCard";

interface TaskListProps {
  tasks: TaskRecord[];
  showOwner?: boolean;
  activeTaskId: string | null;
  onOpenResult: (taskId: string) => void;
}

type FilterKey = "all" | "active" | "done" | "failed";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "active", label: "进行中" },
  { key: "done", label: "已完成" },
  { key: "failed", label: "失败" },
];

const ACTIVE_STATUSES = ["waiting_upload", "queued", "extracting", "transcribing"];

export function TaskList({ tasks, showOwner = false, activeTaskId, onOpenResult }: TaskListProps) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");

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
    return tasks.filter((t) => {
      if (filter === "active" && !ACTIVE_STATUSES.includes(t.status)) return false;
      if (filter === "done" && t.status !== "completed") return false;
      if (filter === "failed" && t.status !== "failed") return false;
      if (q && !`${t.source_label} ${t.output_path}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, filter, query]);

  return (
    <section className="rounded-3xl border border-[#e5e5e5] bg-white p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0d0d0d]">
          <ListChecks className="h-4 w-4 text-[#5d5d5d]" />
          任务队列
        </h2>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#a3a3a3]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="按文件名筛选..."
            className="w-56 rounded-full border border-[#e5e5e5] bg-white py-2 pl-9 pr-4 text-xs text-[#0d0d0d] outline-none placeholder:text-[#b4b4b4] transition focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
          />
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
        <ul className="space-y-2.5">
          {filtered.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              showOwner={showOwner}
              isActive={task.id === activeTaskId}
              onOpenResult={() => onOpenResult(task.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
