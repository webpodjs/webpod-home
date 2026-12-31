---
title: 执行源
description: 把整个 pod（包括宿主进程）放到另一个站点的跨源 iframe 中运行，与应用的存储和 cookie 隔离。
sidebar:
  order: 12
---

`Pod.boot({ executionOrigin })` 让 pod 运行在应用页面以外的地方：一个隐藏的、跨源且跨源隔离的 iframe，位于一个独立的站点上（执行源，即 SDK 的 `exec-frame.html`）。引擎、FS 和 net Worker 以及与客户机代理程序的连接都在那里运行：引擎与 FS Worker 共享内存，而内存无法跨源共享。应用页面保留一个 API 相同的 `Pod`，它通过一个 `MessagePort`（控制通道）转发每个调用；热路径（9P、磁盘的环形缓冲区、控制台和代理程序通道）留在 iframe 内部。预览和 `pod.fetch` 不受影响：应用把它们的端口交给 iframe 中的 net Worker。

它带来的好处：在 pod 所在位置运行的一切（SDK 的 Worker、宿主进程以及 npm 安装的代码）拥有的是执行源的权限，而不是应用的权限。它无法读取应用的 OPFS、IndexedDB、Cache Storage、cookie 或 DOM，也无法访问应用的 BroadcastChannel；它的请求不会带上应用的 cookie；应用除了控制通道上的应答之外不接受它的任何东西。客户机也不能访问应用的源：iframe 会在应用自己的 `network.routes` 之后为它添加一条 `deny` 路由（要允许访问，请显式为它添加路由）。而且应用自己的 CSP 不再需要 `'wasm-unsafe-eval'`：它的页面中不编译任何 wasm。

```js
const pod = await Pod.boot({
  executionOrigin: "https://exec.example-sandbox.net/sdk/exec-frame.html",
  engine: {
    // Paths on the execution origin: its own copies.
    manifestUrl: "/engine/engine-manifest.json",
    // The Workers as data (the arguments of fsWorker() and netWorker()): created there.
    fs: { url: "/fs-worker/worker.js", init: { podId: "app", imageUrl: "/images/node/root.erofs", manifestUrl: "/images/node/root.erofs.wpim", dataSize: 2 ** 31 } },
    net: { url: "/net-worker/worker.js", options: { onLog } },
    onLog,
  },
  network: { relay: { url: "wss://relay.example/v1/connect", getToken } },
});
```

