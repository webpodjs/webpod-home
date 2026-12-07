---
title: 浏览器支持与存储
description: 支持的浏览器、各浏览器的要求、OPFS 存储、配额以及 WebKit 的配额计算方式。
sidebar:
  order: 14
---

## 支持的浏览器

| 浏览器 | 支持情况 |
|---|---|
| **Chromium**（Chrome、Edge） | 完整支持：OPFS 同步访问句柄、JSPI、宿主进程 |
| **Firefox** | 完整支持：OPFS；Firefox 153 起支持 JSPI；默认开启工作区打包 |
| **Safari / WebKit**（macOS 与 iOS） | 支持，默认开启工作区打包。客户机的仿真明显更慢：Node.js 工作负载请使用宿主进程（`node-fast` 配合 `hostExec`）。存储配额的行为不同（见下文） |

所有浏览器都需要：

- **WebAssembly 线程和 `SharedArrayBuffer`**，这要求页面是跨源隔离的（`Cross-Origin-Opener-Policy: same-origin`、`Cross-Origin-Embedder-Policy: require-corp`；见[部署](/zh-cn/docs/guides/deployment/#响应头)）。请使用 `require-corp` 而不是 `credentialless`：Safari 不支持 `credentialless`。
- **安全上下文**（HTTPS，开发时可用 `localhost`）。
- **OPFS** 用于持久化存储（OPFS 不可用时使用 IndexedDB），**service worker** 用于预览。

`@webpodjs/sdk` 的 `detectFeatures()` 会在启动前报告以上每一项（[启动 pod](/zh-cn/docs/guides/booting/#特性检测)）。

### 移动设备

pod 可以在 iOS 和 Android 浏览器中运行。手机、平板以及内存不超过 4 GB 的设备会使用较小的默认值：TCG 翻译缓冲区为 128 MiB 而不是 256 MiB（`engine.tbSize`），宿主进程可用的宿主 Worker 和宿主内存也更少（`hostExec.maxProcesses`、`memoryBudgetMB`）。iOS Safari 不能对 `ReadableStream` 使用 `for await`；SDK 返回的流则可以（[进程](/zh-cn/docs/guides/processes/#ios-上的流)）。

### 后台标签页

Chromium 和 Firefox 会限制隐藏页面的定时器；SDK 在 Worker 中泵送 pod 的环形缓冲区，因此客户机保持原有速度。Safari 会在大约 7 秒后完全冻结后台标签页的 JavaScript：pod 会停止，直到标签页再次可见。超时只计算页面可见的时间（[进程](/zh-cn/docs/guides/processes/#隐藏的页面)）。

## 存储

pod 把数据磁盘和缓存保存在源的 OPFS 中（OPFS 不可用时使用 IndexedDB）。数据磁盘按块存储，因此占用的配额取决于客户机写入的内容，而不是 `dataSize`（`bootPod` 中默认为 2 GiB；新格式化的磁盘约占 20 MiB，[`docs/design/storage.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/storage.md)）。请申请持久化存储（`navigator.storage.persist()`），以免浏览器将其清除。

iOS 在每次页面加载、第一个 pod 打开其卷时付出一次性开销：在 iOS 18.6 和 26.0 模拟器上，页面加载后 WebKit 最初的同步访问句柄操作耗时 0.3–0.55 秒，与源的 OPFS 中有多少文件无关（没有，或数百个），但在源的第一次页面加载中不会这样；Mac 上的 Safari 只需几毫秒，Linux 上的 Playwright WebKit 约一秒，同样与 0 个或 1000 个文件无关。请把 `engine.fs` 作为工厂函数传入（`fs: () => fsWorker(url, spec)`，或在执行源中以数据形式传入），而不是在 `Pod.boot` 之前就 await 的附件：这样引擎会在 FS Worker 打开卷的同时启动，启动快照也会在引擎启动的同时导入。

## WebKit 中的配额

**WebKit 对每个通过同步访问句柄写入的文件以 1 MiB 为单位计算配额**，并且在页面关闭之前不会归还；它给跨源 frame（例如[执行源](/zh-cn/docs/guides/execution-origin/)）的配额只有顶层源的十分之一。FS Worker 会尽可能规避这两点。详细说明和测量数据见[执行源](/zh-cn/docs/guides/execution-origin/#执行源中的存储)。

## 清除存储

pod 的数据保存在源的存储中：清除站点数据（或浏览器将其逐出）会删除它的 pod。站点存储处于不一致状态时（例如 Safari 中该站点的网站数据只被删除了一部分），存储可能停止响应：此时 FS Worker 会给第一次调用 10 秒，然后在当前标签页中以内存方式打开 pod，并给出警告，提示清除站点数据（`pod.backend.storage` 为 `{ data: "stalled", workspace: "stalled" }`；不会保留任何内容）；之后停止响应的调用会以 `EIO` 失败。
