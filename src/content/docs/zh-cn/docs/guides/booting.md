---
title: 启动 pod
description: 安装软件包和资源，用 Vite 插件或 SDK 启动 pod，并配置内存、存储、启动快照和隔离。
sidebar:
  order: 1
---

## pod 需要什么

一个 WebPod 应用由三部分组成，它们必须来自**同一个版本**：

1. **npm 包**：`@webpodjs/sdk`、`@webpodjs/fs-worker`、`@webpodjs/net-worker`，以及可选的 `@webpodjs/vite-plugin`、`@webpodjs/react` 和 `@webpodjs/host-exec`。
2. **仿真引擎**：webpodjs/webpod 发布中的 `webpod-engine-qemu-wasm-<version>.tar.zst`（GPL-2.0，单独分发）。
3. **容器镜像**：webpodjs/webpod-images 同版本发布中的内置镜像（`base`、`node`、`node-fast`、`python`），或用 `webpod-build` 构建的自有镜像（[镜像](/zh-cn/docs/guides/images/)）。

发布的镜像包含一个绑定到该版本引擎构建的启动快照，因此 pod 启动只需几秒即可恢复，而不是约 20 秒的 Linux 冷启动；换用其他引擎构建时则会冷启动。从哪里下载这些内容：见[快速开始](/zh-cn/docs/start/quickstart/)和[部署](/zh-cn/docs/guides/deployment/#发布资产)。

## 使用 Vite 插件

`@webpodjs/vite-plugin` 发送跨源隔离响应头，提供引擎、各 Worker 和镜像，并为应用提供一个把它们组装起来的 `bootPod()`：

```js
// vite.config.js
import { defineConfig } from "vite";
import webpod from "@webpodjs/vite-plugin";

export default defineConfig({
  plugins: [
    webpod({
      engine: "/path/to/webpod/engine",
      images: { node: "/path/to/webpod/images/node" },
    }),
  ],
});
```

```js
import { bootPod } from "virtual:webpod"; // 类型：/// <reference types="@webpodjs/vite-plugin/client" />

const pod = await bootPod({
  image: "node",     // 插件 images 中的名称（默认：第一个）
  id: "my-project",  // pod 的持久化存储：重新加载后使用相同 id 就是同一个 pod
});
```

`bootPod` 基于镜像创建 FS Worker、net Worker 和引擎，注册预览 service worker，让新 pod 恢复镜像的启动快照，然后调用 `Pod.boot`。它的选项：

| 选项 | 默认值 | |
|---|---|---|
| `image` | 第一个镜像 | 插件 `images` 中的镜像名 |
| `id` | `"webpod"` | 命名 pod 的持久化数据盘和工作区（OPFS） |
| `memory` | 启动快照的值，否则为 `"1GiB"` | 客户机内存，如 `"512MiB"`、`"2GiB"` 或字节数 |
| `cpus` | 启动快照的值，否则为 1 | vCPU 数；大于 1 时需要跨源隔离 |
| `dataSize` | 2 GiB | 数据盘大小（字节）；占用的配额取决于客户机实际写入的数据 |
| `cmdline` | 启动快照的值 | 额外的内核参数 |
| `boot` | 镜像的启动快照 | 启动快照的 URL（也可以是多个：其他客户机内存的变体，见下文），或 `false` 表示冷启动 |
| `bootSnapshotResume` | `"first"` | `"always"`：每次启动都重新使用快照的数据盘恢复（见下文） |
| `workspace` | `true` | 共享的 `/workspace`；`false` 表示不使用 |
| `network` | 开启客户机网络 | `NetworkOptions`（[网络](/zh-cn/docs/guides/networking/)），或 `false` 表示无网络 |
| `fs` | | 额外的 FS Worker 初始化字段，例如 `{ restore: "snapshot-name" }` |
| `hostExec` | 关闭 | 宿主进程（[宿主进程](/zh-cn/docs/guides/host-exec/)） |
| `tools` | 镜像自带的 | pod 获得启动器的工具包（[工具包](/zh-cn/docs/guides/tools/)） |
| `executionOrigin` | 插件的设置 | `false` 表示即使插件配置了执行源，也在当前页面中启动 |
| `waitFor` | `"guest"` | `"host"` 或 `"workspace"`：在客户机就绪之前就返回（见下文） |
| `ephemeral` | | `true` 或 `{ maxBytes?, cache? }`：不保留 pod 的任何内容（[文件与快照](/zh-cn/docs/guides/files/#临时-pod)） |
| `onLog`、`onConsole` | 警告输出到控制台 | 引擎、FS 和 net Worker 以及 host-exec 的日志（`hostExec.onLog` 会改为接收 host-exec 的日志）；客户机控制台从第一个字节起的输出 |

插件自身的选项见 [Vite 插件参考](/zh-cn/docs/reference/vite-plugin/)。

## 直接使用 SDK

按名称使用内置镜像（`base`、`node`、`node-fast`、`python`）时，应用无需托管任何文件（0.8.2 起）：pod 运行在 SDK 的执行源（`Pod.defaultExecutionOrigin`，webpodexec.top）中，那里有 SDK 当前版本的引擎、Worker 和镜像，并像 `bootPod` 一样带着启动快照在那里启动该镜像：

```ts
import { Pod } from "@webpodjs/sdk";

const pod = await Pod.boot({ image: "node-fast", persist: "my-workspace" });
await pod.exec("git", ["--version"]);
```

应用给出的选项优先于镜像的（`memory`、`engine.bootSnapshot`、`engine.fs` 的 `init` 字段、`tools` 等），`executionOrigin` 可指定自己的执行源（[执行源](/zh-cn/docs/guides/execution-origin/)）。

要让 pod 运行在应用页面中，需要自行托管引擎、Worker 与镜像，并传给 `Pod.boot`：

```ts
import { Pod, fsWorker, netWorker } from "@webpodjs/sdk";

const pod = await Pod.boot({
  persist: "my-workspace",
  memory: "1GiB",
  engine: {
    manifestUrl: "/webpod/engine/engine-manifest.json",
    bootSnapshot: "/webpod/images/node/boot/",
    fs: () =>
      fsWorker("/webpod/fs-worker/worker.js", {
        podId: "my-workspace",
        imageUrl: "/webpod/images/node/root.erofs",
        manifestUrl: "/webpod/images/node/root.erofs.wpim",
        dataSize: 2 ** 31,
        workspace: {},
      }),
    net: netWorker("/webpod/net-worker/worker.js"),
  },
});
```

- `engine.fs` 以**工厂函数**（`() => fsWorker(...)`）的形式传入，可以让引擎在 FS Worker 打开卷的同时启动，也让启动快照失败时可以用新的 FS Worker 回退到冷启动。`bootSnapshot` 要求这种形式。
- `engine.net` 接入 net Worker：客户机网络、预览和 `pod.fetch`。没有它，pod 就没有网络。
- `workspace: {}` 为 pod 提供共享的 `/workspace`。内置镜像的启动快照是带着它制作的。

`Pod.boot` 的全部选项见 [SDK 参考](/zh-cn/docs/reference/sdk/#bootoptions)。

## 客户机就绪之前

`Pod.boot` 默认在客户机启动完成后才返回。传入 `waitFor: "host"` 后，只要 pod 自身这一侧就绪（FS Worker 与工作区、net Worker、宿主进程）就会返回，引擎在后台继续启动。这样编辑器可以在 Linux 启动完成之前就显示文件树，并启动宿主进程（`node`、`npm`、Node 扩展宿主）：

```js
const pod = await bootPod({ image: "node-fast", hostExec: { node: true }, waitFor: "host" });
pod.guestState; // "booting"
await pod.fs.readdir("/workspace"); // 立即可用：由 FS Worker 提供
const server = pod.spawn("node", ["server.js"], { cwd: "/workspace/app" }); // 立即可用：宿主进程
const git = pod.exec("git", ["status"]); // 等客户机就绪后在客户机中运行
await pod.ready.guest; // 客户机已就绪：pod.guestState 为 "ready"
```

客户机就绪之前，需要客户机的操作会等待它：工作区以外路径的 `pod.fs`、在客户机中运行的进程（node、npm、npx 以及 wpm 工具以外的命令，后者由镜像对其 `PATH` 的清单路由到宿主：见 [宿主进程](/zh-cn/docs/guides/host-exec/#客户机就绪之前) 的“客户机就绪之前”；以及带 `pty` 的进程）、快照。连接只有客户机才能提供服务的端口会被直接拒绝（`ECONNREFUSED`）。如果客户机没能启动，`pod.ready.guest` 以 `Pod.boot` 本来会抛出的错误 reject，`pod.guestState` 变为 `"failed"`，所有需要客户机的调用都以同一错误 reject；工作区与宿主进程继续可用，直到 `pod.dispose()`。等待中的调用本身没有超时，需要时请让 `pod.ready.guest` 与自己的超时竞争（race）。详见 [design/staged-boot.md](https://github.com/webpodjs/webpod/blob/main/docs/design/staged-boot.md)。

**工作区优先**（`waitFor: "workspace"`）：FS Worker 一旦提供工作区（以及由它提供时的 `$HOME` 和 `/tmp`），`Pod.boot` 就返回，早于 net Worker 和宿主进程。在慢速网络上，net Worker 的下载不再与 FS Worker 的下载争抢带宽，因此编辑器的文件树会更早出现：10 Mbit/s 下约早 1.4 s，2 Mbit/s 下约早 6 s，而宿主进程就绪的时间与 `"host"` 大致相同。工作区上的 `pod.fs` 立即可用，包括 `watch`。进程、`pod.net` 和 `pod.tools` 会等待 `pod.ready.host`，在此之前 `pod.hostExec.status.node` 为 `"starting"`。在此期间启动的进程会在宿主阶段完成后才开始运行；在那之前它的 `runner` 为 `undefined`。

```js
const pod = await bootPod({ image: "node-fast", hostExec: { node: true }, waitFor: "workspace" });
await pod.fs.readdir("/workspace"); // 立即可用
pod.hostExec.status.node; // "starting"
await pod.ready.host; // 宿主进程、pod.net：与 waitFor "host" 之后相同
```

如果宿主阶段失败（net Worker 没能启动），`pod.ready.host` 以该错误 reject；等待它的进程和连接，以及 `pod.ready.guest`，也以同一错误 reject。工作区继续可用，因此应用可以提示“终端不可用”，同时保留编辑器。0.5 之前的执行源无法以这种方式启动：`Pod.boot` 会立即以 `UNSUPPORTED` reject（消息以 `UNSUPPORTED: waitFor "workspace":` 开头），此时可以改用 `waitFor: "host"` 启动。

## 跨源隔离

引擎需要 `SharedArrayBuffer`，因此页面必须是跨源隔离的：

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Vite 插件会在 `vite dev` 和 `vite preview` 中发送它们；生产环境的主机见[部署](/zh-cn/docs/guides/deployment/#响应头)。可在控制台中检查：`crossOriginIsolated === true`。

`Pod.boot({ isolation })` 决定缺少隔离时的行为：`"auto"`（默认）以 `noiso` 模式启动，`"require"` 以 `UNSUPPORTED` 失败。`pod.mode` 表明 pod 实际处于哪种模式。真实的引擎需要隔离。

对于无法发送响应头的主机（GitHub Pages），SDK 的 service worker 可以补上它们：

```js
import { ensureCrossOriginIsolation } from "@webpodjs/sdk";

const result = await ensureCrossOriginIsolation({ serviceWorkerUrl: "/coi-serviceworker.js" });
// { isolated: true, via: "headers" | "service-worker" } 或 { isolated: false, reason }
```

它注册 `coi-serviceworker.js`（来自 `@webpodjs/sdk/dist`，由页面所在的源提供），重新加载页面一次，然后 resolve。一个作用域只能由一个 service worker 控制：当预览运行在应用的源上时，请注册 `coi-serviceworker.js?preview`，而不是注册两个 worker。

## 特性检测

`detectFeatures()` 在启动之前报告浏览器的能力：

```js
import { detectFeatures } from "@webpodjs/sdk";

const f = await detectFeatures();
// { secureContext, crossOriginIsolated, sharedArrayBuffer, atomicsWaitAsync, wasmThreads, memory64,
//   jspi, serviceWorker, opfs, opfsSyncAccessHandle, webLocks, compressionStreams }
```

`opfs` 和 `opfsSyncAccessHandle` 是实际探测出来的（会创建一个文件），而不只是检查 API 是否存在。

## 启动快照

当 FS Worker 报告数据盘从未被写入过（即新 pod）时，SDK 会导入启动快照（只导入缺少的分块），用它恢复数据盘，并从它恢复引擎。之后的启动也会从它恢复，使用 pod 自己的数据盘（0.5 的快照在挂载数据盘之前拍摄）。只要有任何一项不匹配（引擎构建、内存、内核命令行、设备或镜像），pod 就会冷启动。保持默认值的内存、vCPU 和内核命令行在每次启动时都取自快照的 `boot.json`，从而使机器与快照一致。

在手机和平板上，如果镜像带有客户机内存更小的启动快照，pod 会使用它（webpod-images 的 `node-fast` 和 `node`：`boot-384m/`，384 MiB 而不是 1 GiB；客户机内存占 pod 内存的大头，而这类设备上页面可用的内存很少）：SDK 会在 `bootSnapshot` 的多个 URL 中选择，应用给出 `memory` 时选与之对应的那个。Vite 插件会提供镜像的这些变体（`boot-<ram>/`），`bootPod` 会把它们全部传入。

之后的启动从 pod 存储中的快照恢复。尚未存有快照的 pod（镜像更新后的首次启动）会使用已缓存的镜像冷启动，并在后台获取快照，供下次启动使用。数据盘的大小必须与快照的相同（2 GiB，即 `bootPod` 的默认值）；大小不同时 pod 冷启动。0.4 及更早版本镜像的快照是在挂载数据盘之后拍摄的：只有 pod 的首次启动能从它恢复。设置 `bootSnapshotResume: "always"`（`bootPod` 的选项，或 `engine.bootSnapshotResume`）后，每次启动都重新使用快照的数据盘恢复：**客户机在共享目录（`/workspace`、`$HOME`、`/tmp`）以外对其根文件系统所做的修改，每次启动都会被丢弃**（`apk add`、`npm i -g`、其他位置的文件）。它要求工作区没有 `localPaths`（宿主进程使用的就是这种工作区）；有 `localPaths` 时，0.5 的快照以 pod 现有的数据盘恢复，更早的快照则冷启动。

为自己的镜像制作启动快照，请使用 `webpod-build snapshot`（[镜像](/zh-cn/docs/guides/images/#启动快照)）。

## 启动需要多长时间

- 引擎的下载（它的 wasm 和客户机包，约 29 MB）和启动快照的导入（node 镜像为 27 MB）只发生一次，之后来自浏览器缓存和 OPFS。
- 有启动快照时，新 pod 几秒内即可就绪；Linux 冷启动约需 20 秒。
- 若要更早启动引擎（例如在页面加载时），传入 `engine.prepared: PodHost.prepare({ manifestUrl, memoryBytes })`；一个预先准备的引擎只能用于一次启动。
- 在慢速网络上，请通过 HTTP/2 或 HTTP/3 提供这些文件：客户机的下载以低优先级进行，宿主进程的下载以高优先级进行，因此宿主进程会先启动。自 0.5 起，引擎的客户机包和 npm 只读树带有 gzip 副本，node 的 lib 也分块获取，首次打开约少下载 30 MB（[部署](/zh-cn/docs/guides/deployment/#响应头)）。

下载不计时：引擎的下载只有在 `engine.downloadStallMs`（默认 30 秒）内没有任何进展时才会失败。启动和命令的超时（`engine.engineTimeoutMs`，默认 60 秒；`engine.bootTimeoutMs`，默认 120 秒）只计算页面可见且其主线程空闲的时间：页面隐藏的时间和应用的长任务都不计入（[执行源](/zh-cn/docs/guides/execution-origin/)中的“主线程繁忙”）。启动失败时会说明进行到了哪一步，例如 `guest agent did not say hello (its last step: console: webpod: formatting /dev/vdb, at 12.3 s)`。

## 把 Pod 共享给另一个页面

页面可以让另一个页面驱动它启动的 Pod：同一批进程、客户机、工作区和端口，而不是第二个 Pod。页面里 iframe 中的编辑器，或页面打开的窗口里的编辑器，就可以直接在这个 Pod 上工作。`pod.share({ allow })` 返回一个 share，把它的 `port` 用 `window.postMessage` 交给那个页面；那边 `Pod.attach(port)` 得到一个和其他 Pod 一样的 `Pod`。attach 的页面不启动任何东西，不持有 Pod 的存储，也不需要跨源隔离。

`allow` 列出另一个页面可以做的事；其他都不共享，调用会以 `EACCES` 失败。检查在 Pod 运行的地方进行：

| `allow` | |
|---|---|
| `fs` | `true`：`pod.fs`；`"read"`：只有读操作和 `watch` |
| `spawn` | `pod.spawn` 与 `pod.exec`（宿主进程、终端、`ipc`）；`kill` 和 `resize` 只能用于该页面自己启动的进程 |
| `net` | `pod.fetch`、`pod.net.connect`、`expose`、`webSocket` |
| `console`、`hostExec`、`attachGuest`、`snapshots` | 客户机控制台；`hostExec.enabled` 与 `addTree`；`attachGuest()`；快照 |

Pod 的配置和状态、`hostExec.status` 及其事件、监听端口总是可见。销毁 Pod 和删除它的存储永远不共享：attach 得到的 Pod 的 `dispose()` 只是断开。port 本身就是权限：只把它发给你要发的窗口，并以那个页面的源作为 `targetOrigin`。

一个 share 只给一个页面；每多一个页面就再 share 一次。那个页面离开时（dispose 它的 Pod、关闭、导航走、崩溃，或进入往返缓存），它启动的进程收到 `SIGHUP`，和关掉终端一样（`onDetach: "kill"` 发送 `SIGKILL`，`"keep"` 让它们继续运行）。`share.revoke()` 结束一个 share，dispose Pod 会结束它所有的 share；之后 attach 得到的 Pod 的调用以 `DISPOSED` 失败。

本页面的 iframe：

```ts
const share = pod.share({ allow: { fs: true, spawn: true, net: true } });
share.on("detach", () => console.log("编辑器离开了"));
iframe.contentWindow!.postMessage({ type: "webpod-pod" }, "https://code.example.com", [share.port]);

// iframe 中（https://code.example.com）：
addEventListener("message", async (e) => {
  if (e.source !== parent || e.origin !== "https://app.example.com" || e.data?.type !== "webpod-pod") return;
  const pod = await Pod.attach(e.ports[0]);
  await pod.exec("npm", ["test"], { cwd: "/workspace/app" });
});
```

本页面打开的窗口（WebDSH 的“在 WebCode 中打开”）：窗口加载完成前发给它的 port 会丢失，所以由窗口先打招呼，再收 port：

```ts
// 共享方页面（https://app.example.com）
const editor = "https://code.example.com";
const win = window.open(`${editor}/?attach=1`, "_blank");
addEventListener("message", function onHello(e) {
  if (e.source !== win || e.origin !== editor || e.data?.type !== "webpod-hello") return;
  removeEventListener("message", onHello);
  const share = pod.share({ allow: { fs: true, spawn: true, net: true } });
  win!.postMessage({ type: "webpod-pod" }, editor, [share.port]);
});

// 它打开的窗口（https://code.example.com/?attach=1）
const app = "https://app.example.com";
addEventListener("message", async function onPod(e) {
  if (e.source !== window.opener || e.origin !== app || e.data?.type !== "webpod-pod") return;
  removeEventListener("message", onPod);
  const pod = await Pod.attach(e.ports[0]);
  // ...
});
window.opener?.postMessage({ type: "webpod-hello" }, app);
```

`window.opener` 受 `Cross-Origin-Opener-Policy` 影响。两个页面不同源时，任何一方都不能发送 `same-origin`，否则打开的窗口拿到的 `opener` 是 `null`。共享方页面可以发送 `same-origin-allow-popups` 或不发送。被打开的窗口 attach 不需要跨源隔离，可以不用 `same-origin`。Chromium 可以改用 `Document-Isolation-Policy` 隔离任一页面，这样会保留 opener。share 的 port 不能经 `BroadcastChannel` 传递。

执行源中的 Pod 由执行源的 frame 共享，attach 的页面直接和那个 frame 通信。由于那个 frame 是共享方页面的 iframe，share 的寿命不超过共享方页面。0.8.0 之前的执行源不能共享（`UNSUPPORTED`）。往返缓存、`shareTabs` 等细节见 [design/pod-share.md](https://github.com/webpodjs/webpod/blob/main/docs/design/pod-share.md)。

## 释放

当不再需要 pod 时，调用 `await pod.dispose()`：它会停止引擎，并在 FS Worker 写回所有待写入的数据后 resolve。之后对该 pod 的调用会以 `DISPOSED` 失败。页面被隐藏或关闭（`pagehide`）时，pod 也会写回客户机和 FS Worker 的数据。`pod.dispose({ deleteStorage: true })` 还会删除它的存储（[文件与快照](/zh-cn/docs/guides/files/#列出与删除-pod)）。进入往返缓存的页面会释放它的 pod（[浏览器支持与存储](/zh-cn/docs/guides/browser-support/#往返缓存中的页面)）。

pod 首次从镜像的启动快照启动后不久，dispose 可能需要约 20 秒：它会存储快照的 RAM，使 pod 下次启动时能够恢复而不必冷启动。pod 空闲后（启动后 10–20 秒）也会自行存储，此后的 dispose 很快。如果不想等待，可以让 dispose 在后台完成（`void pod.dispose()`）。在此期间若在本页面或其他标签页中再次启动同一 pod，这次启动不会等待存储：dispose 会在一秒内停止存储并释放该 pod，那次启动可能为冷启动。`pod.dispose({ deleteStorage: true })` 不会存储它。

## 多个 pod

一个页面可以运行多个 pod，各自使用不同的 id。`network.lan` 相同的 pod 可以通过主机名互相访问（[网络](/zh-cn/docs/guides/networking/#pod-之间互相通信)）。
