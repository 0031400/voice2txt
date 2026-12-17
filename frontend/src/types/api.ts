export type UserRole = "admin" | "user";

export interface UserInfo {
  username: string;
  role: UserRole;
}

export type TaskFormat = "txt" | "srt" | "json";

export type UploadStatus = "uploading" | "ready" | "failed";

export type TaskStatus =
  | "waiting_upload"
  | "queued"
  | "extracting"
  | "transcribing"
  | "completed"
  | "failed";

export interface HealthInfo {
  status: string;
  ready: boolean;
  device: string;
  ncpu: number;
  model_load_seconds: number | null;
  models: string[];
  queued_count: number;
  running_count: number;
  uploading_count: number;
  active_task_id: string | null;
  base_dir: string;
  default_in_dir: string;
  default_out_dir: string;
}

export interface UploadRecord {
  id: string;
  filename: string;
  stored_path: string;
  status: UploadStatus;
  file_size_bytes: number;
  uploaded_bytes: number;
  progress_percent: number;
  created_at: string;
  finished_at: string | null;
  audio_duration_seconds: number | null;
  error: string | null;
  owner: string;
  file_exists: boolean;
}

export interface TaskRecord {
  id: string;
  source_type: "local_path" | "upload";
  source_label: string;
  input_path: string;
  output_path: string;
  format: TaskFormat;
  timestamps: boolean;
  hotword: string;
  batch_size_s: number;
  status: TaskStatus;
  progress_percent: number;
  stage_message: string;
  created_at: string;
  upload_id: string | null;
  started_at: string | null;
  finished_at: string | null;
  file_size_bytes: number | null;
  audio_duration_seconds: number | null;
  extract_seconds: number | null;
  transcribe_seconds: number | null;
  total_seconds: number | null;
  text_preview: string;
  error: string | null;
  owner: string;
  input_exists: boolean;
  output_exists: boolean;
}

export interface TaskResultResponse {
  id: string;
  format: TaskFormat;
  output_path: string;
  content: string;
}

export interface FsShortcut {
  label: string;
  path: string;
}

export interface FsEntry {
  name: string;
  path: string;
  is_dir: boolean;
  is_media: boolean;
  size_bytes: number | null;
}

export interface FsBrowseResponse {
  current_path: string;
  parent_path: string;
  shortcuts: FsShortcut[];
  entries: FsEntry[];
}

export type WsEvent =
  | {
      type: "snapshot";
      user: UserInfo;
      health: HealthInfo;
      uploads: UploadRecord[];
      tasks: TaskRecord[];
    }
  | { type: "health_updated"; health: HealthInfo }
  | { type: "upload_updated"; upload: UploadRecord }
  | { type: "upload_removed"; upload_id: string }
  | { type: "task_updated"; task: TaskRecord }
  | { type: "task_removed"; task_id: string }
  | { type: "pong" };
