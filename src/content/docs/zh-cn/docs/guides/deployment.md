---
title: 部署
description: 响应头、vite build 的产物、发布资产，以及引擎和镜像的托管位置。
sidebar:
  order: 11
---

webpod 应用就是静态文件：页面、引擎和各 Worker 的构建、pod 镜像。主机需要提供的只是几个响应头和 Range 请求。

## 响应头

页面必须是跨源隔离的（`SharedArrayBuffer`：引擎的内存及其环形缓冲区）：

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

请使用 `require-corp`，而不是 `credentialless`：Safari 不支持 `credentialless`。这样每个子资源都必须同源、启用 CORS，或带有 `Cross-Origin-Resource-Policy: cross-origin`；Worker 及其脚本继承该策略，因此也要用同样的两个响应头提供它们。使用 `@webpodjs/vite-plugin` 时，`vite dev` 和 `vite preview` 已经会发送这两个头。

| 主机 | 方法 |
|---|---|
| Netlify、Cloudflare Pages | 一个 `_headers` 文件：先写 `/*`，然后缩进写这两个头 |
| Vercel | `vercel.json`：`{ "headers": [{ "source": "/(.*)", "headers": [{ "key": "Cross-Origin-Opener-Policy", "value": "same-origin" }, { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }] }] }` |
| nginx | `add_header Cross-Origin-Opener-Policy same-origin always; add_header Cross-Origin-Embedder-Policy require-corp always;` |
| Caddy | `header { Cross-Origin-Opener-Policy same-origin; Cross-Origin-Embedder-Policy require-corp }` |
| GitHub Pages（不能自定义响应头） | SDK 的 `coi-serviceworker.js`：在启动前调用 `ensureCrossOriginIsolation({ serviceWorkerUrl: "/coi-serviceworker.js" })`，它会注册该 service worker 并重新加载一次；注册 `coi-serviceworker.js?preview` 来代替预览 worker（每个作用域只能有一个 worker），并在它旁边提供 `preview-serviceworker.js` |

在控制台中检查：`crossOriginIsolated === true`。

请通过 **HTTP/2 或 HTTP/3** 提供这些资源，并使用会按优先级调度响应的服务器（Cloudflare 以及大多数 CDN 都会）：pod 的客户机下载（引擎、镜像、启动快照）以低优先级进行，宿主进程的文件（node 的库、npm 的树、node Worker 的脚本）以高优先级进行。这样在慢速网络上宿主进程会先启动，而客户机就绪的时间与之前相同（Chromium，10 Mbit/s：第一个宿主进程在启动后 11 秒运行，此前为 37–41 秒）。在 HTTP/1.1 上，优先级的作用很小。自建的服务器只有在其套接字中待发送的数据很少时才能按优先级调度：请把 `TCP_NOTSENT_LOWAT` 设得较低（Linux 上 `net.ipv4.tcp_notsent_lowat = 16384`，Cloudflare 就是这样设置的）。否则已经排进套接字的低优先级数据会先发出：在 2 Mbit/s 的链路上，FS Worker 的 21 KB 镜像清单在引擎的数据之后等了 11 秒。

**两个大文件带有 gzip 副本**（自 0.5 起），首次打开时会改为获取它们：引擎的客户机包（`engine/webpod-guest.data.gz`：22.2 MB 中的 5.9 MB，位于引擎的 dist 中，并在其 `engine-manifest.json` 中列为 `dataGzip`），以及宿主进程使用的 npm 只读树（`host-exec/tree.bin.gz`：17.1 MB 中的 4.0 MB）。CDN 会压缩文本，但不压缩 `application/octet-stream`，因此在浏览器支持 `DecompressionStream` 时，引擎和 SDK 会获取这些副本并边下载边解码（只读树直接解码进它的 `SharedArrayBuffer`）。请按原样提供它们，使用 `application/octet-stream`（或 `application/gzip`），**不要带 `Content-Encoding`**：浏览器解码后交出的副本不会被采用，文件本身会被重新获取。没有副本时会直接获取文件本身（只读树在其副本返回 404 之后）。`vite build` 会随 `hostExec.tree` 写出只读树的副本；以其他方式提供 host-exec 时，可用 `gzip -9 -k tree.bin` 生成，或使用 vite 插件的 `gzipCopy`，后者还会把只读树的大小写进 gzip 头，页面因此无需多一次复制即可解码。在 10 Mbit/s 下（HTTP/1.1，Chromium），首次打开一个带宿主进程的 `node-fast` Pod 下载了 64.2 MB（原为 93.5 MB），第一个宿主进程在 49 s 时运行（原为 71 s），客户机在 53 s 时就绪（原为 76 s）。

### 没有跨源隔离时

