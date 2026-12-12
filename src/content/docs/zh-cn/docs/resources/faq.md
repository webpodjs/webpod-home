---
title: 常见问题与故障排查
description: WebPod pod 的常见问题解答，以及常见故障的解决方法。
sidebar:
  order: 1
---

## 一般问题

### 它是真正的 Linux 吗？

是的。pod 在仿真 CPU（编译为 WebAssembly 的 QEMU）上运行 Linux 内核和来自 OCI 镜像的未经修改的 x86-64 程序。进程、PTY、信号、文件权限、`/proc` 和网络协议栈的行为都与 Linux 机器一致。只有宿主进程（`hostExec`）和工具包在仿真器之外、在浏览器自身的引擎上运行。

### 有什么运行在服务器上吗？

没有。服务器只提供静态文件：应用、引擎、各 Worker 和镜像。pod 运行在用户的浏览器中。只有浏览器做不到的网络功能才需要额外的基础设施（为不支持 CORS 的服务器提供 CORS 代理、为原始 TCP 和 UDP 提供中继），而 SDK 默认的预览源和执行源都是静态站点。

### 它有多快？

客户机的 CPU 是仿真的：CPU 密集型代码比原生运行慢得多，Safari 明显比 Chromium 和 Firefox 慢。从启动快照启动 pod 只需几秒（冷启动约 20 秒）。宿主进程以接近浏览器自身 JavaScript 的速度运行 Node.js：一次 154 个包的 `npm install` 只需 4 到 8 秒，而在客户机中需要 2 到 10 分钟（[宿主进程](/zh-cn/docs/guides/host-exec/)）。

### 可以使用自己的镜像吗？

