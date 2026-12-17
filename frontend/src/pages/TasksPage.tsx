import { useMemo, type ReactNode } from "react";
import { CircleCheck, CircleX, ListChecks, LoaderCircle } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { ResultDrawer } from "../components/ResultDrawer";
import { TaskList } from "../components/TaskList";
import type { TaskRecord } from "../types/api";

interface TasksPageProps {
  tasks: TaskRecord[];
  isAdmin: boolean;
  activeTaskId: string | null;
  resultTaskId: string | null;
  onOpenResult: (taskId: string | null) => void;
  onCloseResult: () => void;
}

const ACTIVE_STATUSES = ["waiting_upload", "queued", "extracting", "transcribing"];

export function TasksPage({
  tasks,
  isAdmin,
  activeTaskId,
  resultTaskId,
  onOpenResult,
  onCloseResult,
}: TasksPageProps) {
  const resultTask = useMemo(
    () => tasks.find((t) => t.id === resultTaskId) ?? null,
    [tasks, resultTaskId],
  );

  const stats = useMemo(() => {
    return {
      total: tasks.length,
      active: tasks.filter((t) => ACTIVE_STATUSES.includes(t.status)).length,
      completed: tasks.filter((t) => t.status === "completed").length,
      failed: tasks.filter((t) => t.status === "failed").length,
    };
  }, [tasks]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="转换任务列表"
        description={
          isAdmin
            ? "管理员视图：查看并控制所有用户的转写任务与实时进度"
            : "查看自己的转写任务实时进度、阶段状态与转写结果"
        }
      >
        <StatChip icon={<ListChecks className="h-3.5 w-3.5" />} label="全部" value={stats.total} />
        <StatChip
          icon={<LoaderCircle className="h-3.5 w-3.5" />}
          label="进行中"
          value={stats.active}
          tone="amber"
        />
        <StatChip
          icon={<CircleCheck className="h-3.5 w-3.5" />}
          label="已完成"
          value={stats.completed}
          tone="emerald"
        />
        <StatChip
          icon={<CircleX className="h-3.5 w-3.5" />}
          label="失败"
          value={stats.failed}
          tone="rose"
        />
      </PageHeader>

      <TaskList
        tasks={tasks}
        showOwner={isAdmin}
        activeTaskId={activeTaskId}
        onOpenResult={(id) => onOpenResult(id)}
      />

      <ResultDrawer taskId={resultTaskId} task={resultTask} onClose={onCloseResult} />
    </div>
  );
}

interface StatChipProps {
  icon: ReactNode;
  label: string;
  value: number;
  tone?: "default" | "amber" | "emerald" | "rose";
}

const TONE_ICON: Record<NonNullable<StatChipProps["tone"]>, string> = {
  default: "text-[#8f8f8f]",
  amber: "text-amber-500",
  emerald: "text-emerald-500",
  rose: "text-rose-500",
};

function StatChip({ icon, label, value, tone = "default" }: StatChipProps) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3 py-1 text-xs text-[#5d5d5d]">
      <span className={TONE_ICON[tone]}>{icon}</span>
      {label}
      <span className="font-medium tabular-nums text-[#0d0d0d]">{value}</span>
    </span>
  );
}