pod 需要 `SharedArrayBuffer`（它的引擎和宿主进程），因此需要一个跨源隔离的运行位置：页面本身，或执行源的 iframe。没有这样的位置时，`Pod.boot` 会在下载任何东西之前立即 reject，错误为 `WebPodError`，代码 `NOT_ISOLATED`（0.6.0 起；此前为 `UNSUPPORTED`），其消息说明在当前浏览器中为什么不行，以及怎样能让页面隔离。`isolationStatus()` 无需启动即可给出同样的信息：`{ isolated, engine, version, embedded, frameIsolation, reason }`（`engine` 为 `"chromium"`、`"firefox"`、`"webkit"`（iOS 上的所有浏览器）或 `"unknown"`；`embedded`：页面位于 iframe 中；`frameIsolation`：在此页面下执行源的 iframe 能否被隔离）。

| 应用页面 | Chromium（Chrome、Edge） | Firefox、Safari |
|---|---|---|
| 顶层页面，带 COOP 和 COEP（或 `ensureCrossOriginIsolation()`） | 已隔离 | 已隔离 |
| 顶层页面，不带它们 | pod 在页面中：发送这两个头；在执行源中：由 iframe 自己的 `Document-Isolation-Policy` 隔离（137 及以后） | 发送这两个头 |
| 位于未隔离页面的 iframe 中（嵌入在其他站点页面中的组件） | pod 在页面中：应用页面发送 `Document-Isolation-Policy: isolate-and-require-corp`；在执行源中：同上，已隔离 | **应用发送什么都无法让它隔离**：在独立窗口中打开它 |

`openIsolated(url?, target?)` 在独立窗口中打开 `url`（默认：页面自身），需要在用户点击时调用（弹窗拦截），浏览器拦截时返回 `false`。该窗口是顶层页面，由它自己的 COOP 和 COEP 头隔离（请在那里发送它们）。它与原 iframe 断开（没有 opener），存储也不是原 iframe 的：浏览器按顶层站点对 iframe 的存储分区，因此那里的 pod 有自己的文件，看不到嵌入应用中的文件。

```js
import { Pod, isolationStatus, openIsolated } from "@webpodjs/sdk";

try {
  pod = await Pod.boot({ ... });
} catch (e) {
  if (e.code !== "NOT_ISOLATED") throw e;
  show(e.message); // 怎样能让页面隔离
  if (isolationStatus().embedded) button.onclick = () => openIsolated(); // “在新标签页中打开”：顶层的应用
}
```

