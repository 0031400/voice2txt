import { DownloadPanel } from "../components/DownloadPanel";
import { PageHeader } from "../components/PageHeader";
import { UploadPanel } from "../components/UploadPanel";
import type { UploadRecord } from "../types/api";

interface UploadsPageProps {
  uploads: UploadRecord[];
  isAdmin: boolean;
}

export function UploadsPage({ uploads, isAdmin }: UploadsPageProps) {
  const uploading = uploads.filter((u) => u.status === "uploading").length;
  const downloading = uploads.filter((u) => u.status === "downloading").length;
  const ready = uploads.filter((u) => u.status === "ready").length;
  const failed = uploads.filter((u) => u.status === "failed").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="上传任务列表"
        description={
          isAdmin
            ? "文件按用户保存到 in/<用户名>/<uuid>.<后缀>；管理员可查看、重命名、删除所有用户的文件"
            : "文件保存到 in/<用户名>/<uuid>.<后缀>；可上传或粘贴链接下载音频，支持重命名、删除"
        }
      >
        <StatItem dot="bg-[#0d0d0d]" label="全部" value={uploads.length} />
        <StatItem dot="bg-amber-500" label="上传中" value={uploading} />
        {downloading > 0 && <StatItem dot="bg-sky-500" label="下载中" value={downloading} />}
        <StatItem dot="bg-emerald-500" label="已就绪" value={ready} />
        {failed > 0 && <StatItem dot="bg-rose-500" label="失败" value={failed} />}
      </PageHeader>

      <DownloadPanel />
      <UploadPanel uploads={uploads} showOwner={isAdmin} />
    </div>
  );
}

interface StatItemProps {
  dot: string;
  label: string;
  value: number;
}

function StatItem({ dot, label, value }: StatItemProps) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3 py-1 text-xs text-[#5d5d5d]">
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
      <span className="font-medium tabular-nums text-[#0d0d0d]">{value}</span>
    </span>
  );
}
