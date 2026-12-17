import { useCallback, useEffect, useRef, useState } from "react";
import { fetchHealth, fetchTasks, fetchUploads } from "../services/api";
import type { HealthInfo, TaskRecord, UploadRecord, WsEvent } from "../types/api";

export type WsState = "connecting" | "connected" | "reconnecting";

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx === -1) return [item, ...list];
  const next = list.slice();
  next[idx] = item;
  return next;
}

export function useVoice2TxtWs() {
  const [wsState, setWsState] = useState<WsState>("connecting");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [uploads, setUploads] = useState<UploadRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [h, u, t] = await Promise.all([fetchHealth(), fetchUploads(), fetchTasks()]);
      setHealth(h);
      setUploads(u.uploads);
      setTasks(t.tasks);
      setLastError(null);
    } catch (err) {
      setLastError(err instanceof Error ? err.message : "无法连接到后端服务");
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;

    const clearTimers = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (pingTimerRef.current !== null) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      clearTimers();
      setWsState((prev) => (prev === "connected" ? "reconnecting" : "connecting"));

      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/ws`;
      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        if (disposed) return;
        setWsState("connected");
        setLastError(null);
        pingTimerRef.current = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send("ping");
          }
        }, 20000);
      };

      socket.onmessage = (evt) => {
        if (disposed) return;
        try {
          const data = JSON.parse(evt.data) as WsEvent;
          switch (data.type) {
            case "snapshot":
              setHealth(data.health);
              setUploads(data.uploads);
              setTasks(data.tasks);
              break;
            case "health_updated":
              setHealth(data.health);
              break;
            case "upload_updated":
              setUploads((prev) => upsertById(prev, data.upload));
              break;
            case "upload_removed":
              setUploads((prev) => prev.filter((u) => u.id !== data.upload_id));
              break;
            case "task_updated":
              setTasks((prev) => upsertById(prev, data.task));
              break;
            case "task_removed":
              setTasks((prev) => prev.filter((t) => t.id !== data.task_id));
              break;
            case "pong":
              break;
          }
        } catch {
          // ignore malformed ws frame
        }
      };

      socket.onerror = () => {
        if (disposed) return;
        setLastError("WebSocket 连接异常，正在尝试重连...");
      };

      socket.onclose = () => {
        if (disposed) return;
        clearTimers();
        setWsState("reconnecting");
        reconnectTimerRef.current = window.setTimeout(connect, 1800);
      };
    };

    void refreshAll();
    connect();

    return () => {
      disposed = true;
      clearTimers();
      if (socket) {
        socket.close();
      }
    };
  }, [refreshAll]);

  return {
    wsState,
    health,
    uploads,
    tasks,
    lastError,
    refreshAll,
    setUploads,
  };
}