- **函数无法跨源传递。** `engine.fs` 和 `engine.net` 以数据形式给出（`{ url, init, options }`、`{ url, options }`；顶层启动也接受这种形式）。回调 `engine.onLog`、`engine.onConsole`、各 Worker 的 `options.onLog` 和 `network.relay.getToken` 留在应用中，通过控制通道调用。其他任何函数（`createWorker`、`loadManifest`、`fsWorker()` 附件、`prepared`、`blocks`、`mounts`、自定义 `backend`）都会以 `UNSUPPORTED` 被拒绝，并说明应该改传什么。
- **URL** 在执行源中解析（由其页面解析；镜像 URL 由 FS Worker 相对其脚本的 URL 解析）：Worker 脚本必须属于执行源（Worker 与其页面同源）。镜像和启动快照可以放在带 CORS 和 `Cross-Origin-Resource-Policy: cross-origin` 的 CDN 上；此时 iframe 的 CSP 必须在 `connect-src` 中列出它们（boot.json 由页面获取，镜像块由 FS Worker 获取）。
- `pod.backend` 是一个 `RemoteBackend`：包含 `config`、`agent`、`bootedFrom`、`storage`、`timeline`（`refreshTimeline()`）、`snapshots`、`snapshotMemory()`、`caCertificate()`、`exited`，以及 `host`，它是引擎启动时所用内容（`boot`、`devices`、`manifest`）的副本：`PodHost` 本身位于 iframe 中。
- **每个 `executionOrigin` URL 一个 iframe**，由用它启动的 pod 共享，随最后一个 pod 一起移除。同一 LAN（`network.lan`）上的 pod 必须共享它：与该 LAN 其他 pod 不在同一位置的 pod 会被拒绝（`EINVAL`）。
- **iframe 停止响应**（崩溃、内存耗尽、被导航走）会使其 pod 失败：20 秒无应答后，它们的调用和流以 `ENGINE_UNAVAILABLE` 拒绝（按页面可见且应用主线程空闲的时间计算：页面隐藏和应用的长任务都不计入）。
- **页面离开**（重新加载、关闭）：iframe 同样会收到 `pagehide`，FS Worker 在那时刷新数据，与顶层页面中相同。
- **主线程繁忙。** 引擎和各个 Worker 不在主线程上运行，但 SDK 与客户机 agent 和引擎（QMP）通信的一侧，运行在启动 pod 的页面的主线程上：使用 `executionOrigin: false` 时（对于没有 `hostExec` 的 pod，未设置 `executionOrigin` 时也是如此）就是应用自己的页面。那里的长任务（大型应用的启动，例如 IDE 的 workbench 解析和执行数 MB 的脚本）会把每个应答都推迟到它结束之后。客户机在此期间继续运行，但启动或启动快照的恢复要依次等待许多应答，会被拖慢同样长的时间。它们的期限（QMP 命令和恢复的各个步骤为 30 秒，agent 的 hello，hello 之后 60 秒）既不计页面隐藏的时间，也不计主线程繁忙的时间：长任务会让期限顺延，长任务期间到达的应答会先于落在其中的期限处理（真正超时的错误信息会说明页面隐藏或繁忙了多久）。因此繁忙的页面只会拖慢 pod 的启动，不会使它失败。在会把跨站 iframe 放进独立进程的浏览器中（站点隔离：桌面版 Chromium 和 Firefox），执行源会让 pod 拥有自己的主线程：页面负载重的应用应在执行源中启动 pod（使用 `hostExec` 时默认如此）。在其他浏览器中（Safari；Android 上的 Chrome 只隔离部分站点），iframe 与页面共用主线程：请在应用的繁重工作开始之前或结束之后启动 pod。

## 宿主进程

宿主 node 进程（`hostExec`，实验性）在浏览器 Worker 中运行 npm 安装的代码，包括安装脚本：如果在应用页面中运行，它们会拥有应用的权限（应用的 OPFS 和 IndexedDB，以及带应用 cookie 的同源请求）。因此，**带有 `hostExec.node` 的 pod 默认运行在执行源中，除非 `executionOrigin` 另有指定**：默认是 SDK 自己的 `Pod.defaultExecutionOrigin`（`https://webpodexec.top/webpod/v<SDK version>/sdk/exec-frame.html`，webpodjs/webpod-exec：按 SDK 版本提供其 `sdk/`、`engine/`、`fs-worker/`、`net-worker/`、`host-exec/` 以及 `images/<name>/` 下的内置镜像，任何应用都可以使用），也可以是你自己的执行源。`executionOrigin: false` 让它们在应用页面中运行：**仅用于你信任的代码**。没有 `hostExec.node` 的 pod 不受影响。

```js
const pod = await Pod.boot({
  // No executionOrigin: Pod.defaultExecutionOrigin. URLs are relative to its page.
  engine: {
    manifestUrl: "../engine/engine-manifest.json",
    fs: { url: "../fs-worker/worker.js", init: { podId: "app", imageUrl: "../images/node/root.erofs", manifestUrl: "../images/node/root.erofs.wpim", dataSize: 2 ** 31, workspace: { localPaths: [] } } },
    net: { url: "../net-worker/worker.js" },
  },
  hostExec: { node: true, onLog },
});
```

