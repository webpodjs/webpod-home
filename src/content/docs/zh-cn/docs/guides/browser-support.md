---
title: 浏览器支持与存储
description: 支持的浏览器、各浏览器的要求、OPFS 存储、配额以及 WebKit 的配额计算方式。
sidebar:
  order: 14
---

## 支持的浏览器

| 浏览器 | 支持情况 |
|---|---|
| **Chromium**（Chrome、Edge） | 完整支持：OPFS 同步访问句柄、JSPI、宿主进程；自 0.5 起默认开启工作区打包 |
| **Firefox** | 完整支持：OPFS；Firefox 153 起支持 JSPI；默认开启工作区打包 |
| **Safari / WebKit**（macOS 与 iOS） | 支持，默认开启工作区打包。客户机的仿真明显更慢：Node.js 工作负载请使用宿主进程（`node-fast` 配合 `hostExec`）。存储配额的行为不同（见下文） |

所有浏览器都需要：

- **WebAssembly 线程和 `SharedArrayBuffer`**，这要求页面是跨源隔离的（`Cross-Origin-Opener-Policy: same-origin`、`Cross-Origin-Embedder-Policy: require-corp`；见[部署](/zh-cn/docs/guides/deployment/#响应头)）。请使用 `require-corp` 而不是 `credentialless`：Safari 不支持 `credentialless`。没有隔离时，`Pod.boot` 以代码 `NOT_ISOLATED` reject（0.6.0 起），并说明怎样能让页面隔离；嵌入在未隔离的其他站点页面中的应用，可以用 `openIsolated()` 在独立窗口中打开自己（Firefox 和 Safari：[部署](/zh-cn/docs/guides/deployment/#没有跨源隔离时)）。
- **安全上下文**（HTTPS，开发时可用 `localhost`）。
- **OPFS** 用于持久化存储（OPFS 不可用时使用 IndexedDB），**service worker** 用于预览。

`@webpodjs/sdk` 的 `detectFeatures()` 会在启动前报告以上每一项（[启动 pod](/zh-cn/docs/guides/booting/#特性检测)）。

### 移动设备

pod 可以在 iOS 和 Android 浏览器中运行。手机、平板以及内存不超过 4 GB 的设备会使用较小的默认值：TCG 翻译缓冲区为 128 MiB 而不是 256 MiB（`engine.tbSize`），宿主进程可用的宿主 Worker 和宿主内存也更少（`hostExec.maxProcesses`、`memoryBudgetMB`）。在手机或平板上，如果镜像带有客户机内存更小的启动快照，pod 会使用它（`boot-384m/`，[启动 pod](/zh-cn/docs/guides/booting/#启动快照)）。iOS Safari 不能对 `ReadableStream` 使用 `for await`；SDK 返回的流则可以（[进程](/zh-cn/docs/guides/processes/#ios-上的流)）。

### 后台标签页

Chromium 和 Firefox 会限制隐藏页面的定时器；SDK 在 Worker 中泵送 pod 的环形缓冲区，因此客户机保持原有速度。Safari 会在大约 7 秒后完全冻结后台标签页的 JavaScript：pod 会停止，直到标签页再次可见。超时只计算页面可见的时间，页面主线程繁忙的时间也不计入（[进程](/zh-cn/docs/guides/processes/#隐藏的页面)）。

### 往返缓存中的页面

浏览器可能把用户离开的页面冻结后保留在往返缓存（back/forward cache）中，以便用户点“后退”时立即显示。iOS Safari 会把页面的 Worker 连同它们打开的 pod 存储（Web Lock 和 OPFS 句柄）一起冻结，于是同一 pod 的另一个页面无法启动（`pod "..." is already open in another tab or worker`），直到结束 Safari。因此，当页面进入往返缓存时（`persisted` 为真的 `pagehide`），pod 会主动释放：

- 它的宿主进程结束；
- 它的 FS Worker 关闭 pod 的存储并被终止；
- pod 拒绝之后的调用（`DISPOSED`）。

执行源的 iframe 会收到自己的 `pagehide`，同样如此。页面恢复时（`persisted` 为真的 `pageshow`），pod 已被 dispose，并发出 `released` 事件；随后页面重新加载，从而重新启动 pod，除非某个监听器调用了 `preventDefault()`：

```ts
pod.on("released", (event) => {
  event.preventDefault(); // 保留页面原样：自行重新启动 pod
  void bootAgain();
});
```

当另一个页面持有 pod 的存储时，正在启动的页面会先等待最多 3 s，以防那个页面仍在释放。若之后存储仍被持有，启动会以 `EIO` 失败；若持有者也没有应答，错误信息会说明原因：旧版 SDK 的页面留在往返缓存中，或是被冻结的标签页。请关闭那个标签页或结束浏览器，然后重新加载。纯宿主 pod 则会改为在内存中使用工作区，并给出说明同样原因的警告。

## 存储

pod 把数据磁盘和缓存保存在源的 OPFS 中（OPFS 不可用时使用 IndexedDB）。数据磁盘按块存储，因此占用的配额取决于客户机写入的内容，而不是 `dataSize`（`bootPod` 中默认为 2 GiB；新格式化的磁盘约占 20 MiB，[`docs/design/storage.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/storage.md)）。请申请持久化存储（`navigator.storage.persist()`），以免浏览器将其清除。

iOS 在每次页面加载、第一个 pod 打开其卷时付出一次性开销：在 iOS 18.6 和 26.0 模拟器上，页面加载后 WebKit 最初的同步访问句柄操作耗时 0.3–0.55 秒，与源的 OPFS 中有多少文件无关（没有，或数百个），但在源的第一次页面加载中不会这样；Mac 上的 Safari 只需几毫秒，Linux 上的 Playwright WebKit 约一秒，同样与 0 个或 1000 个文件无关。请把 `engine.fs` 作为工厂函数传入（`fs: () => fsWorker(url, spec)`，或在执行源中以数据形式传入），而不是在 `Pod.boot` 之前就 await 的附件：这样引擎会在 FS Worker 打开卷的同时启动，启动快照也会在引擎启动的同时导入。

## WebKit 中的配额

**WebKit 对每个通过同步访问句柄写入的文件以 1 MiB 为单位计算配额**，并且在页面关闭之前不会归还；它给跨源 frame（例如[执行源](/zh-cn/docs/guides/execution-origin/)）的配额只有顶层源的十分之一。FS Worker 会尽可能规避这两点。详细说明和测量数据见[执行源](/zh-cn/docs/guides/execution-origin/#执行源中的存储)。

## 清除存储

pod 的数据保存在源的存储中：清除站点数据（或浏览器将其逐出）会删除它的 pod。站点存储处于不一致状态时（例如 Safari 中该站点的网站数据只被删除了一部分），存储可能停止响应：此时 FS Worker 会给第一次调用 10 秒，然后在当前标签页中以内存方式打开 pod，并给出警告，提示清除站点数据（`pod.backend.storage` 为 `{ data: "stalled", workspace: "stalled" }`；不会保留任何内容）；之后停止响应的调用会以 `EIO` 失败。

## 浏览器清除的存储

浏览器可能在应用没有要求的情况下清除 pod 的存储。Safari 的跟踪防护会删除跨站执行源的存储，其中的每个 pod，至多每小时一次（见 [部署](/zh-cn/docs/guides/execution-origin/#执行源中的存储) 的“执行源中的存储”），用户也可能清除某个站点的数据。此后 pod 会以空的状态启动，如同新的 pod。在 Safari 和 iOS 上，在与应用不同站点的执行源中启动的 pod（默认的 `webpodexec.top` 就是这样）每个页面会就此警告一次；位于应用子域名上的执行源（`Pod.allowSameSiteExecutionOrigin`）中的 pod 则会保留。为了把这种情况与首次启动区分开，应用页面会在它自己的 localStorage 中记下它启动的每个 pod 的存储所在的位置：执行源，或者页面自己的源。

之后的某次启动如果发现 pod 的所有存储都是新的，就会把 `pod.backend.storage.lost` 设为 `{ since, seen }`：这份存储最初被记下的时间，以及上一次启动找到它的时间（自 epoch 起的毫秒数）。它还会通过 `engine.onLog` 记录一条警告，没有 `engine.onLog` 时使用 `console.warn`。请告知用户，而不是只显示一个空项目：

```ts
import type { FsEphemeral } from "@webpodjs/sdk";

const lost = (pod.backend as { storage?: FsEphemeral | null }).storage?.lost;
if (lost) showNotice(`浏览器清除了这个项目的文件（上次打开于 ${new Date(lost.seen).toLocaleString()}）。`);
```

- 每次发现 pod 的存储全部是新的启动，`pod.backend.storage.fresh` 都为 true，首次启动也是如此。只有发现存储已丢失的那一次启动会报告 `lost`，之后的启动都是正常启动。
- 记录按 pod 的 `persist` 名称保存，没有时按它的 id 保存。`Pod.deleteStorage` 和 `pod.dispose({ deleteStorage: true })` 会删除这条记录，因此下一次启动是首次启动。对于 `persist` 名称与 id 不同的 pod，请把该名称作为 `caKey` 传给 `Pod.deleteStorage`。
- 临时 pod 从不被记录。
- 清除应用自身站点的数据时，这些记录也会一起被清除，因此在页面中运行的 pod 此时不会被报告。
