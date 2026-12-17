import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { Navigate, Route, Routes } from "react-router-dom";
import { TopNav } from "./components/TopNav";
import { useVoice2TxtWs } from "./hooks/useVoice2TxtWs";
import { NewTaskPage } from "./pages/NewTaskPage";
import { TasksPage } from "./pages/TasksPage";
import { UploadsPage } from "./pages/UploadsPage";

export default function App() {
  const { wsState, health, uploads, tasks, lastError } = useVoice2TxtWs();
  const [resultTaskId, setResultTaskId] = useState<string | null>(null);

  return (
    <div className="relative min-h-screen bg-[#f4f8fd] text-slate-800">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(55%_38%_at_15%_0%,rgba(56,189,248,0.14),transparent),radial-gradient(45%_32%_at_90%_0%,rgba(59,130,246,0.10),transparent)]" />

      <TopNav wsState={wsState} health={health} />

      {lastError && (
        <div className="relative mx-auto mt-4 flex w-full max-w-6xl items-center gap-2 px-4 text-sm text-amber-600 lg:px-6">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{lastError}</span>
        </div>
      )}

      <main className="relative mx-auto w-full max-w-6xl px-4 py-6 lg:px-6 lg:py-8">
        <Routes>
          <Route path="/" element={<Navigate to="/tasks" replace />} />
          <Route
            path="/tasks"
            element={
              <TasksPage
                tasks={tasks}
                activeTaskId={health?.active_task_id ?? null}
                resultTaskId={resultTaskId}
                onOpenResult={setResultTaskId}
                onCloseResult={() => setResultTaskId(null)}
              />
            }
          />
          <Route path="/new" element={<NewTaskPage uploads={uploads} health={health} />} />
          <Route path="/uploads" element={<UploadsPage uploads={uploads} />} />
          <Route path="*" element={<Navigate to="/tasks" replace />} />
        </Routes>
      </main>
    </div>
  );
}
