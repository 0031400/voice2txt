import { useCallback, useEffect, useState } from "react";
import { AlertCircle, AudioLines } from "lucide-react";
import { Navigate, Route, Routes } from "react-router-dom";
import { TopNav } from "./components/TopNav";
import { useVoice2TxtWs } from "./hooks/useVoice2TxtWs";
import { LoginPage } from "./pages/LoginPage";
import { NewTaskPage } from "./pages/NewTaskPage";
import { TasksPage } from "./pages/TasksPage";
import { UploadsPage } from "./pages/UploadsPage";
import {
  fetchMe,
  logout as apiLogout,
  setAuthToken,
  setUnauthorizedHandler,
} from "./services/api";
import type { UserInfo } from "./types/api";

const TOKEN_STORAGE_KEY = "voice2txt_jwt";

const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
setAuthToken(storedToken);

export default function App() {
  const [token, setToken] = useState<string | null>(storedToken);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [checking, setChecking] = useState<boolean>(Boolean(storedToken));
  const [resultTaskId, setResultTaskId] = useState<string | null>(null);

  const clearAuth = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setAuthToken(null);
    setToken(null);
    setUser(null);
    setChecking(false);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(clearAuth);
    return () => setUnauthorizedHandler(null);
  }, [clearAuth]);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setChecking(false);
      return;
    }
    let cancelled = false;
    setChecking(true);
    fetchMe()
      .then((res) => {
        if (cancelled) return;
        setUser(res.user);
      })
      .catch(() => {
        if (cancelled) return;
        clearAuth();
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, clearAuth]);

  const handleLoggedIn = useCallback((newToken: string, newUser: UserInfo) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setAuthToken(newToken);
    setUser(newUser);
    setToken(newToken);
    setChecking(false);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await apiLogout();
    } catch {
      // ignore network errors on logout
    }
    clearAuth();
  }, [clearAuth]);

  const { wsState, health, uploads, tasks, lastError } = useVoice2TxtWs(user ? token : null);

  if (!token || !user) {
    if (checking) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f4f8fd] text-slate-500">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-blue-500 shadow-lg shadow-sky-400/30">
            <AudioLines className="h-6 w-6 text-white" />
          </div>
          <span className="text-sm">正在验证登录状态...</span>
        </div>
      );
    }
    return <LoginPage onLoggedIn={handleLoggedIn} />;
  }

  const isAdmin = user.role === "admin";

  return (
    <div className="relative min-h-screen bg-[#f4f8fd] text-slate-800">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(55%_38%_at_15%_0%,rgba(56,189,248,0.14),transparent),radial-gradient(45%_32%_at_90%_0%,rgba(59,130,246,0.10),transparent)]" />

      <TopNav wsState={wsState} health={health} user={user} onLogout={() => void handleLogout()} />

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
                isAdmin={isAdmin}
                activeTaskId={health?.active_task_id ?? null}
                resultTaskId={resultTaskId}
                onOpenResult={setResultTaskId}
                onCloseResult={() => setResultTaskId(null)}
              />
            }
          />
          <Route
            path="/new"
            element={<NewTaskPage uploads={uploads} health={health} isAdmin={isAdmin} />}
          />
          <Route path="/uploads" element={<UploadsPage uploads={uploads} isAdmin={isAdmin} />} />
          <Route path="*" element={<Navigate to="/tasks" replace />} />
        </Routes>
      </main>
    </div>
  );
}