**按名称给出的内置镜像**（`Pod.boot({ image: "node-fast", hostExec: { node: true } })`，0.8.2 起）不需要上面的 `engine`：应用没有给出 `engine.fs`（或以数据形式给出但没有 `init.imageUrl`）时，frame 使用执行源上该镜像的副本，即其 `sdk/` 旁的 `images/<name>/`，并像 Vite 插件的 `bootPod` 一样启动它：执行源的 `engine/`、带镜像 `root.erofs` 与 `root.erofs.wpim` 的 `fs-worker/`、2 GiB 数据盘、共享工作区（有 `hostExec.node` 时整个共享）与镜像 build.json 中的宿主共享、`net-worker/`、镜像的启动快照及其变体（`boot/`、`boot-384m/`，以执行源实际提供的为准），以及 build.json 的 `guestPath`（`hostExec`）和 `tools`。应用给出的每个字段都优先；FS Worker 的 `podId` 是 `persist`，否则为 `"webpod"`（`bootPod` 的 id）。名称：`base`、`node`、`node-fast`、`python`，或 `webpod/<name>`。这样的 pod 即使没有 `hostExec` 也运行在 `Pod.defaultExecutionOrigin` 中（或用 `executionOrigin` 指定按 webpodexec.top 布局的自建执行源），因为它的文件在那里；执行源不提供的镜像以 `ENOENT` 失败（build.json 加载失败时为 `EIO`），0.8.2 之前 SDK 的执行源以 `UNSUPPORTED` 失败。在应用页面中（`executionOrigin: false`）由应用自行托管镜像并传入 `engine.fs`（`bootPod` 会这样做）。

使用 `node-fast` 时，无论 `init.shares` 列出什么，FS Worker 都会提供其 build.json 声明的宿主共享（0.5 中为 `webpod-home`、`webpod-tmp` 和 `webpod-trees`）：这样宿主进程就有可写的 `$HOME` 和 `/tmp`，客户机也会挂载它们（packages/fs-worker/README.md 的“Host shares”），它的启动快照（这些共享正是其设备）也可以恢复。

