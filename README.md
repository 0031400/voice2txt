# Voice2Txt

基于 FunASR **Paraformer-zh**（+ `fsmn-vad` 端点检测 + `ct-punc` 标点恢复）的本地音视频转文字工具，提供命令行与本地 HTTP 工作台两种用法。模型在服务启动时加载一次并常驻内存，后续任务无需重复加载。

## 目录结构

```text
voice2txt/
├── main.py                 # CLI 入口：单文件转写
├── server.py               # HTTP 服务入口（启动时预加载模型）
├── app/                    # 后端（FastAPI）
│   ├── main.py             # create_app / 路由注册 / WebSocket / 静态前端托管
│   ├── config.py           # 路径常量、媒体扩展名、工具函数
│   ├── schemas.py          # Pydantic 请求模型 + TaskRecord / UploadRecord
│   ├── engine.py           # ParaformerEngine（模型加载、ffmpeg 提取、转写、进度回调）
│   ├── manager.py          # ServiceManager（上传库、任务队列、单 worker、JSON 持久化、超时清理）
│   ├── ws.py               # WebSocket 连接管理与广播（线程安全）
│   └── routes/
│       ├── auth.py         # 登录 / 登出 / 当前用户
│       ├── health.py       # GET  /api/health
│       ├── uploads.py      # 上传初始化 / 二进制流式上传 / 列表 / 重命名 / 删除
│       ├── downloads.py    # POST /api/downloads（yt-dlp 服务端下载音频）
│       └── tasks.py        # 任务创建、查询、结果、下载、重转、删除
├── frontend/               # 前端（React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + React Router + Yarn）
│   └── src/
│       ├── App.tsx                  # 登录态 + 路由：/tasks、/new、/uploads（/ 重定向到 /tasks）
│       ├── types/api.ts
│       ├── lib/format.ts
│       ├── services/api.ts          # REST 封装 + XHR 流式上传（含客户端进度）
│       ├── hooks/useVoice2TxtWs.ts  # WebSocket 实时快照/增量更新 + 自动重连
│       ├── pages/
│       │   ├── LoginPage.tsx        # 登录页
│       │   ├── TasksPage.tsx        # 转换任务列表
│       │   ├── NewTaskPage.tsx      # 新建任务
│       │   └── UploadsPage.tsx      # 上传任务列表（文件列表）
│       └── components/
│           ├── Sidebar.tsx          # ChatGPT 风格左侧导航栏（三个页面切换 + 用户信息/退出）
│           ├── TopStatus.tsx        # 顶部右侧状态条（WebSocket 连接、模型状态、队列计数）
│           ├── PageHeader.tsx       # 页面标题与右侧统计
│           ├── UploadPanel.tsx      # 拖拽/选择上传、实时进度、重命名、删除
│           ├── DownloadPanel.tsx    # 粘贴视频链接，服务端 yt-dlp 下载音频
│           ├── CreateTaskPanel.tsx  # 从文件列表勾选文件（含上传中）+ 转写参数
│           ├── TaskList.tsx         # 任务队列与筛选
│           ├── TaskCard.tsx         # 单个任务进度/结果/操作
│           └── ResultDrawer.tsx     # 查看结果、复制、下载
├── in/                     # 上传文件目录：in/<用户名>/<uuid>.<后缀>
├── out/                    # 输出目录：out/<用户名>/
└── tmp/                    # 任务/上传历史 JSON（已 gitignore）
```

## 快速开始

### 方式一：HTTP 工作台（推荐）

构建前端（只需一次，之后改前端才需要重新构建）：

```powershell
cd D:\file\python\voice2txt\frontend
yarn install
yarn build
```

启动服务（启动时加载模型约 30 秒，之后访问页面即可使用）：

```powershell
cd D:\file\python\voice2txt
uv run python server.py -c config.json
```

浏览器打开 http://127.0.0.1:8000 。

服务端所有配置均来自配置文件（`-c` 指定，支持 JSON / TOML；省略 `-c` 时默认读取项目根目录的 `config.json`），不接受其他命令行参数，也不读取任何环境变量。默认 `config.json`：

```json
{
  "host": "127.0.0.1",
  "port": 8000,
  "device": "auto",
  "offline": false,
  "check_remote": false,
  "users": [
    { "username": "admin", "password": "admin123", "type": "admin" },
    { "username": "user", "password": "user123", "type": "user" }
  ]
}
```

- `host` / `port`：监听地址与端口
- `device`：推理设备，`auto`（有 CUDA 用 GPU，否则 CPU）/ `cpu` / `cuda:0`
- CPU 推理线程数不需要配置：始终自动使用系统逻辑 CPU 数量（`os.cpu_count()`）
- `offline`：纯离线模式，仅使用本地缓存模型（缺失时报错）
- `check_remote`：启动时联网校验模型更新（默认关闭，优先直连本地缓存；不能与 `offline` 同时为 `true`）
- `users`：登录账号列表（必填），每项为 `{username, password, type}`，`type` 为 `admin` 或 `user`，至少需要一个 `admin`，用户名不能重复

