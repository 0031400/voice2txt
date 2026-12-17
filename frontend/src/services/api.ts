import type {
  FsBrowseResponse,
  HealthInfo,
  TaskFormat,
  TaskRecord,
  TaskResultResponse,
  UploadRecord,
} from "../types/api";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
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

export function fetchHealth(): Promise<HealthInfo> {
  return requestJson<HealthInfo>("/api/health");
}

export function fetchUploads(): Promise<{ uploads: UploadRecord[] }> {
  return requestJson<{ uploads: UploadRecord[] }>("/api/uploads");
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

export function deleteUpload(uploadId: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/uploads/${encodeURIComponent(uploadId)}`, {
    method: "DELETE",
  });
}

export function fetchTasks(): Promise<{ tasks: TaskRecord[] }> {
  return requestJson<{ tasks: TaskRecord[] }>("/api/tasks");
}

export interface CreateTasksPayload {
  upload_ids: string[];
  local_paths: string[];
  output_dir: string;
  format: TaskFormat;
  timestamps: boolean;
  hotword: string;
  batch_size_s: number;
  recursive: boolean;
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

export function deleteTask(taskId: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: "DELETE",
  });
}

export function browseServerFs(path = ""): Promise<FsBrowseResponse> {
  const query = path ? `?path=${encodeURIComponent(path)}` : "";
  return requestJson<FsBrowseResponse>(`/api/fs/browse${query}`);
}

export function getTaskDownloadUrl(taskId: string): string {
  return `/api/tasks/${encodeURIComponent(taskId)}/download`;
}
