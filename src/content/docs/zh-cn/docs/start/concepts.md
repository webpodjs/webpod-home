---
title: 核心概念
description: WebPod pod 的组成部分（引擎、镜像、FS 与 net Worker、客户机代理程序、宿主进程、预览源和执行源）以及它们如何协同工作。
sidebar:
  order: 3
---

pod 是一台在浏览器中仿真的 x86-64 Linux 机器。本页介绍它的各个组成部分，文档的其余部分沿用这些名称。

```
 应用页面（你的源，跨源隔离）
 ├── Pod（@webpodjs/sdk）  ── pod.exec / spawn / fs / net / snapshot
 │    │
 │    ├── 引擎 Worker（QEMU-Wasm）          仿真 CPU、Linux 内核、virtio 设备
 │    │     └── 客户机：Linux + webpod-agent（进程、PTY、文件、信号）
 │    ├── FS Worker（@webpodjs/fs-worker）   根镜像缓存、数据盘、/workspace、快照 → OPFS
 │    ├── net Worker（@webpodjs/net-worker） TCP/IP 协议栈、DNS、fetch()/WebSocket 出站、预览
 │    └── 宿主 Worker（@webpodjs/host-exec，可选）  在浏览器引擎上运行 node、npm、Wasm 工具
 ├── 预览 iframe  ── 位于预览源上（默认：*.webpodsandbox.top）
 └── 执行源 iframe（可选；使用宿主进程时默认为 webpodexec.top）
```

## Pod

`Pod` 是 SDK 中代表一台机器的句柄：`Pod.boot()`（或 Vite 插件的 `bootPod()`）启动它，它的 API 用于运行进程（`pod.exec`、`pod.spawn`）、读写文件（`pod.fs`）、访问其中的服务器（`pod.net.expose`、`pod.fetch`、`pod.net.connect`）、拍摄快照和安装工具。`pod.dispose()` 停止它并把存储写回。

每个 pod 都有一个 **id**（`bootPod({ id })`、`Pod.boot({ persist })`），用于命名它的持久化存储：页面重新加载后以相同的 id 启动，会打开同一组磁盘，文件和已安装的包都还在。`Pod.listStorage()` 和 `Pod.deleteStorage(id)` 用于列出和删除有存储的 pod；**临时** pod（`ephemeral: true`）不保留任何内容。

