---
title: Vite 插件
description: 使用 @webpodjs/vite-plugin 处理隔离响应头、提供和构建引擎、Worker 与镜像、bootPod、开发用中继，以及预览源和执行源。
sidebar:
  order: 9
---

`@webpodjs/vite-plugin` 让 Vite 应用运行 WebPod pod：跨源隔离、引擎与 Worker 的构建、pod 镜像、预览 service worker，以及现成的 `bootPod()`。

```js
// vite.config.js
import { defineConfig } from "vite";
import webpod from "@webpodjs/vite-plugin";

export default defineConfig({
  plugins: [
    webpod({
      engine: "webpod/engine",                 // 引擎构建（engine-manifest.json 等）
      images: { node: "webpod/images/node" },  // webpod-build 的输出，按名称
    }),
  ],
});
```

```js
// main.js
import { bootPod, preview } from "virtual:webpod"; // 类型：/// <reference types="@webpodjs/vite-plugin/client" />

const pod = await bootPod({ image: "node", id: "my-project" });
console.log(await pod.exec("node", ["-e", "console.log(process.version)"]));
const url = await pod.net.expose(3000, preview); // iframe.src = url
```

## 它做了什么

| | |
|---|---|
| 隔离 | 在开发服务器和预览服务器上发送 `Cross-Origin-Opener-Policy: same-origin` 和 `Cross-Origin-Embedder-Policy: require-corp`（`isolation: false` 可关闭）。使用 `require-corp` 是因为 Safari 不支持 `credentialless`。 |
| 资源 | 在 `<base>webpod/v<version>/`（所安装 SDK 的版本，与 webpodexec.top 的布局相同）下提供 `engine/`、`fs-worker/`、`net-worker/`、`images/<name>/`，支持 Range 请求（镜像按分块延迟加载）、正确的 MIME 类型（`application/wasm`）以及 `Cross-Origin-Resource-Policy`。SDK 的预览 service worker 位于 `<base>webpod-sw.js`。 |
| 构建 | `vite build` 把它们复制到 `<outDir>/webpod/v<version>/`（`copy: { images: false }` 表示镜像另行托管，`copy: false` 表示都不复制）。 |
| 缓存 | 新版本会改变发布文件的路径。当已安装的包是与 SDK 同版本的发布版本时，`vite preview`（以及构建产物 `dist-exec/_headers`）对 `fs-worker/`、`net-worker/` 和 `host-exec/` 发送 `Cache-Control: public, max-age=31536000, immutable`；npm 只读树的 URL 带有其内容哈希，同样永久缓存。`engine/` 和 `images/` 是你自己的目录，需要重新验证，`vite dev` 下的所有文件也是如此。 |
| `virtual:webpod` | `urls`、`images`、`preview`（`pod.net.expose` 的选项）、`devRelay`、`executionOrigin` 和 `bootPod(options)`：基于镜像的 FS Worker、net Worker、带引擎的 `Pod.boot`，全部通过 SDK 的公开 API 实现。 |
| 预览源 | 配置 `previewOrigin` 后，预览运行在独立的源上：在 `vite dev` 和 `vite preview` 中位于下一个端口，构建时输出到 `dist-preview/`。 |
| 执行源 | 配置 `executionOrigin` 后，`bootPod` 在独立的源中启动 pod：在 `vite dev` 和 `vite preview` 中位于另一个回环地址名的端口 + 2，构建时输出到 `dist-exec/`。 |
| 宿主进程 | 配置 `hostExec`（实验性）后，还会提供 @webpodjs/host-exec 的 node Worker 和 npm 的目录树，`bootPod({ hostExec: { node: true } })` 会在执行源中以宿主方式运行 node、npm 和 npx。 |

