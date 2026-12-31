---
title: "@webpodjs/sdk"
description: "@webpodjs/sdk 的 API 参考：Pod.boot 及其选项、进程、文件、网络、快照、工具、宿主进程和错误。"
sidebar:
  order: 1
---

`@webpodjs/sdk` 是 WebPod 的 JavaScript API，由纯 ES 模块组成，没有运行时依赖。

```ts
import { Pod, fsWorker, netWorker, WebPodError } from "@webpodjs/sdk";
```

| 入口 | |
|---|---|
| `@webpodjs/sdk` | 下文的全部内容 |
| `@webpodjs/sdk/testing` | `createMemoryBackend()`：无需引擎即可使用 API，用于测试 |
| `dist/coi-serviceworker.js` | 补充隔离响应头的 service worker（`ensureCrossOriginIsolation`） |
| `dist/preview-serviceworker.js` | 在应用的源上提供预览的 service worker |
| `dist/preview-relay.html`、`preview-relay.js` | 预览源的文件 |
| `dist/exec-frame.html` | 执行源的页面 |

## `Pod`

### `Pod.boot(options?)`

`static boot(options?: BootOptions): Promise<Pod>`

启动一个 pod，在其客户机代理程序响应（并挂载好共享工作区）后 resolve；设置 `waitFor` 时会更早 resolve。按名称使用内置镜像且应用没有提供引擎时（`Pod.boot({ image: "node-fast" })`，0.8.2 起），pod 在 SDK 的执行源（`Pod.defaultExecutionOrigin`）中启动，使用该执行源的引擎、Worker 和镜像副本（[启动](/zh-cn/docs/guides/booting/#直接使用-sdk)）。否则，没有 `engine` 或 `backend` 时以 `ENGINE_UNAVAILABLE` reject。在 Vite 应用中，`virtual:webpod` 的 `bootPod()` 会替你调用它（[Vite 插件](/zh-cn/docs/reference/vite-plugin/#bootpodoptions)）。

### `BootOptions`

| 选项 | 类型 | 默认值 | |
|---|---|---|---|
| `engine` | `EngineOptions` | | 引擎构建及其 Worker（见下文） |
| `memory` | `string \| number` | `"512MiB"`（未指定时取启动快照的值） | 客户机内存：`"256MiB"`、`"1GiB"` 或字节数 |
| `cpus` | `number` | 1 | vCPU 数；大于 1 时需要跨源隔离 |
| `persist` | `string` | | 持久化卷的名称；也用作 pod CA 的键（指纹保持稳定） |
| `image` | `string` | `"webpod/base"` | 记录在 `pod.config` 中的镜像名。在执行源中且没有 `engine.fs` 时，内置镜像（`base`、`node`、`node-fast`、`python`、`webpod/<name>`）会启动该执行源中的镜像副本（0.8.2） |
| `isolation` | `"auto" \| "require"` | `"auto"` | `"require"` 在没有跨源隔离时以 `NOT_ISOLATED` 失败（0.6.0 之前为 `UNSUPPORTED`） |
| `network` | `NetworkOptions` | | 客户机网络；需要 `engine.net` |
| `hostExec` | `HostExecOptions` | 关闭 | 宿主进程（实验性） |
| `executionOrigin` | `string \| false` | 无；有 `hostExec.node` 时为 `Pod.defaultExecutionOrigin` | 另一个站点上 `exec-frame.html` 的 URL：pod 在那里的隐藏 iframe 中运行。主机名的第一个标签为 `{key}` 时（`NAMESPACED_EXECUTION_ORIGIN`，0.9.0），它是启动 pod 的页面的键：该页面专属的执行源（[执行源](/zh-cn/docs/guides/execution-origin/#按嵌入方划分的执行源)）。`false`：在当前页面中运行 |
| `tools` | `ToolLock[]` | | pod 获得启动器的工具包，首次使用时下载 |
| `outputBuffer` | `number` | 1 MiB | pod 中进程的默认 `SpawnOptions.outputBuffer` |
| `waitFor` | `"workspace" \| "host" \| "guest"` | `"guest"` | `Pod.boot` 何时 resolve：FS Worker 提供工作区时、宿主进程就绪时，或客户机就绪时（[启动 pod](/zh-cn/docs/guides/booting/#客户机就绪之前)） |
| `ephemeral` | `boolean \| { maxBytes?, cache? }` | | 不在源的存储中保留 pod 的任何内容（[文件与快照](/zh-cn/docs/guides/files/#临时-pod)）；需要以数据形式提供 `engine.fs`，或在其 init 中带上 `ephemeral`；不能与 `persist` 同时使用 |
| `guest` | `boolean \| "on-demand"` | `true` | `false`：纯宿主 pod，没有引擎和客户机，只在工作区和宿主共享上运行宿主进程（需要 `hostExec.node`，以及不带镜像的 `engine.fs`）。`"on-demand"`（0.6.0）：接受完整 pod 选项的纯宿主 pod，直到 `pod.attachGuest()` 把客户机启动进来 |
| `backend` | `PodBackend \| (config) => PodBackend` | | 代替引擎的自定义后端 |

### `EngineOptions`

| 选项 | 默认值 | |
|---|---|---|
| `manifestUrl` | （必填） | 引擎构建的 `engine-manifest.json` 的 URL |
| `fs` | | FS Worker：`() => fsWorker(url, init)`（工厂函数：引擎在它打开卷的同时启动，启动快照失败时可回退到冷启动），或已 await 的附件 |
| `net` | | net Worker：`netWorker(url, options?)`；同时提供预览和 `pod.fetch` |
| `bootSnapshot` | | 已发布启动快照（`<image>/boot/`）的 URL，由新 pod 恢复；也可以是多个：镜像在其他客户机内存下的变体（`boot-384m/`），取与 `memory` 对应的那个，否则在手机或平板上取内存最小的那个；需要以工厂函数形式提供 `fs` |
| `bootSnapshotResume` | `"first"` | `"always"`：每次启动都重新使用启动快照的数据盘恢复，这会丢弃客户机在共享目录之外所做的修改（默认情况下，之后的启动以 pod 自己的数据盘恢复 0.5 的快照） |
| `snapshot`、`snapshotFallback` | | 恢复内存快照（`pod.backend.snapshotMemory(name)`）；除非 `snapshotFallback: false`，否则失败时回退到冷启动 |
| `cmdline` | 启动快照的值 | 额外的内核命令行 |
| `freezePaths` | `["/data"]` | 磁盘快照期间冻结的文件系统 |
| `caCertificate` | net Worker 的 pod CA | 安装到客户机信任库中的 CA 证书（PEM） |
| `onLog(level, text)` | 警告输出到控制台 | 引擎和 Worker 的日志 |
| `onConsole(bytes)` | | 客户机控制台从第一个字节起的输出 |
| `engineTimeoutMs` | 60000 | 直到引擎报告其通道为止（页面可见且主线程空闲的时间，从引擎下载完成后开始计） |
| `bootTimeoutMs` | 120000 | 从通道就绪到代理程序打招呼（下载仍有进展时会继续等待） |
| `downloadStallMs` | 30000 | 启动所等待的下载允许没有进展的最长时间 |
| `agentRestarts` | 3 | 一分钟内代理程序重启多少次之后 pod 仍继续运行 |
| `tbSize` | 256；手机、平板和内存 ≤ 4 GB 的设备为 128 | TCG 翻译缓冲区，MiB |
| `prepare` | `true` | 在 FS Worker 打开卷的同时启动引擎 |
| `prepared` | | 用 `PodHost.prepare({ manifestUrl, memoryBytes })` 提前启动的引擎 |
| `pumps` | `"worker"` | 控制台、代理程序和 QMP 环形缓冲区在哪里泵送（`"main"`：页面主线程） |
| `mounts` | | 由其他 `PodFs` 实现提供的 `pod.fs` 子树 |
| `blocks` | | 额外的块设备 |

使用 `executionOrigin` 时，`engine.fs` 和 `engine.net` 以数据形式给出：`{ url, init, options }` 和 `{ url, options }`，并且只有 `onLog`、`onConsole`、各 Worker 的 `options.onLog` 以及 `network.relay.getToken` 可以是函数（[执行源](/zh-cn/docs/guides/execution-origin/)）。

### `fsWorker(url, init, options?)` 与 `netWorker(url, options?)`

`fsWorker` 启动 FS Worker（`@webpodjs/fs-worker` 的 `dist/worker.js`），并以其附件 resolve。主要的 `init` 字段：

| 字段 | |
|---|---|
| `podId` | pod 在 OPFS 中的存储名 |
| `imageUrl`、`manifestUrl` | 镜像的 `root.erofs` 和 `root.erofs.wpim`（旁边的 `.wpz` 和 `.prefetch.json` 按名称自动查找）；`imageUrl: null`：没有磁盘，用于纯宿主 pod |
| `dataSize` | 数据盘大小（字节） |
| `workspace` | `{}` 表示共享的 `/workspace`（`mountPoint`、`localPaths`（默认 `["node_modules"]`）、`packs`），或 `false` |
| `restore` | 提供服务前要恢复的快照 |
| `shares` | 宿主共享（`node-fast` 为 `["webpod-home", "webpod-tmp"]`；`webpod-trees` 用于在客户机中提供宿主进程的只读树，需要镜像在构建时带上它） |
| `ephemeral` | `true` 或 `{ maxBytes?, cache? }`：磁盘、工作区和共享都在内存中（`engine.fs` 以数据形式提供时，`Pod.boot({ ephemeral })` 会自动加上它） |
| `dataBackend` | `"auto"`（默认）、`"opfs"`、`"idb"` 或 `"memory"` |

完整列表见 [`packages/fs-worker/README.md`](https://github.com/webpodjs/webpod/blob/main/packages/fs-worker/README.md)。`netWorker` 返回 net Worker（`@webpodjs/net-worker` 的 `dist/worker.js`）的附件；它的选项有 `network`、`onLog` 和 `caKey`（[`packages/net-worker/README.md`](https://github.com/webpodjs/webpod/blob/main/packages/net-worker/README.md)）。

### 静态属性

| | |
|---|---|
| `Pod.listStorage(options?)` | 在本源中有存储的 pod：`Promise<{ id, inUse, bytes? }[]>`。`executionOrigin`：某个 pod 的执行源中的 pod（与其 `Pod.boot` 的取值相同）；`sizes: true` 会加上 `bytes` |
| `Pod.deleteStorage(id, options?)` | 删除一个 pod 的数据盘、快照、工作区、主目录共享、pod CA 和 IndexedDB 存储：`Promise<{ removed: string[] }>`；pod 正在使用时以 `EBUSY` 失败，除非 `wait: true`（`signal` 用于放弃等待）；`executionOrigin`、`caKey`（[文件与快照](/zh-cn/docs/guides/files/#列出与删除-pod)） |
| `Pod.listSharedStorage(options?)` | 源中各 pod 共享、`listStorage` 不计入的内容（0.6.0）：`Promise<{ tools, imageChunks?, snapshotChunks? }>`，`tools` 是为所有 pod 只保存一份的工具包（`{ name, version, integrity, bytes, lastUsed, inUse }`）；`sizes: true` 加上镜像和快照缓存的字节数；`executionOrigin` 同上 |
| `Pod.deleteSharedStorage({ tools, executionOrigin? })` | 删除工具包（`tools: true`，或它们的 integrity），正在使用的除外：`Promise<{ removed, inUse }>`；工具包被删除的 pod 下次使用时会重新下载 |
| `Pod.allowSameSiteExecutionOrigin` | `false`（默认）：拒绝位于应用站点上的执行源；`true` 允许，并给出警告：其中的代码会得到应用的 SameSite cookie（[执行源](/zh-cn/docs/guides/execution-origin/#托管执行源)） |
| `Pod.defaultExecutionOrigin` | 带 `hostExec.node` 但没有 `executionOrigin` 的 pod 在哪里运行：`DEFAULT_EXECUTION_ORIGIN`，即 `https://webpodexec.top/webpod/v<VERSION>/sdk/exec-frame.html`。可设置为你自己的执行源，或 `false` 表示在页面中运行 |
| `Pod.attach(port, options?)` | 在本页面驱动另一个页面在 `port` 上共享的 pod（它 `pod.share()` 的 port，经 `window.postMessage` 交来）（0.8.0）：`Promise<Pod>`，可做的事由 share 的 `allow` 决定（其余为 `EACCES`）；本页面不启动任何东西，不持有 pod 的存储，也不需要跨源隔离。`timeoutMs`（默认 10 秒）为等待应答的时间；它的 `dispose()` 只是断开（[启动 pod](/zh-cn/docs/guides/booting/#把-pod-共享给另一个页面)） |
| `Pod.defaultPreviewRelay` | 没有 `relay` 时 `pod.net.expose` 在哪里显示预览：`DEFAULT_PREVIEW_RELAY`，即 `https://{id}.webpodsandbox.top/v<VERSION>/preview-relay.html`。可设置为你自己的预览源，或 `false` 表示使用应用的源 |

未发布的 SDK 构建（`VERSION` 为 `0.0.0`）默认在应用的源上显示预览。

### 实例成员

| 成员 | |
|---|---|
| `pod.id` | 该 pod 的随机 id，用于预览 URL |
| `pod.config` | `{ image, memoryBytes, cpus, persist, mode }` |
| `pod.mode` | `"iso"`（跨源隔离）或 `"noiso"` |
| `pod.ready` | `{ workspace, host, guest }`：启动各阶段的 promise，用于以 `waitFor` 启动的 pod（客户机没能启动时 `guest` 以原因 reject） |
| `pod.guestState` | `"booting"`、`"ready"`、`"failed"` 或 `"none"`（纯宿主 pod） |
| `pod.attachGuest()` | 以 `guest: "on-demand"` 启动的 pod：把客户机启动进来，宿主进程继续运行；客户机就绪后 resolve，失败时以原因 reject（之后再调用会重新启动）（0.6.0） |
| `pod.spawn(command, args?, options?)` | 启动一个进程：`PodProcess` |
| `pod.exec(command, args?, options?)` | 运行一个进程直到结束：`Promise<ExecResult>` |
| `pod.fs` | 客户机文件系统：`PodFs` |
| `pod.net.expose(port, options?)` | 显示客户机端口的 URL，用于 iframe |
| `pod.net.unexpose(port)` | 撤销该端口的预览：在 `expose` 再次提供它之前，其 URL 返回 503 |
| `pod.net.on("listen" \| "close", listener)`、`pod.net.listening()` | pod 正在监听的 TCP 端口，`{ port, address, runner, pid, command?, inspector? }`（`inspector: true`：宿主进程的 inspector 端口，0.6.0）：新的 `listen` 监听函数会先收到已经打开的端口（[预览](/zh-cn/docs/guides/previews/#监听中的端口)） |
| `pod.net.connect(port)` | 到客户机端口的原始 TCP 连接：`{ readable, writable, abort() }`；无程序监听时为 `ECONNREFUSED` |
| `pod.fetch(input, init?)` | 对 pod 中的服务器调用 `fetch()`（`http://localhost:PORT/...`），带上 pod 的 Cookie（0.7.0）；不跟随重定向 |
| `pod.net.webSocket(url, protocols?, options?)` | 连接 pod 中服务器的 WebSocket（`ws://localhost:PORT/path`），接口与浏览器的 `WebSocket` 相同，并带上 pod 的 Cookie；`options.headers`：握手的额外请求头（0.7.0；[预览](/zh-cn/docs/guides/previews/#websocket-与-cookie)） |
| `pod.net.cookies` | pod 的 Cookie 存储：pod 中服务器在 `pod.fetch` 和 `pod.net.webSocket` 的应答中设置的 Cookie，像浏览器那样发回（按主机和端口、路径、过期时间），在 `Pod` 对象存在期间保留；`clear(url?)` 清除它们（0.7.0） |
| `pod.snapshot(name, meta?)` | 拍摄磁盘快照：`Promise<SnapshotInfo>` |
| `pod.snapshots` | `PodSnapshots` |
| `pod.tools` | `PodTools`（wpm） |
| `pod.hostExec` | `PodHostExec` |
| `pod.console` | 客户机控制台：`{ readable, writable }` 字节流 |
| `pod.on("agent-restart", listener)` | 客户机代理程序开始了新会话；返回取消订阅的函数 |
| `pod.on("guest-state", listener)` | `guestState` 的每次变化（0.6.0） |
| `pod.on("released", listener)` | 页面从往返缓存中恢复，pod 已被释放；`event.preventDefault()` 会阻止页面重新加载（[浏览器支持与存储](/zh-cn/docs/guides/browser-support/#往返缓存中的页面)） |
| `pod.backend` | pod 运行所基于的后端（引擎后端，或执行源中的 `RemoteBackend`）；在发现 pod 的存储已被清除的那次启动中，它的 `storage.lost` 为 `{ since, seen }`，`storage.fresh` 表示所有存储是否都是新的（[浏览器支持与存储](/zh-cn/docs/guides/browser-support/#浏览器清除的存储)） |
| `pod.share({ allow, onDetach? })` | 把 pod 共享给另一个页面（0.8.0）：`PodShare`，其 `port` 交给那个页面用于 `Pod.attach`。`allow`：`fs`（`true` 或 `"read"`）、`spawn`、`net`、`console`、`hostExec`、`attachGuest`、`snapshots`，在 pod 运行的地方检查。一个 share 只给一个页面；那个页面离开时，它启动的进程收到 `SIGHUP`（`onDetach`：`"hangup"`、`"kill"` 或 `"keep"`）。`share.revoke()`、`share.state`、`share.on("attach" \| "detach")`。0.8.0 之前的执行源：`UNSUPPORTED` |
| `pod.attached` | 是否是另一个页面的 pod（`Pod.attach`） |
| `pod.disposed` | 是否已调用 `dispose()` |
| `pod.dispose(options?)` | 停止 pod；存储写回后 resolve。之后的调用以 `DISPOSED` 失败。`{ deleteStorage: true }`：随后在 pod 运行的地方删除它的存储 |

## 进程

### `SpawnOptions`

| 选项 | |
|---|---|
| `cwd` | 工作目录 |
| `env` | 合并到镜像的默认环境之上 |
| `pty` | `true`（80×24）或 `{ cols, rows }`：分配 PTY；stderr 合并到 stdout，除非 `env` 中已有，`TERM` 为 `xterm-256color` |
| `user` | `uid[:gid]` 或 `name[:group]`；默认为镜像的用户 |
| `stdin` | `ReadableStream<Uint8Array> \| Uint8Array \| string`，写入后关闭；不提供时 `process.stdin` 可写 |
| `outputBuffer` | 没有程序读取时每个输出流保留的字节数（默认 1 MiB；`Infinity` 表示不丢弃） |
| `ipc` | `true`：给进程一个 IPC 通道，与 node 的 `fork()` 给子进程的一样（`process.send`、`process.on("message")`），应用一端是 `PodProcess.ipc`；消息为 JSON。只有宿主 node 进程有：会在别处运行的 spawn 以 `UNSUPPORTED` 失败（0.7.0） |

### `ExecOptions`

在 `SpawnOptions` 的基础上增加：

| 选项 | |
|---|---|
| `maxBuffer` | stdout 和 stderr 各自最多收集的字节数（默认 16 MiB）：超过后进程被杀死，`exec` 以 `ENOBUFS` reject |
| `truncate` | `"tail"`：超过 `maxBuffer` 后保留最后的字节，进程继续运行 |

### `PodProcess`

```ts
interface PodProcess {
  readonly pid: Promise<number>;
  readonly stdin: WritableStream<Uint8Array>;
  readonly stdout: ReadableStream<Uint8Array>;
  readonly stderr: ReadableStream<Uint8Array>; // 使用 PTY 时为空
  readonly exit: Promise<ExitStatus>;          // 进程无法启动时 reject
  readonly dropped: { stdout: number; stderr: number };
  readonly runner?: "guest" | "host";
  readonly ipc?: ProcessIpc;                   // 以 ipc: true 启动时
  kill(signal?: Signal): Promise<void>;        // 默认 SIGTERM
  resize(size: { cols: number; rows: number }): Promise<void>;
}

interface ProcessIpc {                         // 与 node 的 ChildProcess 相同：send()、on("message" | "disconnect")
  send(message: unknown): void;
  disconnect(): void;
  readonly connected: boolean;
  on(event: "message", listener: (message: unknown) => void): () => void;
  on(event: "disconnect", listener: () => void): () => void;
}

interface ExitStatus {interface ExitStatus { code: number | null; signal: Signal | null; dropped?: { stdout: number; stderr: number } }
interface ExecResult extends ExitStatus { stdout: string; stderr: string }

type Signal = "SIGHUP" | "SIGINT" | "SIGQUIT" | "SIGKILL" | "SIGUSR1" | "SIGUSR2" | "SIGTERM"
  | "SIGCONT" | "SIGSTOP" | "SIGTSTP" | "SIGWINCH";
```

`SIGNAL_NUMBERS` 把每个信号映射到它的编号。

## 文件：`PodFs`

路径都是客户机中的绝对路径。

```ts
interface PodFs {
  readFile(path: string): Promise<Uint8Array>;
  readFile(path: string, encoding: "utf8"): Promise<string>;
  createReadStream(path: string): ReadableStream<Uint8Array>;
  writeFile(path: string, data: Uint8Array | string | ReadableStream<Uint8Array>,
            options?: { mode?: number; durable?: boolean }): Promise<void>; // durable：默认 true
  readdir(path: string): Promise<{ name: string; type: FileType }[]>;
  mkdir(path: string, options?: { recursive?: boolean; mode?: number }): Promise<void>;
  rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>;
  stat(path: string): Promise<Stat>;  // 跟随符号链接
  lstat(path: string): Promise<Stat>;
  rename(from: string, to: string): Promise<void>;
  chmod(path: string, mode: number): Promise<void>;
  symlink(target: string, path: string): Promise<void>;
  readlink(path: string): Promise<string>;
  watch(path: string, listener: (events: FsEvent[]) => void, options?: { recursive?: boolean; exclude?: string[] }): Promise<{ close(): Promise<void> }>; // 大约每 30 ms 最多一批
  sync?(): Promise<void>; // 之前写入的一切都已落盘
}

type FileType = "file" | "dir" | "symlink" | "other";
interface Stat { type: FileType; size: number; mode: number; mtime: number } // mtime：自纪元起的毫秒数
interface FsEvent { type: "create" | "modify" | "delete" | "overflow"; path: string }
```

### `exportTar(fs, path)` 与 `importTar(fs, tar, path)`

`exportTar(fs: PodFs, path: string): ReadableStream<Uint8Array>` 以流的形式输出一棵目录树的 tar 归档；`importTar(fs: PodFs, tar: Blob | ReadableStream<Uint8Array> | Uint8Array, path: string): Promise<TarImportResult>` 解开一个归档（`{ files, dirs, symlinks, skipped }`）。见[文件与快照](/zh-cn/docs/guides/files/#tar-导入与导出)。

## 网络

### `ExposeOptions`

`pod.net.expose(port, options?)`：

| 选项 | 默认值 | |
|---|---|---|
| `relay` | `Pod.defaultPreviewRelay` | 预览源的 `preview-relay.html` 的 URL（其中带 `{id}`：每个预览一个源），或 `false` 表示使用应用的源 |
| `startRetry` | 20 | 在这段秒数内，返回 502、503 或 504 的导航请求会被重试；`false` 或 0：不重试 |
| `serviceWorker` | `"./preview-serviceworker.js"` | `relay: false` 时：预览 service worker 的 URL |
| `scope` | worker 所在目录 | `relay: false` 时：它的注册作用域 |

### `NetworkOptions`

| 选项 | |
|---|---|
| `mode` | `"browser"`（默认）：HTTP(S) 通过 `fetch()`，WebSocket 通过浏览器。`"none"`：除非有路由允许，否则没有出站流量 |
| `corsProxy` | `string \| { url, token? }`：WebPod CORS 代理，用于 `via: "cors-proxy"` 的路由 |
| `relay` | `{ url, token?, getToken? }`：L4 中继；原始 TCP 默认经过它。每个连接都会调用 `getToken()` |
| `dns` | `{ upstream? }`（有中继时默认 `"9.9.9.9:53"`）或 `false`：通过中继查询 A 和 AAAA 以外的 DNS 记录 |
| `routes` | `NetworkRoute[]`：第一条匹配的生效，优先于默认规则 |
| `lan` | `string \| { name, allow? }`：与页面中同名的其他 pod 组成局域网 |
| `hostname` | 该 pod 在局域网中的名称（默认：持久化卷的名称，否则为 `pod-<n>`） |
| `mtu` | 链路 MTU（默认 65520，与引擎一致） |

```ts
interface NetworkRoute {
  host?: string;                       // "example.com"、"*.pypi.org"、"10.0.0.0/8" 或 "*"（默认）
  ports?: number | [number, number];   // 单个端口或闭区间
  protocol?: "http" | "tls" | "websocket" | "tcp" | "udp";
  via: "fetch" | "websocket" | "cors-proxy" | "relay" | "deny";
  stripHeaders?: "non-safelisted";     // 配合 via "fetch"：只发送 CORS 安全列表中的请求头
}
```

你的路由之后的默认规则：公共 npm 和 PyPI 仓库通过 `fetch` 并使用 `stripHeaders: "non-safelisted"`，HTTP 和 TLS 通过 `fetch`，WebSocket 通过 `websocket`，TCP 和 UDP 通过中继，没有中继时拒绝。见[网络](/zh-cn/docs/guides/networking/)。

## 快照

```ts
interface PodSnapshots {
  take(name: string, meta?: Record<string, unknown>): Promise<SnapshotInfo>;
  list(): Promise<SnapshotInfo[]>;
  delete(name: string): Promise<boolean>;
  export(name: string): Promise<File>;
  import(file: Blob, name?: string): Promise<SnapshotInfo>;
}
interface SnapshotInfo { name: string; created: number; volumes: Record<string, string>; meta: Record<string, unknown> }
```

用 `fsWorker(url, { ...init, restore: name })`（`bootPod({ fs: { restore: name } })`）启动即可恢复快照。在没有 FS Worker 的后端上，`pod.snapshots` 会抛出 `UNSUPPORTED`。

## 工具：`PodTools`

`pod.tools` 在 pod 中运行 `wpm`（`node` 和 `node-fast` 镜像）。见[工具包](/zh-cn/docs/guides/tools/)。

| 方法 | |
|---|---|
| `install(specs?, options?)` | 安装包（`"git"`、`"git@2.52.0-wp.1"`，或按完整性校验的 `ToolLock`）；不传时安装最近的 `.webpod/tools.json` 所固定的版本。`Promise<ToolPackage[]>` |
| `register(locks, options?)` | 为锁定的包创建启动器，首次使用时下载 |
| `list()` | `Promise<ToolPackage[]>` |
| `remove(names)` | 删除包（名称、命令或 `name@version`） |
| `which(command, options?)` | 某个命令在 `options.cwd` 中实际运行什么：`ToolCommand`，或 `null` |

`ToolOptions`：`cwd`（默认 `/workspace`）、`save`（固定到 `.webpod/tools.json` 中）、`force`（接管其他包拥有的命令）。`ToolLock` 为 `{ name, version, integrity, commands, low? }`；`ToolPackage` 为 `{ name, version, integrity, abi, commands, default, size, license?, source?, lazy? }`。

## 宿主进程：`HostExecOptions` 与 `pod.hostExec`

| 选项 | 默认值 | |
|---|---|---|
| `node` | `false` | 以宿主方式运行 `node`、`npm` 和 `npx` |
| `workerUrl` | 执行源的 `host-exec/worker.js` | @webpodjs/host-exec 的 `dist/worker.js`；在页面中运行时必填 |
| `tree` | `workerUrl` 旁边的 `tree.bin` | npm 的只读目录树（`webpod-npm-tree-<version>.bin`），URL 或 `ArrayBuffer`，也可以是多个，后面的覆盖在前面的之上；没有它时 node 可以运行，npm 不行 |
| `pool`、`poolBurst` | 1、3 | 预先启动好、随时可用的 Worker 数 |
| `maxProcesses` | 8（受限设备为 6） | 同时存活的宿主进程数 |
| `maxThreads` | `maxProcesses` 的两倍 | 同时存活的 `worker_threads` 线程数 |
| `memoryBudgetMB` | 2048（受限设备为 768） | 声明了内存需求的进程（工具包）可用的宿主内存 |
| `env`、`uid`、`gid`、`commands`、`execPath` | | 环境变量、身份、作为宿主 node 运行的命令（默认 `node`、`npm`、`npx`）、镜像中 node 的路径 |
| `workerOptions` | | 宿主 Worker 的启动选项（`clientSpinUs`，默认 50：阻塞等待 9P 回复时，休眠之前自旋的时长） |
| `defaultTools` | 没有客户机的 pod 中为 `true` | 纯宿主 pod 的默认工具包：启动时注册 coreutils 的命令，首次使用时下载（需要 home 共享）；`false`：不注册（0.6.0） |
| `onLog(level, text)` | | host-exec 的日志（未设置时，`bootPod` 会传入它自己的 `onLog`） |

`pod.hostExec`：

```ts
interface PodHostExec {
  readonly status: { node: "on" | "off" | "unavailable" | "starting"; reason?: string; runners: "node"[] };
  enabled: boolean; // false：此后启动的进程在客户机中运行
  addTree(tree: HostTree | HostTree[], options?: { roots?: string[] }): Promise<void>; // 在 "/" 上叠加更多只读文件
  on(event: "fallback", listener: (e: { pid: number | null; argv: string[]; reason: string; rerun: boolean }) => void): () => void;
  // 没有客户机的 pod 被要求运行只有客户机才能运行的东西（0.6.0）
  on(event: "needsguest", listener: (e: { pid: number | null; argv: string[]; reason: string }) => void): () => void;
}
```

见[宿主进程](/zh-cn/docs/guides/host-exec/)。

## 隔离与特性

| 函数 | |
|---|---|
| `detectFeatures()` | `Promise<Features>`：`secureContext`、`crossOriginIsolated`、`sharedArrayBuffer`、`atomicsWaitAsync`、`wasmThreads`、`memory64`、`jspi`、`serviceWorker`、`opfs`、`opfsSyncAccessHandle`、`webLocks`、`compressionStreams` |
| `isolationStatus()` | 页面是否跨源隔离、在哪种浏览器中、是否位于 iframe 中，以及怎样能让它隔离：`{ isolated, engine, version, embedded, frameIsolation, reason }`（0.6.0；[部署](/zh-cn/docs/guides/deployment/#没有跨源隔离时)） |
| `openIsolated(url?, target?)` | 在独立窗口中打开 `url`（默认：页面自身），这个顶层页面可以由它的 COOP 和 COEP 隔离；需在点击时调用；被拦截时返回 `false`（0.6.0） |
| `ensureCrossOriginIsolation({ serviceWorkerUrl, coep? })` | 页面未隔离时注册 `coi-serviceworker.js` 并重新加载一次：`{ isolated: true, via: "headers" \| "service-worker" }` 或 `{ isolated: false, reason }` |

## 错误：`WebPodError`

错误都是 `WebPodError`，其 `name` 为 `"WebPodError"`，带有 `code`，消息以该错误码开头。

```ts
try {
  await pod.fs.readFile("/nope");
} catch (e) {
  if (e instanceof WebPodError && e.code === "ENOENT") { /* ... */ }
}
```

| 错误码 | |
|---|---|
| `ENOENT`、`EEXIST`、`ENOTDIR`、`EISDIR`、`ENOTEMPTY`、`EACCES`、`EPERM`、`EROFS`、`EXDEV`、`EBUSY`、`EIO` | 文件系统错误，含义同 POSIX（`EBUSY` 也用于：对正在使用的 pod 调用 `Pod.deleteStorage`） |
| `EINVAL` | 无效的参数或选项 |
| `ENOSPC` | 源的存储已满 |
| `ENOBUFS` | `pod.exec` 超过 `maxBuffer` |
| `ECONNREFUSED`、`ECONNRESET` | `pod.net.connect`、`pod.fetch`：没有程序监听，或连接中断 |
| `ABORTED` | 操作被中止 |
| `SPAWN_FAILED` | 进程无法启动 |
| `PROTOCOL` | SDK 与代理程序或 Worker 之间出现意外消息 |
| `ENGINE_UNAVAILABLE` | 未配置引擎，或引擎或执行源的 frame 没有响应 |
| `UNSUPPORTED` | 此处不可用（后端不支持、无法传递到执行源的选项） |
| `NOT_ISOLATED` | pod 运行的位置（页面或其执行源的 iframe）没有跨源隔离；消息说明怎样能让它隔离（0.6.0；此前为 `UNSUPPORTED`） |
| `DISPOSED` | pod 已被释放 |
| `AGENT_RESTARTED` | 客户机代理程序开始了新会话（[进程](/zh-cn/docs/guides/processes/#代理程序重启)） |

## 工具函数

| 导出 | |
|---|---|
| `VERSION` | SDK 的版本 |
| `parseSize(value)` | 把 `"1GiB"`、`"512MiB"` 或数字转换为字节数 |
| `iterate(stream)`、`withAsyncIterator(stream)` | 对 `ReadableStream` 进行异步迭代，iOS 上同样可用 |
| `WPM` | node 镜像中 wpm 的位置 |
| `NAMESPACED_EXECUTION_ORIGIN` | webpodexec.top 按嵌入方划分的执行源，`https://{key}.webpodexec.top/webpod/v<VERSION>/sdk/exec-frame.html`（0.9.0） |
| `executionKey(origin)` | 嵌入方的键：`Promise<string>`，对其源做 SHA-256 后取前 16 字节，写成 32 位十六进制数字（0.9.0） |
| `resolveExecutionOrigin(url, origin?)` | 为 `origin`（默认 `location.origin`）填入 `{key}` 后的 URL；不含 `{key}` 的 URL 原样返回：`Promise<string>`（0.9.0） |
| `createMemoryBackend()`（`@webpodjs/sdk/testing`） | 用于测试的内存后端：`Pod.boot({ backend: createMemoryBackend() })` |

### 底层 API

`createEngineBackend`、`createAgentBackend`（基于任意字节流的客户机代理协议）、`createWorkspaceFs`、`createFsRouter`、`PodHost`、`PreparedEngine`、`DeviceWorker` 以及环形缓冲区相关类（`RingProducer`、`RingConsumer`、`createRing`、`waitReadable` 等）供自定义后端和设备 Worker 使用。它们的说明见 [`packages/sdk/README.md`](https://github.com/webpodjs/webpod/blob/main/packages/sdk/README.md) 和设计文档。
