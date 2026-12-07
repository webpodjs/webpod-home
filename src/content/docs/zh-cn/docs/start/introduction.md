---
title: 简介
description: WebPod 在浏览器标签页中运行未经修改的 x86-64 Linux 容器镜像，并提供用于进程、文件、网络和预览的 SDK。
sidebar:
  order: 1
---

**WebPod** 直接在浏览器标签页中运行未经修改的 x86-64 Linux 容器镜像。一个 pod 就是一台真正的 Linux 机器：仿真的 CPU 运行 Linux 内核和基于 Alpine 的根文件系统，有带 PTY 和信号的进程、持久化磁盘和 TCP/IP 网络，全部运行在页面中。服务器只需提供静态文件。

WebPod 是开源的，使用 Rust 和 TypeScript 构建。它把可插拔的 WebAssembly CPU 仿真引擎（QEMU-Wasm）与 Rust 编写的宿主运行时（网络、OPFS/IndexedDB 存储、延迟加载的 EROFS 镜像、快照和共享的 `/workspace`）结合在一起，并提供一条可选的快速路径：在浏览器自身的 JavaScript 和 WebAssembly 引擎上运行 Node.js 和 WebAssembly 命令行工具。

```js
import { bootPod, preview } from "virtual:webpod";

const pod = await bootPod({ image: "node" });
const { stdout } = await pod.exec("node", ["-e", "console.log(6 * 7)"]);
console.log(stdout); // "42\n"

await pod.fs.writeFile("/workspace/hello.txt", "Hello, webpod!");
const url = await pod.net.expose(3000, preview); // 用于 <iframe>
```

## 可以用它构建什么

- **浏览器内的 IDE 和演练场**：编辑器、终端和 Node.js 项目的实时预览，`npm install` 和 `vite dev` 都在标签页中运行（webpod-examples 的 `mini-ide`，以及演示站点 [webpod.top](https://webpod.top)）。
- **AI 智能体的沙箱**：在用户的机器而不是服务器上运行智能体编写的代码，支持超时、文件和网络白名单（webpod-examples 的 `agent-sandbox`）。
- **交互式文档和教程**：在正文旁边提供真实的 shell 和真实的工具（`git`、`sqlite3`、`psql`、Python）。
- **任何需要在页面中运行 Linux 进程的场景**：构建工具、命令行程序、语言运行时、数据库。

## 亮点

- **浏览器中的真实 Linux 容器。** 启动 Alpine、Node.js、Python，或用 `webpod-build` 转换的自定义 OCI 镜像，通过客户机内的 Rust 代理程序获得完整的进程、PTY、信号和文件系统语义。
- **高速的 Node.js 与命令行工具（`hostExec` 和 `wpm`）。** 直接在浏览器的 JavaScript/Wasm 引擎上运行 `node`、`npm`、`pnpm`、`yarn` 以及 WebAssembly 命令行工具（`git`、`ripgrep`、`jq`、`sqlite3`、Python/Pyodide、PostgreSQL、Valkey、PHP、DuckDB、`pandoc`），并与 pod 共享文件系统、网络和端口。一次 154 个包的 `npm install` 只需几秒，而不是几分钟。
- **持久化存储与快速启动。** EROFS 根镜像通过 HTTP Range 延迟加载，数据盘分块存放在 OPFS/IndexedDB 中，共享的 `/workspace` 实时同步并支持跨标签页协调，启动快照让 pod 在几秒内就绪。
- **完整的浏览器网络与实时预览。** Web Worker 中运行 Rust（`smoltcp`）TCP/IP 协议栈，通过 `fetch()` 透明地处理 HTTP(S)，支持 WebSocket、每个 pod 独立的 CA、可选的 CORS 代理和 L4 中继（自托管或部署在 Cloudflare 上），并以隔离的 iframe 预览 pod 中运行的服务器。
- **开箱即用的 SDK。** `@webpodjs/sdk`、`@webpodjs/vite-plugin` 和 `@webpodjs/react`（`PodProvider`、`PodTerminal`、`PodPreview`、`PodFileTree`）。

## 软件包

| 包 | 内容 |
|---|---|
| `@webpodjs/sdk` | JavaScript API：`Pod.boot()`、`pod.spawn()`、`pod.exec()`、`pod.fs`、`pod.net`、快照、工具、特性检测 |
| `@webpodjs/vite-plugin` | 跨源隔离响应头，提供引擎、Worker 和镜像，并在 `virtual:webpod` 中提供现成的 `bootPod()` |
| `@webpodjs/react` | `<PodProvider>`、`<PodTerminal>`、`<PodPreview>`、`<PodFileTree>`、`usePod()`、`useProcess()` |
| `@webpodjs/fs-worker` | FS Worker：磁盘、镜像缓存、共享工作区、快照（编译为 wasm 的 Rust） |
| `@webpodjs/net-worker` | net Worker：pod 的 TCP/IP 协议栈、DNS、通过 `fetch()` 的 HTTP(S)、CORS 代理和中继客户端（编译为 wasm 的 Rust） |
| `@webpodjs/abi` | 引擎与宿主之间的共享内存 ABI |
| `@webpodjs/tool-<name>` | 用 `wpm` 安装的 WebAssembly 命令行工具 |

仿真引擎（QEMU-Wasm，GPL-2.0）和容器镜像不是 npm 包：它们是每个 GitHub release 的发布资产（见[快速开始](/zh-cn/docs/start/quickstart/)）。

## 要求

- 支持 WebAssembly 线程的浏览器：Chromium（Chrome、Edge）、Firefox 或 Safari / WebKit，桌面端或移动端均可（[浏览器支持与存储](/zh-cn/docs/guides/browser-support/)）。
- 跨源隔离的页面：应用需带有 `Cross-Origin-Opener-Policy: same-origin` 和 `Cross-Origin-Embedder-Policy: require-corp` 响应头（Vite 插件会在开发时添加；生产环境的主机见[部署](/zh-cn/docs/guides/deployment/)）。

## 许可证

WebPod 的所有宿主运行时 crate、TypeScript 包、工具和文档均采用 **Apache-2.0** 许可证。仿真引擎 `engines/qemu-wasm` 采用 **GPL-2.0** 许可证，并在 ABI 边界之外单独分发。

## 下一步

- [快速开始](/zh-cn/docs/start/quickstart/)：在 Vite 应用中运行一个带终端和 Web 服务器的 pod。
- [核心概念](/zh-cn/docs/start/concepts/)：pod 由哪些部分组成，各部分在哪里运行。
- [webpod-examples](https://github.com/webpodjs/webpod-examples)：完整的示例应用。