`bootPod` 的选项见[启动 pod](/zh-cn/docs/guides/booting/#使用-vite-插件)，插件的选项见 [Vite 插件参考](/zh-cn/docs/reference/vite-plugin/)。

## 启动快照

带有 `boot/boot.json` 的镜像目录（由 `webpod-build snapshot` 按 `bootPod` 的默认值制作：1 GiB 内存、2 GiB 数据盘、`/workspace`、客户机网络）会与镜像一起提供。该镜像的新 pod（其数据盘从未被写入）会恢复这个快照，而不是启动 Linux：几秒内即可就绪，而不是约 20 秒。如果它与引擎或 pod 的配置（内存、内核命令行、设备、镜像）不匹配，pod 会冷启动。构建时复制 `boot/`，但不包括原始的 `ram.img` 和 `data.img`（稀疏文件，只是其 `.wpz` 的后备）。旁边其他客户机内存的变体（`boot-<ram>/`，如 webpod-images 的 `boot-384m/`）也会以同样的方式提供和复制，`bootPod` 会把它们全部传入（`images[name].bootVariants`）：SDK 选择与 `memory` 对应的那个，否则在手机或平板上选择内存最小的那个。

## 开发时的客户机网络

`bootPod({ network })` 接受 SDK 的 `NetworkOptions`（[网络](/zh-cn/docs/guides/networking/)）。开发时如需原始 TCP 和 UDP，`devRelay` 会为本地中继签发令牌，因此应用暂时不需要后端：

```js
webpod({ engine, images, devRelay: { allow: ["github.com:22"] } }) // 还可设置 url、secretEnv、sub、ttl
```

```sh
export WEBPOD_RELAY_SECRET=$(openssl rand -hex 32)
cargo run -p webpod-relay -- serve --listen 127.0.0.1:8790 --secret-env WEBPOD_RELAY_SECRET &
npx vite
```

```js
import { bootPod, devRelay } from "virtual:webpod";
const pod = await bootPod({ network: { relay: devRelay } }); // devRelay：{ url, getToken }
```

`devRelay` 只在 `vite dev` 中存在（`<base>webpod/relay-token`，HS256，10 分钟）；在构建产物和 `vite preview` 中它为 `null`，由你的后端签发令牌。

## 预览

不配置 `previewOrigin` 时，预览使用 SDK 的默认位置（`Pod.defaultPreviewRelay`）：SDK 自己的预览源，在 `webpodsandbox.top` 上每个预览一个。配置 `previewOrigin: false`（以及未发布版本的 SDK，这是它的默认值）时，`preview` 让 `pod.net.expose` 使用应用源上的预览 service worker（`<base>webpod-sw.js`，作用域为 `<base>`）：预览位于 `<base>__webpod/<pod>/<port>/`，并拥有应用的权限，因此只应预览你信任的代码。

`previewOrigin` 把预览放在你自己的源上，客户机的页面无法访问应用的 DOM、存储或令牌；此时 `preview` 包含中继的 URL，`<PodPreview>` 和 `pod.net.expose(port, preview)` 都无需修改：

```js
webpod({ engine, images, previewOrigin: true })                  // vite dev / vite preview
webpod({ engine, images, previewOrigin: {                        // vite build
  url: "https://preview.example-usercontent.com/",               // dist-preview/ 的托管位置
  hosts: ["https://app.example.com"],                            // 应用的源
} })
```

- `vite dev` 和 `vite preview` 在同一主机的下一个端口上提供它（可用 `port` 指定），只供该主机和端口上的应用使用：不同的源，相同的站点。
- `vite build` 输出到 `outDir`（默认 `dist-preview/`）：SDK 的中继页面和预览 worker、列出 `hosts` 的 `webpod-preview.json`，以及带有 `Cross-Origin-Embedder-Policy`、`Cross-Origin-Resource-Policy: cross-origin` 和 `frame-ancestors` 的 `_headers`（Netlify、Cloudflare Pages）；其他主机也需要这些响应头。请把它托管在与应用不同的站点上，位于 `url`。`url` 中带有 `{id}` 时（`https://{id}.preview.example-usercontent.com/`，泛域名 DNS），每个预览都有独立的源。

## 执行源

`executionOrigin` 让 `bootPod` 在独立站点的跨源 iframe 中启动 pod（[执行源](/zh-cn/docs/guides/execution-origin/)）：引擎、各 Worker 和客户机因此无法访问应用的存储、cookie 或 DOM。`virtual:webpod` 以 `executionOrigin` 导出其页面的 URL。

```js
webpod({ engine, images, executionOrigin: true })                // vite dev / vite preview
webpod({ engine, images, executionOrigin: {                      // vite build
  url: "https://exec.example-sandbox.net/",                      // dist-exec/ 的托管位置
  hosts: ["https://app.example.com"],                            // 应用的源
} })
```

- `vite dev` 和 `vite preview` 在另一个回环地址名的端口 + 2 上提供它（可用 `port` 指定）：应用在 `localhost` 上时使用 `127.0.0.1`，反之亦然，这样才是另一个站点。只能在本机使用（它监听 127.0.0.1）。
- `vite build` 输出到 `outDir`（默认 `dist-exec/`）：在 `webpod/v<version>/` 下放入 SDK 的 `dist`（作为 `sdk/`，含 `exec-frame.html` 和列出 `hosts` 的 `webpod-exec.json`）和它自己的一份引擎、Worker 和镜像，另有 `_headers`（Netlify、Cloudflare Pages）；其他主机需要相同的响应头。请把它托管在与应用不同的站点上，位于 `url`：其页面即为 `<url>webpod/v<version>/sdk/exec-frame.html`。这与 webpodexec.top 的布局相同，因此 `bootPod({ executionOrigin: "https://<host>/webpod/v<version>/sdk/exec-frame.html" })` 在 `dist-exec/` 的副本和 webpodexec.top 上都能启动；`url: "https://webpodexec.top/"` 则让构建产物直接在 webpodexec.top 上启动。

## 宿主进程

`hostExec`（实验性）在 `<base>webpod/v<version>/host-exec/` 下提供 @webpodjs/host-exec 的 node Worker，并在执行源中以其 CSP 在 `webpod/v<version>/host-exec/` 下提供（`connect-src 'none'`：没有任何请求能从这里发出）。`tree` 是 npm 的只读目录树，即一个文件（发布中的 `webpod-npm-tree-<version>.bin`），以 `host-exec/tree.bin` 提供（URL 带有其内容哈希）；构建时还会在旁边写入它的 gzip 副本 `host-exec/tree.bin.gz`，SDK 会优先获取它。配置 `hostExec` 后，除非 `executionOrigin` 为 `false`，插件会开启 `executionOrigin`：npm 安装的代码因此与应用隔离运行。

```js
webpod({ engine, images, hostExec: { tree: "./webpod/npm-tree.bin" } }) // 构建时再加上 executionOrigin: { url, hosts }
// 在应用中
const pod = await bootPod({ image: "node-fast", hostExec: { node: true } });
await pod.exec("npm", ["install"], { cwd: "/workspace/app" }); // pod.hostExec.status，runner 为 "host"
```

`executionOrigin: false`（在插件选项或 `bootPod` 选项中）会让宿主进程在应用页面中运行：只适用于你信任的代码。

## 生产环境托管

构建出的应用的页面需要同样的两个响应头，资源需要支持 Range 请求（任何静态主机或 CDN 都支持）。见[部署](/zh-cn/docs/guides/deployment/)。