前端开发模式（热更新，`/api` 与 `/ws` 自动代理到 8000 端口）：

```powershell
cd D:\file\python\voice2txt\frontend
yarn dev
```

### 方式二：命令行单文件转写

```powershell
cd D:\file\python\voice2txt
uv run python main.py "D:\path\to\input.mp4" "out\output.txt"
uv run python main.py "D:\path\to\input.mp4" "out\output.srt"
```

## 功能说明

- **账号与权限**：
  - 账号密码写在 `config.json` 的 `users` 中，前端需登录后使用
  - 登录成功后签发 **JWT（HS256）**，有效期 24 小时；签名密钥每次服务启动时随机生成（仅存内存），**服务重启后所有已签发 token 立即失效**，需要重新登录；登出会把该 token 的 `jti` 加入撤销名单
  - 其他接口通过 `Authorization: Bearer <token>` 携带；WebSocket 用 `/ws?token=<token>`；下载链接支持 `?token=<token>`
  - `user`：只能看到并操作自己的文件与转换任务
  - `admin`：可以查看与控制所有用户的文件与任务（查看结果/下载/重新转写/删除/重命名/删除文件）
  - 输出目录按用户划分：任务结果（含重新转写）始终保存到创建者自己的 `out/<用户名>/` 目录
  - WebSocket 事件按归属过滤：普通用户只会收到自己的上传/任务事件，管理员会收到全部事件
- **模型常驻与后台加载**：HTTP 服务启动后立即对外提供页面与接口，模型在后台线程加载（`/api/health` 的 `model_status` 为 `loading` / `ready` / `error`，含 `model_error`）；加载期间可正常登录、上传、下载和创建任务（任务排队等待模型就绪后自动开始）。若模型加载失败：`model_status=error`，任务列表页与新建任务页显示「模型加载失败，无法继续任务」及错误原因，创建任务 / 重新转写返回 503，已排队任务不会执行。
- **WebSocket 实时进展**（`/ws`）：
  - 连接时下发 `snapshot`（当前用户、健康状态、可见的文件列表与任务列表）
  - 上传进度 `upload_updated`（含重命名）、上传移除 `upload_removed`
  - 任务进度 `task_updated`：排队 → 提取音频 → VAD 分段 → 逐段识别（百分比）→ 标点/时间轴 → 完成/失败，以及 `task_removed`
  - 健康状态 `health_updated`（队列数、运行数、上传中数量）
- **文件存储（上传）**：
  - `in/` 按用户名划分子目录：用户上传的文件只会保存到 `in/<用户名>/` 下
  - 物理文件名固定为 `<uuid>.<后缀>`（带连字符的标准 UUID，如 `in/user/4b25674a-22e1-4672-9c29-ae83319d55e4.mp4`）；原始文件名作为显示名称保存在记录中
  - 文件列表支持**重命名**（仅修改显示名称，不改变磁盘上的 uuid 文件）与**删除**（同时删除磁盘文件），文件所有者与管理员均可操作
  - 上传过程中即可在「新建任务」中勾选该文件，任务会进入 `waiting_upload` 状态并在上传完成后自动开始转写
  - 客户端断开或长时间无数据的上传会被自动标记为失败并清理
- **链接下载音频（yt-dlp）**：
  - 在上传任务列表页粘贴视频链接（如 Bilibili `https://www.bilibili.com/video/BV...`），服务端使用 yt-dlp Python API（`yt_dlp.YoutubeDL`）解析视频并仅下载最佳音轨，经 ffmpeg 提取为 M4A
  - **多 P / 合集 / 播放列表**：点击「解析并下载」先解析出全部条目（显示标题与时长），弹窗式列表支持逐个勾选、全选/清空，点击「下载所选」批量创建下载任务；单个视频则解析后直接开始下载。解析使用 yt-dlp flat 模式快速取条目，多 P 视频再通过 B 站 view API 补全每集标题与时长，因此 100+ 集的课程也能在 2~3 秒内完成解析
  - 保存位置与上传一致：`in/<用户名>/<uuid>.m4a`，显示名称为视频标题 + `.m4a`；记录 `source_url`；下载进度经 WebSocket `upload_updated` 实时推送，状态为 `downloading`，完成后转为 `ready`
  - 下载中的文件同样可以在「新建任务」中勾选，任务会等待下载完成后自动开始；下载中不可重命名/删除；服务重启时未完成的下载标记为失败
