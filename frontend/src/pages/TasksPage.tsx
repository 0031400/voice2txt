import { useMemo, type ReactNode } from "react";
import { CircleAlert, CircleCheck, CircleX, ListChecks, LoaderCircle } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { ResultDrawer } from "../components/ResultDrawer";
import { TaskList } from "../components/TaskList";
import type { HealthInfo, TaskRecord } from "../types/api";

interface TasksPageProps {
  tasks: TaskRecord[];
  health: HealthInfo | null;
  isAdmin: boolean;
  activeTaskId: string | null;
  resultTaskId: string | null;
  onOpenResult: (taskId: string | null) => void;
  onCloseResult: () => void;
}

const ACTIVE_STATUSES = ["waiting_upload", "queued", "extracting", "transcribing"];

export function TasksPage({
  tasks,
  health,
  isAdmin,
  activeTaskId,
  resultTaskId,
  onOpenResult,
  onCloseResult,
}: TasksPageProps) {
  const modelStatus = health?.model_status ?? (health?.ready ? "ready" : "loading");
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

      {modelStatus === "error" && (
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
      {modelStatus === "loading" && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#e5e5e5] bg-[#fafafa] px-4 py-3 text-xs text-[#5d5d5d]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
          模型正在加载中，已提交的任务会在模型加载完成后自动开始
        </div>
      )}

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
