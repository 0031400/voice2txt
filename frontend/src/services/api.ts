import type {
  DownloadProbeResponse,
  TaskFormat,
  TaskRecord,
  TaskResultResponse,
  UploadRecord,
  UserInfo,
} from "../types/api";

let authToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function notifyUnauthorized(): void {
  unauthorizedHandler?.();
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    notifyUnauthorized();
    throw new Error("未登录或登录已过期，请重新登录");
  }
  if (!res.ok) {
    let detail = `请求失败 (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") {
        detail = body.detail;
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export async function login(
  username: string,
  password: string,
): Promise<{ token: string; user: UserInfo }> {
  let res: Response;
  try {
    res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
  } catch {
    throw new Error("无法连接到服务端");
  }
  if (!res.ok) {
    let detail = res.status === 401 ? "用户名或密码错误" : `登录失败 (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") {
        detail = body.detail;
      }
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return (await res.json()) as { token: string; user: UserInfo };
}

export function fetchMe(): Promise<{ user: UserInfo }> {
  return requestJson<{ user: UserInfo }>("/api/auth/me");
}

export function logout(): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

export function initUpload(filename: string, sizeBytes: number): Promise<{ upload: UploadRecord }> {
  return requestJson<{ upload: UploadRecord }>("/api/uploads/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, size_bytes: sizeBytes }),
  });
}

export function uploadFileContent(
  uploadId: string,
  file: File,
  onProgress?: (loaded: number, total: number) => void,
): Promise<{ upload: UploadRecord }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/uploads/${encodeURIComponent(uploadId)}/content`, true);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    if (authToken) {
      xhr.setRequestHeader("Authorization", `Bearer ${authToken}`);
    }

    xhr.upload.onprogress = (evt) => {
      if (onProgress && evt.lengthComputable) {
        onProgress(evt.loaded, evt.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as { upload: UploadRecord });
        } catch {
          reject(new Error("解析上传响应失败"));
        }
      } else {
        if (xhr.status === 401) {
          notifyUnauthorized();
        }
        let detail = `上传失败 (${xhr.status})`;
        try {
          const body = JSON.parse(xhr.responseText);
          if (typeof body?.detail === "string") detail = body.detail;
        } catch {
          // ignore
        }
        reject(new Error(detail));
      }
    };

    xhr.onerror = () => reject(new Error("网络异常，文件上传中断"));
    xhr.onabort = () => reject(new Error("上传已取消"));
    xhr.send(file);
  });
}

export function renameUpload(uploadId: string, filename: string): Promise<{ upload: UploadRecord }> {
  return requestJson<{ upload: UploadRecord }>(
    `/api/uploads/${encodeURIComponent(uploadId)}/rename`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename }),
    },
  );
}

export function deleteUpload(uploadId: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/uploads/${encodeURIComponent(uploadId)}`, {
    method: "DELETE",
  });
}

export function probeDownload(url: string): Promise<DownloadProbeResponse> {
  return requestJson<DownloadProbeResponse>("/api/downloads/probe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
}

export interface DownloadEntryPayload {
  url: string;
  title: string;
  duration: number | null;
}

export function createDownload(payload: {
  url?: string;
  entries?: DownloadEntryPayload[];
}): Promise<{ uploads: UploadRecord[]; count: number }> {
  return requestJson<{ uploads: UploadRecord[]; count: number }>("/api/downloads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export interface CreateTasksPayload {
  upload_ids: string[];
  format: TaskFormat;
  timestamps: boolean;
  hotword: string;
  batch_size_s: number;
}

export function createTasks(
  payload: CreateTasksPayload,
): Promise<{ created: TaskRecord[]; count: number }> {
  return requestJson<{ created: TaskRecord[]; count: number }>("/api/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function fetchTaskResult(taskId: string): Promise<TaskResultResponse> {
  return requestJson<TaskResultResponse>(`/api/tasks/${encodeURIComponent(taskId)}/result`);
}

export function retranscribeTask(
  taskId: string,
  payload: { format: TaskFormat; timestamps: boolean; hotword: string; batch_size_s: number },
): Promise<{ task: TaskRecord }> {
  return requestJson<{ task: TaskRecord }>(`/api/tasks/${encodeURIComponent(taskId)}/retranscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function cancelTask(taskId: string): Promise<{ task: TaskRecord }> {
  return requestJson<{ task: TaskRecord }>(`/api/tasks/${encodeURIComponent(taskId)}/cancel`, {
    method: "POST",
  });
}

export function deleteTask(taskId: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: "DELETE",
  });
}

export function getTaskDownloadUrl(taskId: string): string {
  const query = authToken ? `?token=${encodeURIComponent(authToken)}` : "";
  return `/api/tasks/${encodeURIComponent(taskId)}/download${query}`;
}