- 控制器运行在 iframe 中，与 FS 和 net Worker 相邻：宿主 Worker 及其池、node 的 lib（`node-lib.json` 及其分块，由 iframe 的页面获取一次并共享，因为 Worker 不能自行获取）、编译好的 wasm Module，以及工作区中的 npm wasm 缓存。应用中的 `pod.hostExec` 是它的代理：`status` 随启动一起到达，`enabled` 和 `fallback` 事件通过控制通道传递，`PodProcess.runner` 在 spawn 时即可知。
- `hostExec` 以数据形式传递：`workerUrl`、`tree`（URL 或 `ArrayBuffer`，不能是 `SharedArrayBuffer`）和 `sources` 由 iframe 的页面解析；`onLog` 留在应用中；`createWorker`、`preflight` 和 `sources: false` 会被拒绝（`UNSUPPORTED`）。Worker 默认为执行源的 `host-exec/worker.js`，npm 只读树默认为其 `host-exec/tree.bin`（即发布版的 `webpod-npm-tree-<version>.bin`；没有它时，node 可以在那里运行，npm 则不能）。
- 它们的套接字经过 iframe 中的 net Worker，受其路由以及针对应用的 `deny` 路由约束：npm 能访问注册表，但不能访问应用。
- 它们自己不做 TLS：它们的 HTTPS 通过浏览器的 `fetch()` 发出（由浏览器检查证书），而需要以 TLS 字节形式穿越网络的 TLS（中继路由）会被拒绝。它们的 TLS 服务器（`https`、vite 的 `--https`）接收的是明文：连接它们的一方来自浏览器内部（预览、`pod.fetch`、客户机、其他宿主进程），从不来自网络，因此保护它的是应用和预览源的 HTTPS。宿主进程到 pod 的 localhost 的 TLS 只有在对端是这样的服务器时才是明文；对那里的其他任何服务器（代理、隧道），它都会被拒绝（[宿主进程](/zh-cn/docs/guides/host-exec/#安全) 的“Security”）。
- 某个版本的默认执行源只有在该版本部署后才会响应（[`docs/contributing/release.md`](https://github.com/webpodjs/webpod/blob/main/docs/contributing/release.md)）：在此之前启动会以 `ENGINE_UNAVAILABLE` 失败（iframe 没有应答）。

## 托管执行源

一个位于与应用**不同站点**上的静态主机（另一个可注册域名：不能是子域名，子域名共享应用的 cookie 且属于同站；SDK 会拒绝位于应用站点上的执行源，在无法判断时给出警告，例如 `co.uk` 下的两个名称；有意提供同站执行源的应用（让 pod 使用应用自身的存储，以避开浏览器对第三方 iframe 存储的限制，如 Safari 的配额，以及它会删除跨站 iframe 存储的跟踪防护，见下文）可设置 `Pod.allowSameSiteExecutionOrigin = true`：此时 pod 在那里运行的代码发出的请求会带上应用的 SameSite cookie，并且可以为应用的域名设置 cookie，SDK 会给出警告）。它的文件按版本各放在一个目录中，即 `webpod/v<version>/`（webpodexec.top 和 vite 插件的 `dist-exec/` 都如此），下文的路径都相对于这个目录。它提供 SDK 的 `dist/`（作为 `sdk/`，含 `exec-frame.html`）、引擎、FS 和 net Worker 以及镜像，完整的 host-exec `dist/`（作为 `host-exec/`：除了 `worker.js` 和 `host-node.js`，还有 iframe 为其 Worker 获取的文件 `node-lib.json`、wasm 构建，以及 `host-node-chunks.json` 列出的 host-node.js 分块 `host-node-*.js`；缺少某个分块时会给出一条指明它及其 URL 的警告，需要它的进程回退到客户机中运行），以及列出可以接入的应用源的 `sdk/webpod-exec.json`（`{ "hosts": ["https://app.example.com"] }`；iframe 会拒绝其他源）。响应头：

| 路径 | 响应头 |
|---|---|
| 全部 | `Cross-Origin-Embedder-Policy: require-corp`、`Cross-Origin-Resource-Policy: cross-origin`、`Document-Isolation-Policy: isolate-and-require-corp` |
| `sdk/exec-frame.html` | `Content-Security-Policy: frame-ancestors <the app origins>; default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'`（共享的执行源：`connect-src 'self' https:`，见下文；`'wasm-unsafe-eval'`：iframe 会把宿主进程编译好的 wasm 模块转交出去，没有它 Firefox 会拒绝） |
| `fs-worker/*`、`net-worker/*` | `Content-Security-Policy: script-src 'self' 'wasm-unsafe-eval'` |
| `engine/*` | `Content-Security-Policy: script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'` |
| `host-exec/*` | `Content-Security-Policy: default-src 'self'; script-src 'self' blob: data: 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'none'` |

某个发布版本的 `sdk/`、`fs-worker/`、`net-worker/` 和 `host-exec/` 在其版本目录下永不改变，因此可以永久缓存（`Cache-Control: public, max-age=31536000, immutable`），webpodexec.top 和 vite 插件的 `_headers` 都是这样做的。iframe 以 `cache: "no-store"` 读取 `sdk/webpod-exec.json`。

引擎的 Worker 需要 `'unsafe-eval'`：`engine-worker.js` 用 `new Function` 运行 emscripten 文件打包器的加载器（`webpod-guest-load.js`）。宿主进程的 Worker 也需要 `'unsafe-eval'`（node 的内置模块和 CommonJS 模块用 `new Function` 编译），并且不能连接任何地方：无论 npm 的代码如何使用，`connect-src 'none'` 都会阻止 `fetch`、`WebSocket`、`XMLHttpRequest` 和 `EventSource`（它们的套接字经过 net Worker，`node-lib.json` 来自 iframe 的页面；`blob:` 用于 ESM 加载器）。net Worker 必须保持 `connect-src` 开放：客户机的请求就是它的 `fetch()`。每个路径只设一个 CSP：第二个 CSP 只会进一步收紧第一个。应用的 iframe 由 SDK 设置 `allow="cross-origin-isolated"`。通过 COOP 和 COEP，iframe 只有在隔离的页面中才能被隔离，因此在 Firefox 和 Safari 中应用页面本身需保持跨源隔离。Chromium（Chrome 和 Edge 137 及以后）依据 iframe 自己的 `Document-Isolation-Policy` 隔离它，与所在页面无关：无论该页面是通过 `Document-Isolation-Policy` 而非 COOP 和 COEP 隔离的（嵌入在另一站点页面中的应用，无法发送 COOP），还是完全没有隔离；iframe 的 Worker 也随之隔离。不支持它的浏览器会忽略该响应头；在 COOP / COEP 页面下，COEP 和 CORP 仍使 iframe 保持隔离。

使用 `@webpodjs/vite-plugin` 时，`executionOrigin: true` 在 `vite dev` 和 `vite preview` 下提供执行源（另一个回环名称上的端口 + 2：应用在 `localhost` 时为 `127.0.0.1`，属于另一个站点），`executionOrigin: { url, hosts }` 让 `vite build` 把它写到 `dist-exec/`（文件位于 `webpod/v<version>/` 下），并附带一个 `_headers` 文件（Netlify、Cloudflare Pages）。`url` 是 `dist-exec/` 的托管位置：之后 `bootPod()` 就在 `<url>webpod/v<version>/sdk/exec-frame.html` 中启动。它的 `hostExec` 选项在那里以上述 CSP 提供 @webpodjs/host-exec 的 Worker（以及 npm 只读树），并开启 `executionOrigin`（除非它为 `false`）；`bootPod({ hostExec: { node: true } })` 会填入它们的 URL。

**共享的执行源**（一个域名服务多个应用，类似预览域名）可以接纳任何应用（`{ "hosts": ["*"] }`、`frame-ancestors *`）：浏览器按顶层站点对嵌入 iframe 的存储进行分区，因此每个应用都会得到一个空的、独立的执行源。它的 iframe 页面还会得到 `connect-src 'self' https:`（vite 插件的 `executionHeaders(path, ["*"])`），因为各应用自己的镜像和启动快照位于别处（带 CORS 和 `Cross-Origin-Resource-Policy: cross-origin`）；iframe 的页面只运行 SDK 自己的脚本（`script-src 'self'`）。

## 按嵌入方划分的执行源

当许多嵌入方共用同一个顶层站点时，按顶层站点分区并不够：同一个域名下的各个顶层页面（例如 IDE 为每个站点打开的标签页，位于 `<site>.apps.example` 这样的共享域名的子域上）都会在该域名的站点下嵌入同一个执行源，于是它们的 pod 共用一个存储分区，其中任何一个都能启动、读取或删除其他页面的 pod。按嵌入方划分命名空间的执行源为每个嵌入页面的源提供各自的执行源：主机名第一段为 `{key}` 时，例如 `NAMESPACED_EXECUTION_ORIGIN`（`https://{key}.webpodexec.top/webpod/v<SDK 版本>/sdk/exec-frame.html`），`{key}` 即启动 pod 的页面的 key。浏览器按 iframe 自己的源以及顶层站点为其存储分区，所以 `<key>.webpodexec.top` 在任何顶层站点下都有自己的存储。

```js
import { NAMESPACED_EXECUTION_ORIGIN, Pod } from "@webpodjs/sdk";

Pod.defaultExecutionOrigin = NAMESPACED_EXECUTION_ORIGIN; // 或者只对一次启动使用 executionOrigin: NAMESPACED_EXECUTION_ORIGIN
const pod = await Pod.boot({ image: "node-fast", hostExec: { node: true } });
// Pod.listStorage、deleteStorage、listSharedStorage 和 deleteSharedStorage 接受同样的模板。
const pods = await Pod.listStorage({ executionOrigin: NAMESPACED_EXECUTION_ORIGIN });
```

- **key**：`executionKey(origin)`，对嵌入方序列化后的源做 SHA-256，取前 16 字节，写成 32 位小写十六进制（启动 pod 的页面的 `location.origin`；不透明源没有 key）。`resolveExecutionOrigin(url)` 返回填入本页面 key 的 URL，不含 `{key}` 的 URL 原样返回。
- **只有它的嵌入方能连接。** 主机名第一段为 32 位十六进制的执行源，其 iframe 只应答 key 与之相符的页面，并且在打开任何存储之前就做这项检查（其他嵌入方得到 `UNSUPPORTED`："is not the embedder of"）。该主机也只把页面（HTML）提供给 `Referer` 属于该嵌入方源的请求；SDK 创建的 iframe 总是把本页面的源作为 referrer 发送（`referrerPolicy="origin"`），不受页面自身策略影响。
- **需要显式启用。** `Pod.defaultExecutionOrigin` 仍为 `https://webpodexec.top/...`：其中的 pod 保留原有存储，不会迁移到按嵌入方划分的执行源，后者从空开始。
- **自行托管**：在每个 `<key>.<domain>` 名称上提供同样的文件（通配 DNS 记录和通配路由；`*.<domain>` 的证书），对页面做上述 `Referer` 检查，并且只提供其 iframe 会检查嵌入方的 SDK 版本（导出 `NAMESPACED_EXECUTION_ORIGIN` 的版本）：更早的 iframe 接纳其 `webpod-exec.json` 列出的任何应用（包括 `"*"`），其他嵌入方就能进入该 key 的存储。webpodjs/webpod-exec 为 webpodexec.top 做了这些。
- 使用 vite 插件时，`executionOrigin: { namespace: true }` 在 `vite dev` 和 `vite preview` 下于 `<key>.localhost`（端口 + 2）上提供执行源，需要浏览器把 `*.localhost` 解析到回环地址；构建时在 `url` 中写 `{key}`（`url: "https://{key}.exec.example-sandbox.net/"`）。

## 执行源中的存储

pod 的存储（数据磁盘、工作区、快照、pod CA）属于执行源，**并按嵌入它的应用站点分区**：同一个 pod 被另一个站点嵌入时从空开始；迁移到另一个域名的应用会丢失它的 pod；清除应用站点的数据会清除它们。目前的 pod 位于应用自己的源中；对单个应用而言没有任何变化。`Pod.listStorage({ executionOrigin })` 和 `Pod.deleteStorage(id, { executionOrigin })` 在 iframe 中运行，因此能找到这些 pod；0.5 之前部署的执行源对它们回答 `UNSUPPORTED`。

**Safari 会删除跨站执行源的存储**：WebKit 的跟踪防护（ITP）会删除用户未以第一方身份交互过的站点（数周的浏览器使用期间没有交互，或从未交互）的所有脚本写入的存储（OPFS、IndexedDB、localStorage、Cache Storage），而且是在每个分区中删除。这发生在它的网站数据清除时：至多每小时一次，由导航以及浏览器启动触发。跨站执行源正是这样的站点，因为用户只会在 iframe 中看到它：其中的每个 pod，在每个应用之下，都会被删除，而应用自己的存储仍然保留；在标签页中打开着的 pod 只能凭它内存中的内容继续运行。在 iOS 26（模拟器）上，这发生在约一小时没有点击之后的第一次重新加载时，以及 Safari 结束并重新启动之后（ITP 的记录显示了每一次清除）。所有 Safari（macOS、iOS、iPadOS）以及 iOS 和 iPadOS 上的所有浏览器（都基于 WebKit）都是如此。这些 pod 之后会以空的状态启动，如同新的 pod（SDK 会指出这一点：`pod.backend.storage.lost`，见下文）。默认执行源 `webpodexec.top` 对任何应用而言都是另一个站点。需要在 Safari 中持久保存的 pod，请使用同站执行源：应用自身域名下的子域名（`https://app.example` 用 `https://exec.app.example`），并设置 `Pod.allowSameSiteExecutionOrigin = true`（见上文“托管执行源”），其站点就是应用的站点，用户会与之交互。这样，pod 的代码发出的请求会带上应用为整个域名设置的 cookie（`Domain=app.example`）：不要让这类 cookie 到达执行源（只属于应用主机、不带 `Domain` 的 cookie 不会发送到那里），或者给应用一个其 cookie 可以让出的域名。也可以在应用页面中运行 pod（`executionOrigin: false`：仅用于你信任的代码，见上文“宿主进程”）。在 WebKit 中，保留存储（非 `ephemeral`）的 pod 在另一个站点的执行源（包括 `webpodexec.top`）中启动时，每个页面会就此警告一次（`engine.onLog`，没有时用 `console.warn`）。

**WebKit 给跨源 iframe 的配额只有顶层源的十分之一**：在 Safari 和 iOS 上为若干 GB，在 Linux 上的 Playwright WebKit 中为 100 MB。在小容量 iPhone 上，存储量大的 pod（镜像、快照、大数据磁盘）可能比应用本身更早达到上限。源的存储满了会报 `ENOSPC`，无论在客户机中（`No space left on device`）还是对 `pod.fs`，而不是 `EIO`，在写入许多小文件时（npm）也是如此：找不到空间的那次写入或创建会立即得到它，工作区继续正常工作（删除文件后重新写入；在此之前刚被接受的少数文件会在下次同步时写入）。

**WebKit 对通过同步访问句柄写入的每个文件按 1 MiB 的块计算配额**（包括其数据），FS Worker 对超过 16 KiB 的工作区文件、数据磁盘的块和镜像缓存使用同步访问句柄：Safari 27.2、iOS 18.6 和 26.0（模拟器）以及 Linux 上的 Playwright WebKit 都是如此，无论顶层页面还是跨站 iframe。关闭句柄或删除文件时这些配额不会归还，只有在页面关闭后才会归还：下一个页面从文件实际占用的大小开始计算。只用于读取的句柄不占用配额；`createWritable` 占用的是写入的字节数（iOS 18 没有 `createWritable`）。Chromium 在句柄打开期间预留同样的配额，关闭时归还。因此在 WebKit 支持 `createWritable` 且配额较小的地方（Linux 上的 Playwright WebKit：约 1 GB，在其他站点的 iframe 中为 100 MB），FS Worker 用它写入新文件：超过 16 KiB 的工作区文件在关闭时（或 fsync 时，或在下次同步时）整体写入；镜像缓存块和快照数据块立即写入。之后对这类文件的修改通过同步访问句柄进行，届时才计入其 MiB；数据磁盘的块（4 MiB，原地写入）和元数据日志仍使用同步访问句柄。在 Playwright WebKit（顶层页面）中，从快照启动 node-fast 计入 22.6 MB 而不是 47 MB，之后宿主模式下对 154 个包执行 `npm ci` 计入 190 MB 而不是 880 MB（文件实际占用 135 MB）。但每个 `createWritable` 流都会在浏览器的临时目录中留下整个文件的副本，WebKit 不会删除它们（macOS 会清理三天未使用的文件，iOS 在需要空间时清理）。Safari 和 iOS 的配额有数十 GB（在其他站点的 iframe 中为几 GB），并且会随使用量增长，它们会在拒绝请求之前测量源中的文件：在那里每个文件都通过同步访问句柄写入（0.3.2），不会留下副本，而 `navigator.storage.estimate()` 对自 WebKit 上次测量以来写入的每个文件计入 1 MiB 或更多（一次 npm 安装的数千个文件：页面存活期间可达数 GB），而不是文件实际占用的大小。iOS 18 没有 `createWritable`。`packages/fs-worker/test/quota-cap.html` 可在浏览器中测量这一点，无论顶层页面还是被其他站点嵌入。

**Linux 上的 Playwright WebKit 给顶层页面的配额约为 1 GB**（Mac 上的 Safari 为数十 GB）：由于通过同步访问句柄写入的每个文件在页面关闭前至少按 1 MiB 计算，包含许多小文件的项目可能会把它填满。这时宿主模式下的 `npm install` 会在中途以 `ENOSPC` 失败，npm 把它记录为 tar 的一条警告：使用 `--loglevel=error` 时只剩下一个没有消息的 `exit 1`。新页面从文件实际占用的大小开始计算。

**存储被浏览器清除的 pod** 会以空的状态启动，如同新的 pod，而 SDK 能把它与首次启动区分开。应用页面自己的存储仍然保留，它会记下它启动的每个 pod 的存储所在的位置。发现存储已丢失的那次启动会设置 `pod.backend.storage.lost` 并记录一条警告（[浏览器支持与存储](/zh-cn/docs/guides/browser-support/#浏览器清除的存储) 的“浏览器清除的存储”）。
