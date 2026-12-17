import { PageHeader } from "../components/PageHeader";
import { CreateTaskPanel } from "../components/CreateTaskPanel";
import type { UploadRecord } from "../types/api";

interface NewTaskPageProps {
  uploads: UploadRecord[];
  isAdmin: boolean;
}

export function NewTaskPage({ uploads, isAdmin }: NewTaskPageProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="新建任务"
        description="从文件列表（已上传的文件，含正在上传）中选择来源，设置格式后创建转写任务"
      />
      <CreateTaskPanel uploads={uploads} isAdmin={isAdmin} />
    </div>
  );
}