没有隔离的 pod（单线程引擎、不用共享内存的宿主进程）不在 WebPod 之内：[design/noiso.md](https://github.com/webpodjs/webpod/blob/main/docs/design/noiso.md) 说明了它们需要什么，在有需求之前暂且搁置。自定义 `backend`（`@webpodjs/sdk/testing` 的 `createMemoryBackend()`）在任何地方都能启动。

## `vite build` 的产物

```
dist/index.html, dist/assets/... the app
dist/webpod-sw.js preview service worker (pod.net.expose), scope: the app
dist/webpod/v<version>/engine/        engine build (engine-manifest.json, .wasm, .data, ...)
dist/webpod/v<version>/fs-worker/, net-worker/ Workers (worker.js, pkg/*.wasm)
dist/webpod/v<version>/host-exec/     host processes' Worker and npm's tree.bin (hostExec)
dist/webpod/v<version>/images/<name>/ pod images, unless copy: { images: false }
```

service worker 必须留在应用的根路径（它的作用域必须包含页面）。`.wasm` 必须以 `application/wasm` 提供（用于流式编译）。

`<version>` 是所安装的 `@webpodjs/sdk` 的版本，与 webpodexec.top（`/webpod/v<version>/`）相同，所以每个新版本都有新的路径。
- **永久缓存**：某个发布版本的 `fs-worker/`、`net-worker/` 和 `host-exec/`，它们在该路径下永不改变（`Cache-Control: public, max-age=31536000, immutable`）。对于版本与 SDK 相同的已安装包，`vite preview` 会发送这个响应头。npm 只读树（`host-exec/tree.bin`）的 URL 带有其内容哈希（`?<hash>`），所以 `host-exec/` 的规则对它同样安全。
- **重新验证**：其余文件。`engine/` 和 `images/` 是你自己的目录，新的引擎或镜像构建会在同一路径下改变它们；HTML 同样需要重新验证。

## 发布资产

每个发布版都带有全部预构建、相互匹配的组件，分布在两个标签同为 `vX.Y.Z` 的 GitHub 发布中：webpodjs/webpod 的（`scripts/release/build-assets.sh`、`.github/workflows/release.yml`）和 [webpodjs/webpod-images](https://github.com/webpodjs/webpod-images) 的（它的 `release.sh`），后者基于前者构建，其启动快照绑定到前者的引擎。直到 0.3.2，webpodjs/webpod 的发布中也包含镜像和 npm 只读树，其 `release.json` 和 `SHA256SUMS` 也涵盖它们：这时下面的 `images` 就是 `base`。

| 资产 | 发布 | 内容 |
|---|---|---|
| `webpod-engine-qemu-wasm-X.Y.Z.tar.zst` | webpod | 引擎 dist（`engine-manifest.json` 及其列出的文件；自 0.5 起包括客户机包的 gzip 副本 `webpod-guest.data.gz`，以及恢复时改为加载的 ROM 包 `webpod-guest-roms.data` 及其 gzip 副本和加载器）。QEMU-Wasm 采用 GPL-2.0 许可，与 Apache-2.0 许可的各个包分开分发 |
| `webpodjs-<package>-X.Y.Z.tgz` | webpod | npm 包：`@webpodjs/sdk`、`react`、`vite-plugin`、`fs-worker`、`net-worker`、`abi` |
| `webpodjs-host-exec-X.Y.Z.tgz` | webpod | `@webpodjs/host-exec`（自 0.2.0 起）：宿主进程的 node Worker，只打包，不发布到 npm |
| `release.json`、`SHA256SUMS` | webpod | 索引（引擎构建 id、各个包）和校验和 |
| `webpod-image-<name>-X.Y.Z.tar.zst` | webpod-images | 内置镜像（`base`、`node`、`node-fast`、`python`）：`root.erofs`、`.wpim`、`.wpz`、`image.json`、`build.json` 和 `boot/`（针对本发布版引擎的启动快照）。`node-fast`（自 0.2.0 起）是用于宿主进程的 `node`（[宿主进程](/zh-cn/docs/guides/host-exec/)） |
| `webpod-npm-tree-X.Y.Z.bin` | webpod-images | 宿主进程使用的 npm 只读树（`hostExec.tree`，自 0.2.0 起）：node 镜像自带的 npm，自 0.3.0 起包括它的 corepack，自 0.3.2 起包括它的 yarn 1。请把它的 gzip 副本以 `tree.bin.gz` 的名字放在旁边（见上文） |
| `images.json`、`SHA256SUMS` | webpod-images | 索引（引擎构建、各镜像、每个启动快照绑定的引擎、只读树的 npm 版本）和校验和 |

```sh
v=X.Y.Z   # 某个发布版的版本号：https://github.com/webpodjs/webpod/releases
base=https://github.com/webpodjs/webpod/releases/download/v$v
images=https://github.com/webpodjs/webpod-images/releases/download/v$v   # 0.3.2 及以前：images=$base
curl -LO "$base/webpod-engine-qemu-wasm-$v.tar.zst" && curl -L "$base/SHA256SUMS" | sha256sum --ignore-missing -c
curl -LO "$images/webpod-image-node-$v.tar.zst" && curl -L "$images/SHA256SUMS" | sha256sum --ignore-missing -c
mkdir -p webpod/engine webpod/images/node
tar --zstd -xf webpod-engine-qemu-wasm-$v.tar.zst -C webpod/engine
tar --zstd -xf webpod-image-node-$v.tar.zst -C webpod/images/node
```

让 `@webpodjs/vite-plugin` 指向这些目录（`webpod({ engine: "webpod/engine", images: { node: "webpod/images/node" } })`），或按上文所述把它们上传到 CDN：引擎使用页面的响应头（同源，或 CORS 加 `Cross-Origin-Resource-Policy: cross-origin`），镜像使用 CORS 和 Range。请使用同一版本的引擎和镜像：启动快照只能在制作它的那个引擎构建上恢复（`images.json` 中写明了是哪个）；换用其他引擎时，首次启动是冷启动。发布流程见 [`docs/contributing/release.md`](https://github.com/webpodjs/webpod/blob/main/docs/contributing/release.md)。

## 部署的其余部分

- [镜像](/zh-cn/docs/guides/images/#托管镜像)：把镜像一次性托管到 CDN 上，支持 CORS 和 Range 请求。
- [网络](/zh-cn/docs/guides/networking/#cors-代理和中继)：部署 CORS 代理和中继，并由你的后端签发它们的令牌。
- [预览](/zh-cn/docs/guides/previews/)：使用 SDK 自带的预览源，或你自己的预览源。
- [执行源](/zh-cn/docs/guides/execution-origin/#托管执行源)：为宿主进程托管你自己的执行源。
- [自托管共享源](/zh-cn/docs/guides/self-hosting/)：部署你自己的 webpodexec.top 和 webpodsandbox.top 副本。
