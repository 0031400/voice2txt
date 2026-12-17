import { useState, type FormEvent } from "react";
import { AudioLines, CircleAlert } from "lucide-react";
import { login } from "../services/api";
import type { UserInfo } from "../types/api";

interface LoginPageProps {
  onLoggedIn: (token: string, user: UserInfo) => void;
}

export function LoginPage({ onLoggedIn }: LoginPageProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("请输入账号和密码");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await login(username.trim(), password);
      onLoggedIn(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-white px-4 py-10 text-[#0d0d0d]">
      <div className="w-full max-w-[360px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#0d0d0d] text-white">
            <AudioLines className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0d0d0d]">登录 Voice2Txt</h1>
          <p className="mt-2 text-sm text-[#6b6b6b]">本地语音转文字服务</p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#5d5d5d]">账号</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              placeholder="用户名"
              className="w-full rounded-2xl border border-[#e5e5e5] bg-white px-4 py-3 text-sm text-[#0d0d0d] outline-none placeholder:text-[#b4b4b4] transition focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#5d5d5d]">密码</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="密码"
              className="w-full rounded-2xl border border-[#e5e5e5] bg-white px-4 py-3 text-sm text-[#0d0d0d] outline-none placeholder:text-[#b4b4b4] transition focus:border-[#0d0d0d] focus:ring-2 focus:ring-black/5"
            />
          </label>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 w-full rounded-full bg-[#0d0d0d] px-4 py-3 text-sm font-medium text-white transition hover:bg-[#2f2f2f] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitting ? "正在登录..." : "登录"}
          </button>
        </form>

        <p className="mt-6 text-center text-xs leading-relaxed text-[#8f8f8f]">
          账号密码由服务端 config.json 中的 users 配置
        </p>
      </div>
    </div>
  );
}