可以：用 `webpod-build` 转换任意 OCI 镜像（镜像仓库引用、OCI 布局或 `docker save` 的输出）（[镜像](/zh-cn/docs/guides/images/#构建自己的镜像)）。它必须是 `linux/amd64` 的。

### 哪些版本需要配套使用？

同一个版本的 npm 包、引擎和镜像（webpodjs/webpod 和 webpodjs/webpod-images 的 `vX.Y.Z`）。启动快照只能在制作它的引擎构建上恢复。

## 故障排查

### `NOT_ISOLATED`、`crossOriginIsolated` 为 false，或 `SharedArrayBuffer is not defined`

页面没有带上 `Cross-Origin-Opener-Policy: same-origin` 和 `Cross-Origin-Embedder-Policy: require-corp`，或者它的某个子资源破坏了隔离。每个子资源都必须是同源的、支持 CORS 的，或者带有 `Cross-Origin-Resource-Policy: cross-origin`，并且 Worker 的脚本也需要同样的两个响应头。见[部署](/zh-cn/docs/guides/deployment/#响应头)；对于无法设置自定义响应头的主机，请使用 `ensureCrossOriginIsolation`（[启动 pod](/zh-cn/docs/guides/booting/#跨源隔离)）。从 0.6.0 起，`Pod.boot` 会立即以 `NOT_ISOLATED` reject，其消息说明在当前浏览器中怎样能让页面隔离。在 Firefox 和 Safari 中，位于其他站点未隔离页面 iframe 中的应用，无论发送什么都无法被隔离：请提供 `openIsolated()`，在独立窗口中打开（[部署](/zh-cn/docs/guides/deployment/#没有跨源隔离时)）。

### `ENGINE_UNAVAILABLE`

- `no engine configured`：请给 `Pod.boot` 传入 `engine.manifestUrl`，或使用 Vite 插件的 `bootPod`。
- 使用宿主进程时，pod 运行在该 SDK 版本对应的默认执行源 `webpodexec.top` 中。只有在某个版本部署后，那里才会提供该版本；未发布的 SDK（`0.0.0`）没有对应的执行源。请使用 Vite 插件的 `executionOrigin`（在 `vite dev` 中设为 `true`）、你自己的执行源，或对你信任的代码使用 `executionOrigin: false`。
- 执行源的 frame 停止响应（崩溃、内存耗尽）后，其中的 pod 会在 20 秒（页面可见且应用主线程空闲的时间）后失败。
- 0.5 之前部署的执行源不支持 `waitFor: "workspace"`、`Pod.listStorage` 和 `Pod.deleteStorage`：它们会以 `UNSUPPORTED` 失败。

### 首次启动要约 20 秒

pod 进行了冷启动，而没有恢复镜像的启动快照。请检查引擎和镜像是否来自同一个版本（webpod-images 的 `images.json` 列出了每个快照所绑定的引擎）、镜像目录中是否有 `boot/`，以及 pod 的配置是否与快照一致（内存、内核命令行、设备、`/workspace`）。配置 `onLog` 后，SDK 会说明冷启动的原因。已经有数据盘的 pod 只会从其存储中的快照恢复，且数据盘大小须与快照的相同：镜像更新后的首次启动是冷启动，并会获取快照供下次使用。0.4 及更早版本镜像的快照只在 pod 的首次启动时恢复（[启动 pod](/zh-cn/docs/guides/booting/#启动快照)）。在慢速网络上，`waitFor: "workspace"` 或 `"host"` 能让应用在客户机就绪之前就使用工作区和宿主进程（[启动 pod](/zh-cn/docs/guides/booting/#客户机就绪之前)）。

### 客户机中的请求因网络或 CORS 错误而失败

默认情况下，客户机的 HTTP(S) 通过浏览器的 `fetch()` 发出，只能访问允许应用的源的服务器（CORS）。npm 和 PyPI 开箱即用。对于其他服务器，请部署 CORS 代理；对于原始 TCP 和 UDP（SSH、数据库、基于 SSH 的 `git`），请部署中继（[网络](/zh-cn/docs/guides/networking/#cors-代理和中继)）。

### `git: not found`

镜像中没有 `git`。请安装其 WebAssembly 构建：在 pod 中运行 `wpm install git`，或调用 `pod.tools.install("git")`（[工具包](/zh-cn/docs/guides/tools/)）。npm、pnpm 和 yarn 的 git 依赖以及使用 git 计算哈希的工具也需要它。

### 预览显示 404 页面或一片空白

- 预览 URL 只能在应用的 frame 中使用：浏览器按嵌入它的站点对预览源的 service worker 进行分区，因此在单独的标签页中打开该 URL 会得到一个解释这一点的 404 页面。
- 在前缀下（`__webpod/<podId>/<port>/`：运行在应用源上的预览，或共享预览源上的预览，例如 `vite dev` 中的 `previewOrigin: true`），客户端路由会看到一个它没有对应路由的路径。请把前缀设为它的 base，或者使用每个预览一个源的方式，即 SDK 的默认方式（[预览](/zh-cn/docs/guides/previews/#预览中的路径)）。
- `<PodPreview>` 会等待端口 120 秒；请检查服务器是否监听在该端口上（并且监听 `0.0.0.0` 或 `localhost`）。

### `ENOSPC` 或 `No space left on device`

源的存储配额已满。请删除文件、申请持久化存储（`navigator.storage.persist()`），并了解 WebKit 如何计算配额（[浏览器支持与存储](/zh-cn/docs/guides/browser-support/#webkit-中的配额)）。`dataSize` 是数据盘的上限，而不是它实际占用的空间。

### `AGENT_RESTARTED`

客户机代理程序被杀死或内存耗尽，并开始了新的会话；它运行的进程都已结束。请重试需要的操作；如果在高负载下发生，请给 pod 更多 `memory`（[进程](/zh-cn/docs/guides/processes/#代理程序重启)）。

### “output nothing read was dropped past outputBuffer”

某个进程向一个无人读取的流写入了超过 `outputBuffer`（1 MiB）的内容，最早的输出被丢弃了。请边运行边读取 `stdout` 和 `stderr`、使用 `pod.exec`，或增大 `outputBuffer`（[进程](/zh-cn/docs/guides/processes/#输出缓冲)）。

### pod 在后台标签页中停止

Safari 会在大约 7 秒后冻结后台标签页的 JavaScript；标签页再次可见时 pod 会继续运行。Chromium 和 Firefox 会让它持续运行。

### `pod "..." is already open in another tab or worker`

另一个页面持有该 pod 的存储：打开了同一个 pod 的标签页、被冻结的标签页，或者（在 iOS 上）0.4.4 之前的 SDK 留在往返缓存中的页面。启动会先最多等待 3 秒，以防那个页面正在释放它，之后以 `EIO` 失败，并说明是哪种情况。请关闭那个标签页或结束浏览器，然后重新加载。如果希望每个标签页各有一个 pod，请用 `ephemeral: true` 启动它（[浏览器支持与存储](/zh-cn/docs/guides/browser-support/#往返缓存中的页面)）。

### 在 Safari 中项目的文件不见了

当用户没有以第一方身份访问过跨站执行源所在的站点时，Safari 的跟踪防护会删除它的存储（默认的 `webpodexec.top` 对每个应用来说都是这样的站点），至多每小时一次。此后 pod 会以空的状态启动，`pod.backend.storage.lost` 会说明这一点：请告知用户。对于必须在 Safari 中持久保存的 pod，请使用同站的执行源，或在应用页面中运行 pod（[浏览器支持与存储](/zh-cn/docs/guides/browser-support/#浏览器清除的存储)、[执行源](/zh-cn/docs/guides/execution-origin/#执行源中的存储)）。

### 如何从一个全新的 pod 重新开始？

删除它的存储（`Pod.deleteStorage(id)` 或 `pod.dispose({ deleteStorage: true })`），然后重新启动它；`Pod.listStorage()` 会列出有存储的 pod（[文件与快照](/zh-cn/docs/guides/files/#列出与删除-pod)）。如果 pod 不需要保留任何内容，请用 `ephemeral: true` 启动它。若要回到某个已知状态，请拍摄快照并恢复它（[文件与快照](/zh-cn/docs/guides/files/#快照)）。

## 更多帮助

- [GitHub issues](https://github.com/webpodjs/webpod/issues)
- 每个版本的已知问题：[发布日志](/zh-cn/docs/release-notes/)
- [设计文档](https://github.com/webpodjs/webpod/tree/main/docs/design)介绍了 WebPod 的内部工作原理。
