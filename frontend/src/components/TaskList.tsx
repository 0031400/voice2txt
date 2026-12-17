import { useMemo, useState } from "react";
import { ListChecks, RefreshCw } from "lucide-react";
import type { TaskRecord } from "../types/api";
import { TaskCard } from "./TaskCard";

interface TaskListProps {
  tasks: TaskRecord[];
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

export function TaskList({ tasks, activeTaskId, onOpenResult }: TaskListProps) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => {
    return {
      all: tasks.length,
      active: tasks.filter((t) =>
        ["waiting_upload", "queued", "extracting", "transcribing"].includes(t.status),
      ).length,
      done: tasks.filter((t) => t.status === "completed").length,
      failed: tasks.filter((t) => t.status === "failed").length,
    };
  }, [tasks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (filter === "active" && !["waiting_upload", "queued", "extracting", "transcribing"].includes(t.status)) {
        return false;
      }
      if (filter === "done" && t.status !== "completed") return false;
      if (filter === "failed" && t.status !== "failed") return false;
      if (q && !`${t.source_label} ${t.output_path}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, filter, query]);

  return (
    <section className="flex h-full flex-col rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-xl shadow-black/20">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <ListChecks className="h-4 w-4 text-sky-300" />
            转换任务队列
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            任务进展、当前阶段与转写结果通过 WebSocket 实时同步
          </p>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="按文件名筛选..."
          className="w-44 rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-1.5 text-xs text-slate-100 outline-none placeholder:text-slate-600 focus:border-sky-500"
        />
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${
                active
                  ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-100"
                  : "border-slate-800 bg-slate-950/40 text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              {f.label}
              <span
                className={`rounded-full px-1.5 text-[10px] ${
                  active ? "bg-indigo-500/25 text-indigo-100" : "bg-slate-800 text-slate-400"
                }`}
              >
                {counts[f.key]}
              </span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-800 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800/60 text-slate-500">
            <RefreshCw className="h-5 w-5" />
          </div>
          <p className="text-sm text-slate-400">
            {tasks.length === 0 ? "还没有转换任务" : "当前筛选条件下没有任务"}
          </p>
          <p className="text-xs text-slate-500">
            {tasks.length === 0
              ? "在左侧上传或填写服务端路径后创建任务，模型常驻内存无需等待加载"
              : "切换上方筛选条件查看其他任务"}
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filtered.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              isActive={task.id === activeTaskId}
              onOpenResult={() => onOpenResult(task.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
