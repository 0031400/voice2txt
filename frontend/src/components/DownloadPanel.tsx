import { useState, type FormEvent } from "react";
import { Check, CircleAlert, Download, Link2 } from "lucide-react";
import { createDownload } from "../services/api";

export function DownloadPanel() {
  const [url, setUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setError("请输入以 http:// 或 https:// 开头的视频链接");
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await createDownload(trimmed);
      const name = res.upload.filename.replace(/\.m4a$/i, "");
      setNotice(`已开始下载「${name}」，进度实时显示在下方文件列表`);
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建下载失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-3xl border border-[#e5e5e5] bg-white p-5 sm:p-6">
      <div className="mb-1 flex items-center gap-2">
        <Link2 className="h-4 w-4 text-[#5d5d5d]" />
        <h2 className="text-sm font-semibold text-[#0d0d0d]">从链接下载音频</h2>
      </div>
      <p className="mb-4 text-xs leading-relaxed text-[#8f8f8f]">
        粘贴视频链接（支持 Bilibili 等 yt-dlp 支持的站点），服务端使用 yt-dlp 仅下载最佳音轨并转为 M4A，
        保存到 <code className="rounded-md bg-[#fafafa] px-1.5 py-0.5 ring-1 ring-[#e5e5e5]">in/&lt;用户名&gt;/&lt;uuid&gt;.m4a</code>
        ；下载进度通过 WebSocket 实时更新，下载过程中也可以直接创建转换任务
      </p>

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#a3a3a3]" />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.bilibili.com/video/BV..."
            className="w-full rounded-full border border-[#e5e5e5] bg-white py-2.5 pl-9 pr-4 text-sm text-[#0d0d0d] outline-none placeholder:text-[#b4b4b4] transition focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
          />
        </div>
        <button
          type="submit"
          disabled={submitting || !url.trim()}
          className="inline-flex items-center gap-2 rounded-full bg-[#0d0d0d] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2f2f2f] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Download className="h-4 w-4" />
          {submitting ? "正在解析..." : "下载音频"}
        </button>
      </form>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#e5e5e5] bg-[#fafafa] px-3.5 py-2.5 text-xs text-[#0d0d0d]">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}
    </section>
  );
}