`Pod.boot` 在客户机就绪后 resolve。设置 `waitFor: "host"` 时，pod 自身这一侧（工作区、net Worker、宿主进程）就绪即 resolve；设置 `waitFor: "workspace"` 时，工作区就绪即 resolve，Linux 在后台继续启动：`pod.ready` 和 `pod.guestState` 说明启动进行到了哪一步（[启动 pod](/zh-cn/docs/guides/booting/#客户机就绪之前)）。

## 引擎

引擎是 CPU 仿真器：**QEMU-Wasm**，即编译为 WebAssembly 的 QEMU。它运行 Linux 内核和客户机的 x86-64 代码，并用 JIT 把这些代码翻译为 WebAssembly。引擎运行在 Worker 中，通过共享内存环形缓冲区（ABI）与 WebPod 的其余部分通信。它是一个包含 `engine-manifest.json` 及其所列文件的目录，采用 GPL-2.0 许可证，与 Apache-2.0 的软件包分开分发。

引擎需要 `SharedArrayBuffer`，因此页面必须是**跨源隔离**的（`Cross-Origin-Opener-Policy: same-origin`、`Cross-Origin-Embedder-Policy: require-corp`）。在这样的页面中 `pod.mode` 为 `"iso"`，否则为 `"noiso"`。

## 镜像

镜像是 pod 的根文件系统：由 `webpod-build` 把一个 OCI 镜像（`alpine`、`node:22-alpine` 或你自己的镜像）转换为只读的 EROFS 磁盘（`root.erofs`）、它的分块清单（`root.erofs.wpim`）以及用于传输的压缩副本（`root.erofs.wpz`）。FS Worker 通过 HTTP Range 请求延迟读取镜像，按清单校验每个分块并缓存到 OPFS 中：pod 只会下载它读取的部分。

内置镜像有 `base`（Alpine）、`node`（Node.js 22、npm、yarn、通过 corepack 提供的 pnpm）、`node-fast`（带宿主进程的 `node`）和 `python`（Python 3.12）。见[镜像](/zh-cn/docs/guides/images/)。

### 启动快照

发布的镜像带有一个**启动快照**（`boot/`）：一个已经启动、并由其 initramfs 停在挂载 pod 数据盘之前的客户机的内存和设备状态。pod 会恢复这个快照，而不是启动 Linux：首次启动如此，之后的启动也如此（使用自己的数据盘），因此几秒内即可就绪，而不是大约 20 秒。启动快照与制作它的引擎构建绑定：请使用同一版本的引擎和镜像，否则首次启动将是冷启动。

## 存储

| 挂载点 | 存储后端 | 行为 |
|---|---|---|
| `/` | 只读镜像，以数据盘作为其 overlay 的上层 | 写入 `/` 中任何位置的内容都会进入数据盘 |
| `/data` | 数据盘：存放在 OPFS 分块中的 ext4 | 持久化，每个 pod id 一个；占用的配额取决于客户机实际写入的数据 |
| `/workspace` | OPFS 中的共享 9P 卷 | 页面（`pod.fs`）、客户机进程和宿主进程都可以读写，带实时变更通知，并可跨标签页共享 |
| `/root`、`/tmp` | 宿主共享，在 `node-fast` 上使用宿主进程时：`$HOME` 在 OPFS 中，`/tmp` 在内存中 | 由客户机进程和宿主进程共享 |

**FS Worker**（`@webpodjs/fs-worker`）负责这三者：镜像缓存、数据盘和工作区，以及它们的快照。见[文件与快照](/zh-cn/docs/guides/files/)。

## 网络

**net Worker**（`@webpodjs/net-worker`）就是 pod 的网络：一个带 DHCP 和 DNS 的 TCP/IP 协议栈（`smoltcp`）。客户机的 HTTP 和 HTTPS 通过浏览器的 `fetch()` 发出（HTTPS 由每个 pod 独立的 CA 拦截，代理程序会把该 CA 安装到客户机的信任库中），WebSocket 通过浏览器的 `WebSocket` 发出。对于不支持 CORS 的服务器以及原始 TCP 和 UDP，可以加上 **CORS 代理** 和 **L4 中继**。见[网络](/zh-cn/docs/guides/networking/)。

同一个 Worker 也处理入站连接：预览、`pod.fetch` 和 `pod.net.connect` 可以访问在 pod 中监听的服务器。

## 客户机代理程序

`webpod-agent` 是客户机中的一个小型 Rust 程序（来自 initramfs，位于 `/.webpod/`），SDK 通过 virtio 通道与它通信：它负责启动进程及其 PTY、传递信号、提供文件访问并安装 pod CA。如果它被杀死或内存耗尽，它会以新的会话重新启动（`pod.on("agent-restart")`，见[进程](/zh-cn/docs/guides/processes/)）。

## 宿主进程与工具

客户机的仿真 CPU 兼容性好，但运行 JavaScript 工具链很慢。**宿主进程**（实验性，`hostExec`）在 Web Worker 中用浏览器自身的 JavaScript 引擎运行 `node`、`npm` 和 `npx`，它们与客户机使用相同的文件（`/workspace`、`$HOME`、`/tmp`）、网络和端口；它们无法运行的内容会回退到客户机。`node-fast` 镜像让 pod 中启动的每个 `node`（无论来自终端还是 npm 脚本）都成为宿主进程；宿主进程与客户机共享 unix 套接字和只读树（自 0.5 起）。**纯宿主 pod**（`guest: false`）只有宿主进程，完全没有客户机。见[宿主进程](/zh-cn/docs/guides/host-exec/)。

**工具包**（`@webpodjs/tool-<name>`）是为 WebAssembly 构建的命令行工具：`git`、`ripgrep`、`jq`、`sqlite3`、Python、PostgreSQL 等。`node` 和 `node-fast` 镜像中的 `wpm` 负责安装它们；配合宿主进程时，它们在浏览器的 WebAssembly 引擎上运行。见[工具包](/zh-cn/docs/guides/tools/)。

## 预览源

预览在 iframe 中显示 pod 内服务器提供的页面。由于该页面运行的是客户机提供的任意内容，它不应运行在应用的源上，否则它可以访问应用的 DOM、存储和 pod。默认情况下，SDK 把每个预览放在一个独立的源上（`https://<id>.webpodsandbox.top/`）。见[预览](/zh-cn/docs/guides/previews/)。

## 执行源

执行源把整个 pod（引擎、各 Worker、宿主进程）放在另一个站点的隐藏跨源 iframe 中运行，使它运行的代码（例如 `npm install` 带来的代码）无法访问应用的存储或 cookie。使用宿主进程的 pod 默认在执行源中运行（`https://webpodexec.top/`）。见[执行源](/zh-cn/docs/guides/execution-origin/)。

## 版本

一个 WebPod 版本包括 npm 包、引擎、镜像（来自 webpodjs/webpod-images，版本号相同），以及 SDK 在该版本下默认使用的预览源和执行源。请配套使用它们：启动快照只能在制作它的引擎构建上恢复。
