import { useState, type FormEvent } from "react";
import { Check, CircleAlert, Download, Link2 } from "lucide-react";
import { createDownload, probeDownload } from "../services/api";
import type { DownloadProbeResponse } from "../types/api";
import { formatDuration } from "../lib/format";

export function DownloadPanel() {
  const [url, setUrl] = useState("");
  const [probing, setProbing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [probe, setProbe] = useState<DownloadProbeResponse | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  function resetProbe() {
    setProbe(null);
    setSelected(new Set());
  }

  async function handleParse(e: FormEvent) {
    e.preventDefault();
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setError("请输入以 http:// 或 https:// 开头的视频链接");
      return;
    }
    setError(null);
    setNotice(null);
    setProbing(true);
    try {
      const res = await probeDownload(trimmed);
      if (!res.is_playlist) {
        // Single video: start downloading right away.
        const entry = res.entries[0];
        if (!entry) {
          setError("该链接中没有可下载的视频");
          return;
        }
        const started = await createDownload({
          entries: [{ url: entry.url, title: entry.title, duration: entry.duration }],
        });
        setNotice(`已开始下载「${res.title || entry.title}」，进度实时显示在下方文件列表`);
        setUrl("");
        resetProbe();
        void started;
        return;
      }
      // Multi-part video / playlist: let the user pick which entries to download.
      setProbe(res);
      setSelected(new Set(res.entries.map((x) => x.index)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "解析链接失败");
    } finally {
      setProbing(false);
    }
  }

  function toggleEntry(index: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  async function handleDownloadSelected() {
    if (!probe || selected.size === 0) return;
    setError(null);
    setNotice(null);
    setDownloading(true);
    try {
      const entries = probe.entries
        .filter((x) => selected.has(x.index))
        .map((x) => ({ url: x.url, title: x.title, duration: x.duration }));
      const res = await createDownload({ entries });
      setNotice(`已开始下载 ${res.count} 个音频，进度实时显示在下方文件列表`);
      setUrl("");
      resetProbe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建下载失败");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="rounded-3xl border border-[#e5e5e5] bg-white p-5 sm:p-6">
      <div className="mb-1 flex items-center gap-2">
        <Link2 className="h-4 w-4 text-[#5d5d5d]" />
        <h2 className="text-sm font-semibold text-[#0d0d0d]">从链接下载音频</h2>
      </div>
      <p className="mb-4 text-xs leading-relaxed text-[#8f8f8f]">
        粘贴视频链接（支持 Bilibili 等 yt-dlp 支持的站点）。单个视频解析后直接开始下载；多 P / 合集类链接会先列出所有视频，勾选后批量下载最佳音轨并转为 M4A，保存到{" "}
        <code className="rounded-md bg-[#fafafa] px-1.5 py-0.5 ring-1 ring-[#e5e5e5]">in/&lt;用户名&gt;/&lt;uuid&gt;.m4a</code>
        ；下载进度通过 WebSocket 实时更新，下载中也可以直接创建转换任务
      </p>

      <form onSubmit={(e) => void handleParse(e)} className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#a3a3a3]" />
          <input
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (probe) resetProbe();
            }}
            placeholder="https://www.bilibili.com/video/BV..."
            className="w-full rounded-full border border-[#e5e5e5] bg-white py-2.5 pl-9 pr-4 text-sm text-[#0d0d0d] outline-none placeholder:text-[#b4b4b4] transition focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
          />
        </div>
        <button
          type="submit"
          disabled={probing || downloading || !url.trim()}
          className="inline-flex items-center gap-2 rounded-full bg-[#0d0d0d] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2f2f2f] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Download className="h-4 w-4" />
          {probing ? "正在解析..." : "解析并下载"}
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

      {probe && (
        <div className="mt-4 rounded-2xl border border-[#e5e5e5] bg-[#fafafa] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-[#0d0d0d]" title={probe.title}>
                {probe.title}
              </div>
              <div className="mt-0.5 text-xs text-[#8f8f8f]">
                {probe.uploader ? `${probe.uploader} · ` : ""}共 {probe.entries.length} 个视频，已选{" "}
                <span className="font-medium text-[#0d0d0d]">{selected.size}</span> 个
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setSelected(new Set(probe.entries.map((x) => x.index)))}
                className="font-medium text-[#0d0d0d] underline-offset-4 hover:underline"
              >
                全选
              </button>
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="text-[#8f8f8f] hover:text-[#0d0d0d]"
              >
                清空
              </button>
            </div>
          </div>

          <ul className="mt-3 max-h-[280px] divide-y divide-[#ececec] overflow-y-auto rounded-2xl border border-[#e5e5e5] bg-white">
            {probe.entries.map((entry) => {
              const checked = selected.has(entry.index);
              return (
                <li key={entry.index}>
                  <button
                    type="button"
                    onClick={() => toggleEntry(entry.index)}
                    className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition ${
                      checked ? "bg-[#f5f5f5]" : "bg-white hover:bg-[#fafafa]"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition ${
                        checked
                          ? "border-[#0d0d0d] bg-[#0d0d0d] text-white"
                          : "border-[#cfcfcf] bg-white"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                    <span className="w-8 shrink-0 text-xs tabular-nums text-[#8f8f8f]">
                      P{entry.index}
                    </span>
                    <span
                      className="min-w-0 flex-1 truncate text-sm text-[#0d0d0d]"
                      title={entry.title}
                    >
                      {entry.title}
                    </span>
                    {entry.duration != null && (
                      <span className="shrink-0 text-xs tabular-nums text-[#8f8f8f]">
                        {formatDuration(entry.duration)}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetProbe}
              className="rounded-full border border-[#e5e5e5] bg-white px-4 py-2 text-xs font-medium text-[#5d5d5d] transition hover:bg-[#f7f7f7] hover:text-[#0d0d0d]"
            >
              取消
            </button>
            <button
              type="button"
              disabled={downloading || selected.size === 0}
              onClick={() => void handleDownloadSelected()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0d0d0d] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#2f2f2f] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              {downloading ? "正在创建..." : `下载所选 (${selected.size})`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