- **新建任务**：只能从文件列表（已上传的文件，含正在上传的）中选择；文件较多时支持按文件名/所属用户搜索、按状态（全部/已就绪/上传中）与所属用户（admin）筛选、可滚动文件列表、「全选筛选结果」、已选文件标签汇总与逐个移除
- **转写参数**：输出格式 `txt / srt / json`、TXT 句级时间戳、热词、批处理时长
- **转换任务列表**：每个任务默认单行展示，右侧为「查看结果 / 下载 / 重新转写 / 删除」以及进行中任务的「停止 / 取消」操作按钮；每页 10 条，支持上一页/下一页、页码按钮、跳转到指定页，以及按创建时间倒序/正序切换
- **任务停止 / 取消**：
  - `waiting_upload`、`queued` 状态的任务立即取消；`extracting` / `transcribing` 状态的任务先显示「正在停止任务...」，在下一个检查点中断（ffmpeg 提取进程会被直接终止，识别在当前分段批次结束后中止）
  - 取消后任务状态为 `cancelled`（已取消），不会产生输出文件，可重新转写或删除；管理员可停止 / 取消所有用户的任务
- **任务结果**：在线查看、复制全文、下载文件、按相同参数重新转写、删除记录
- **优雅停止**：收到退出信号（终端 Ctrl+C，或 Ctrl+Break / SIGTERM）后按顺序停止：① uvicorn 先停止接收新的 HTTP 连接并等待在途请求（`timeout_graceful_shutdown=10` 秒）；② 停止上传超时清理线程；③ 中断进行中的 yt-dlp 下载并清理半成品，标记为「服务关闭，下载已中断」；④ 请求转写线程中断当前任务（ffmpeg 进程被终止、识别在下一检查点中止），该任务会写回 `queued` 状态，下次启动时自动重新排队继续；已排队的任务保持 `queued`；⑤ 最后卸载释放模型（`engine=None` + `gc.collect()` + 清理 CUDA 缓存），日志依次输出「HTTP 已停止接收新连接 → 正在停止后台任务 → 模型已卸载释放 → 服务关闭完成」
- **持久化**：任务与上传记录保存在 `tmp/tasks.json`、`tmp/uploads.json`；服务重启时未完成任务会标记为中断（优雅停止时被中断的运行中任务会恢复为 `queued` 并在启动后继续执行）

## 主要 API

除 `/api/auth/login` 与前端静态资源外，所有接口均需携带 `Authorization: Bearer <token>`。

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| POST | `/api/auth/login` | 登录 `{username, password}`，返回 `{token, user}`（JWT） |
| POST | `/api/auth/logout` | 登出并撤销当前 token |
| GET | `/api/auth/me` | 当前登录用户 `{username, role}` |
| GET | `/api/health` | 服务与模型状态（普通用户仅统计自己的任务） |
| POST | `/api/uploads/init` | 初始化上传 `{filename, size_bytes}`，返回 `upload.id`，文件预分配为 `in/<用户名>/<uuid>.<后缀>` |
| PUT | `/api/uploads/{id}/content` | 以 `application/octet-stream` 流式上传文件内容 |
| GET | `/api/uploads` | 文件列表（普通用户仅自己的，admin 为全部） |
| POST | `/api/uploads/{id}/rename` | 重命名 `{filename}`（仅改显示名称；所有者/admin） |
| DELETE | `/api/uploads/{id}` | 删除文件及磁盘上的 uuid 文件（所有者/admin） |
| POST | `/api/downloads/probe` | 解析链接 `{url}`，返回 `{title, uploader, is_playlist, entries:[{index, url, title, duration}]}`，不下载 |
| POST | `/api/downloads` | 创建下载：`{url}`（单视频）或 `{entries:[{url, title, duration}]}`（多选条目），返回 `uploads`/`count`，后台线程用 yt-dlp 下载音频到 `in/<用户名>/<uuid>.m4a` |
| POST | `/api/tasks` | 创建任务 `{upload_ids, format, timestamps, hotword, batch_size_s}`；只能选择文件列表中的文件，结果输出到 `out/<创建者用户名>/` |
| GET | `/api/tasks`、`/api/tasks/{id}` | 任务列表 / 单个任务（普通用户仅自己的） |
| GET | `/api/tasks/{id}/result`、`/api/tasks/{id}/download` | 结果内容 / 下载输出文件（支持 `?token=`） |
| POST | `/api/tasks/{id}/retranscribe` | 按新参数重新转写 |
| POST | `/api/tasks/{id}/cancel` | 停止 / 取消任务（等待或排队中立即取消，执行中在下一检查点中止） |
| DELETE | `/api/tasks/{id}` | 删除任务 |
| WS | `/ws` | 实时事件推送 |
