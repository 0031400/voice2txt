import { useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import { CreateTaskPanel } from "./components/CreateTaskPanel";
import { Header } from "./components/Header";
import { ResultDrawer } from "./components/ResultDrawer";
import { TaskList } from "./components/TaskList";
import { UploadPanel } from "./components/UploadPanel";
import { useVoice2TxtWs } from "./hooks/useVoice2TxtWs";

export default function App() {
  const { wsState, health, uploads, tasks, lastError } = useVoice2TxtWs();
  const [resultTaskId, setResultTaskId] = useState<string | null>(null);
  const resultTask = useMemo(
    () => tasks.find((t) => t.id === resultTaskId) ?? null,
    [tasks, resultTaskId],
  );

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-slate-950 text-slate-100">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(60%_40%_at_20%_0%,rgba(99,102,241,0.16),transparent),radial-gradient(50%_35%_at_85%_5%,rgba(56,189,248,0.10),transparent)]" />

      <Header wsState={wsState} health={health} />

      {lastError && (
        <div className="relative mx-auto mt-4 flex max-w-[1500px] items-center gap-2 px-4 text-sm text-amber-300 lg:px-6">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{lastError}</span>
        </div>
      )}

      <main className="relative mx-auto grid max-w-[1500px] grid-cols-1 gap-6 px-4 py-6 lg:px-6 xl:grid-cols-12">
        <section className="space-y-6 xl:col-span-5">
          <UploadPanel uploads={uploads} />
          <CreateTaskPanel uploads={uploads} health={health} />
        </section>
        <section className="xl:col-span-7">
          <TaskList
            tasks={tasks}
            activeTaskId={health?.active_task_id ?? null}
            onOpenResult={setResultTaskId}
          />
        </section>
      </main>

      <ResultDrawer
        taskId={resultTaskId}
        task={resultTask}
        onClose={() => setResultTaskId(null)}
      />
    </div>
  );
}
