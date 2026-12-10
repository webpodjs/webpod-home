---
title: 自托管共享源
description: 部署你自己的 SDK 默认执行源（webpodexec.top）和预览源（webpodsandbox.top）副本，以及中继和 CORS 代理。
sidebar:
  order: 13
---

开箱即用时，SDK 使用两个共享站点，都由 WebPod 项目部署在 Cloudflare 上：

| 站点 | 内容 | SDK 中的默认值 | 仓库 |
|---|---|---|---|
| `webpodexec.top` | 共享执行源，带宿主进程的 pod 在这里运行 | `Pod.defaultExecutionOrigin`：`https://webpodexec.top/webpod/v<version>/sdk/exec-frame.html` | [webpodjs/webpod-exec](https://github.com/webpodjs/webpod-exec) |
| `*.webpodsandbox.top` | 预览源，每个预览一个 | `Pod.defaultPreviewRelay`：`https://{id}.webpodsandbox.top/v<version>/preview-relay.html` | [webpodjs/webpod-sandbox](https://github.com/webpodjs/webpod-sandbox) |

两者都在各自的路径下提供每个 SDK 版本，并允许任何应用使用（`{ "hosts": ["*"] }`）。这是安全的，因为浏览器会按顶层站点对嵌入 frame 的存储和 service worker 进行分区：每个嵌入它们的应用都会得到一个独立的、空的源。两者都是独立的可注册域名，因此对每个应用来说都是另一个站点。

你也许希望部署自己的副本：为了掌控可用性、把一切都放在自己的基础设施上，或者限制谁可以嵌入它们。然后让 SDK 指向它们：

```js
import { Pod } from "@webpodjs/sdk";

Pod.defaultExecutionOrigin = "https://exec.example-sandbox.net/webpod/v0.5.0/sdk/exec-frame.html";
Pod.defaultPreviewRelay = "https://{id}.preview.example-usercontent.com/v0.5.0/preview-relay.html";
```

或者把 `executionOrigin` 传给 `Pod.boot`、把 `relay` 传给 `pod.net.expose`（Vite 插件的 `executionOrigin` 和 `previewOrigin` 选项会为 `bootPod` 和 `preview` 完成这一步）。两者都应位于与应用**不同的站点**上：另一个可注册域名，而不是应用域名的子域名。

## 类似 webpodexec.top 的执行源

webpodjs/webpod-exec 是一个带静态资源和 R2 存储桶的 Cloudflare Worker。它在 `/webpod/v<version>/` 下为每个 SDK 版本提供：

| 路径 | 内容 | 存放位置 |
|---|---|---|
| `sdk/` | `@webpodjs/sdk` 的 `dist`（`exec-frame.html`）和 `webpod-exec.json` | 静态资源 |
| `engine/` | 引擎的运行时文件（自 0.5 起带有客户机包的 gzip 副本） | 静态资源 |
| `fs-worker/`、`net-worker/`、`host-exec/` | 各 Worker 的 `dist`（Worker 与其页面同源），npm 的目录树作为 `host-exec/tree.bin`，以及它的 gzip 副本 `tree.bin.gz` | 静态资源 |
| `images/<name>/` | 带启动快照的内置镜像 | R2，经由 Worker 提供（Range 请求） |

每个响应都带有 `Cross-Origin-Embedder-Policy: require-corp` 和 `Cross-Origin-Resource-Policy: cross-origin`，每个静态文件还带有 `Document-Isolation-Policy: isolate-and-require-corp`（所有版本都是如此：Chromium 因此能在任何页面下隔离该 frame）；每个版本的 frame 页面和 Worker 脚本使用该版本的 Vite 插件为执行源设置的内容安全策略。一个版本的文件在其目录下永不改变：它们以 `Cache-Control: public, max-age=31536000, immutable` 提供。

部署你自己的副本：使用仓库的 **Deploy to Cloudflare** 按钮（它也会创建 R2 存储桶），或在 Cloudflare Workers Builds 中连接该仓库，构建命令为 `npm run build`，部署命令为 `npm run deploy`。构建会从 GitHub release 下载 `versions` 中列出的每个版本（每个文件都按其发布的 `SHA256SUMS` 校验）；部署会把新版本的镜像上传到 R2 并运行 `wrangler deploy`。详细信息（包括用 `wrangler dev` 在本地测试）见其 README。

如果想为你的应用托管一个专用的执行源（可以放在任意静态主机上），请用 Vite 插件构建它（`executionOrigin: { url, hosts }` 会输出 `dist-exec/`，其文件位于 `webpod/v<version>/` 下，与 webpodexec.top 相同），并按[执行源](/zh-cn/docs/guides/execution-origin/#托管执行源)中列出的响应头提供它。两种布局相同，因此 `bootPod({ executionOrigin: "https://<host>/webpod/v<version>/sdk/exec-frame.html" })` 在两者上都能启动。

## 类似 webpodsandbox.top 的预览源

webpodjs/webpod-sandbox 是一个带静态资源的 Cloudflare Worker：在域名的每个子域名上，为每个 SDK 版本提供 `/v<version>/preview-relay.html`、`preview-relay.js`、`preview-serviceworker.js`（来自该版本的 `@webpodjs/sdk`）和 `webpod-preview.json`。预览内容从不到达该域名：预览 service worker 在浏览器中，通过中继从应用的 pod 获取响应。

部署你自己的副本需要一个自己的域名：

- **DNS**：一条开启代理的泛域名记录 `*`（例如 `AAAA 100::`；由 Worker 响应）。
- **证书**：覆盖 `*.<domain>` 的证书（Cloudflare 的 Universal SSL 即可）。
- 可选：把该域名加入公共后缀列表（Public Suffix List），使预览无法通过 `Domain=<domain>` 共享 cookie。

用它的 **Deploy to Cloudflare** 按钮或 Workers Builds（`npm run build`、`npm run deploy`）部署，设置 `DOMAIN`，并为 Worker 添加路由 `*.<domain>/*`。之后应用使用 `relay: "https://{id}.<domain>/v<version>/preview-relay.html"`。

放在任意静态主机上、供你的应用专用的预览源，可以用 Vite 插件的 `previewOrigin: { url, hosts }` 构建（`dist-preview/`）；它需要的响应头见[预览](/zh-cn/docs/guides/previews/)。

## 中继和 CORS 代理

L4 中继和 CORS 代理没有共享部署：请自己运行，部署在 Cloudflare 上（[webpodjs/webpod-edge](https://github.com/webpodjs/webpod-edge)，可使用其 Deploy to Cloudflare 按钮：两者都有，但不支持 UDP），或自托管（`webpod-relay`，支持 TCP 和 UDP；以及 `webpod-cors-proxy`）。两者都接受由你的后端为已认证用户签发的令牌。见[网络](/zh-cn/docs/guides/networking/#cors-代理和中继)。

## 部署新版本

在应用使用某个 SDK 版本之前，该版本的共享源必须已经上线：在此之前，在默认执行源中启动的 pod 会以 `ENGINE_UNAVAILABLE` 失败，默认预览源上的预览也无法加载。由于每次部署都会替换整套静态资源，每个仓库都会保留所有已发布版本的列表。
