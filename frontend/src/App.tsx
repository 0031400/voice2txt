import { useCallback, useEffect, useState } from "react";
import { AlertCircle, AudioLines } from "lucide-react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Sidebar } from "./components/Sidebar";
import { TopStatus } from "./components/TopStatus";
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
        <div className="flex min-h-screen items-center justify-center bg-white">
          <div className="flex flex-col items-center gap-3 text-[#8f8f8f]">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0d0d0d] text-white">
              <AudioLines className="h-5 w-5 animate-pulse" />
            </div>
            <span className="text-sm">正在验证登录状态...</span>
          </div>
        </div>
      );
    }
    return <LoginPage onLoggedIn={handleLoggedIn} />;
  }

  const isAdmin = user.role === "admin";

  return (
    <div className="flex min-h-screen bg-white text-[#0d0d0d]">
      <Sidebar user={user} onLogout={() => void handleLogout()} />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopStatus wsState={wsState} health={health} />

        {lastError && (
          <div className="mx-auto mt-4 flex w-full max-w-5xl items-center gap-2 px-5 text-sm text-amber-700 md:px-8">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{lastError}</span>
          </div>
        )}

        <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-7 md:px-8 md:py-9">
          <Routes>
            <Route path="/" element={<Navigate to="/tasks" replace />} />
            <Route
              path="/tasks"
              element={
                <TasksPage
                  tasks={tasks}
                  health={health}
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
    </div>
  );
}
