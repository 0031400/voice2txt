import { PageHeader } from "../components/PageHeader";
import { UploadPanel } from "../components/UploadPanel";
import type { UploadRecord } from "../types/api";

interface UploadsPageProps {
  uploads: UploadRecord[];
  isAdmin: boolean;
}

export function UploadsPage({ uploads, isAdmin }: UploadsPageProps) {
  const uploading = uploads.filter((u) => u.status === "uploading").length;
  const ready = uploads.filter((u) => u.status === "ready").length;
  const failed = uploads.filter((u) => u.status === "failed").length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="上传任务列表"
        description={
          isAdmin
            ? "文件按用户保存到 in/<用户名>/<uuid>.<后缀>；管理员可查看、重命名、删除所有用户的文件"
            : "文件保存到 in/<用户名>/<uuid>.<后缀>；可重命名、删除，上传中的文件也可以直接创建转换任务"
        }
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700">
          全部 <span className="font-semibold tabular-nums">{uploads.length}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
          上传中 <span className="font-semibold tabular-nums">{uploading}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          已就绪 <span className="font-semibold tabular-nums">{ready}</span>
        </span>
        {failed > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700">
            失败 <span className="font-semibold tabular-nums">{failed}</span>
          </span>
        )}
      </PageHeader>

      <UploadPanel uploads={uploads} showOwner={isAdmin} />
    </div>
  );
}
