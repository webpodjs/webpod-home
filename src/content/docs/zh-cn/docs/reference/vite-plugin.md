---
title: "@webpodjs/vite-plugin"
description: "@webpodjs/vite-plugin 的 API 参考：插件选项，以及 virtual:webpod 模块中的 bootPod 和它的选项。"
sidebar:
  order: 3
---

```js
import webpod from "@webpodjs/vite-plugin";
```

带示例的指南：[Vite 插件](/zh-cn/docs/guides/vite-plugin/)。

## 插件选项

`webpod(options: WebpodPluginOptions)`

| 选项 | 类型 | 默认值 | |
|---|---|---|---|
| `engine` | `string` | （必填） | 引擎构建目录：`engine-manifest.json` 及其所列文件 |
| `images` | `Record<string, string>` | | 按名称的 pod 镜像：包含 `root.erofs` 和 `root.erofs.wpim`（以及可选的 `.wpz`、`.prefetch.json`、`boot/`）的目录，即 `webpod-build` 的输出 |
| `path` | `string` | `"webpod"` | 资源在 Vite `base` 下的 URL 路径；资源位于其中的 `v<version>/`（所安装 SDK 的版本） |
| `fsWorker` | `string` | 已安装的 `@webpodjs/fs-worker` 的 `dist` | FS Worker 构建 |
| `netWorker` | `string \| false` | 已安装的 `@webpodjs/net-worker` 的 `dist` | net Worker 构建；`false`：无客户机网络 |
| `isolation` | `boolean` | `true` | 开发服务器和预览服务器发送 COOP/COEP |
| `copy` | `boolean \| { images?: boolean }` | `true` | 把资源复制到构建输出中；`{ images: false }` 不复制镜像 |
| `devRelay` | `DevRelayOptions` | | `vite dev` 中：为本地中继签发令牌 |
| `previewOrigin` | `boolean \| PreviewOriginOptions` | SDK 的预览源 | 把预览放在你自己的源上；`false`：放在应用的源上 |
| `executionOrigin` | `boolean \| ExecutionOriginOptions` | 配置 `hostExec` 时为 `true` | 在执行源中运行 pod；`false` 让宿主进程在应用页面中运行 |
| `hostExec` | `boolean \| { dir?, tree? }` | | 宿主进程：提供 @webpodjs/host-exec 的 Worker（`dir`：其构建，默认为已安装包的 `dist`）和 npm 的目录树（`tree`：一个文件，以 `host-exec/tree.bin` 提供，URL 带有其内容哈希） |

### `DevRelayOptions`

| 选项 | 默认值 | |
|---|---|---|
| `url` | `ws://127.0.0.1:8790/v1/connect` | 本地中继（`webpod-relay serve --listen 127.0.0.1:8790`） |
| `secretEnv` | `WEBPOD_RELAY_SECRET` | 存放中继密钥（≥ 32 字节）的环境变量 |
| `sub`、`allow`、`ttl` | `"dev"`、任意、600 | 令牌的声明：主体、`host:port` 模式、有效期（秒） |

### `PreviewOriginOptions`

| 选项 | 默认值 | |
|---|---|---|
| `port` | 应用端口 + 1 | 它在 `vite dev` 和 `vite preview` 中的端口 |
| `url` | 应用主机上的 `port` | 构建：已部署预览源的 URL（带 `{id}`：每个预览一个源） |
| `hosts` | | 构建：应用的源（`webpod-preview.json`、`frame-ancestors`）；`["*"]` 表示任意 |
| `outDir` | `"dist-preview"` | 构建：它的文件输出到哪里 |

### `ExecutionOriginOptions`

| 选项 | 默认值 | |
|---|---|---|
| `port` | 应用端口 + 2 | 它在 `vite dev` 和 `vite preview` 中的端口，位于另一个回环地址名上 |
| `namespace` | `false` | 按嵌入方划分的执行源（0.9.0）：在 `vite dev` 和 `vite preview` 中以 `<key>.localhost` 提供，其页面只提供给该键对应的嵌入方；`bootPod` 会填入页面的键（[执行源](/zh-cn/docs/guides/execution-origin/#按嵌入方划分的执行源)） |
| `url` | | 构建：已部署执行源的 `dist-exec/` 的托管位置，位于与应用不同的站点上（其页面：`<url>webpod/v<version>/sdk/exec-frame.html`）；其中的 `{key}`（`"https://{key}.exec.example-sandbox.net/"`）会保留，用于按嵌入方划分的执行源 |
| `hosts` | | 构建：应用的源（`webpod-exec.json`、`frame-ancestors`）；`["*"]` 表示任意 |
| `outDir` | `"dist-exec"` | 构建：它的文件输出到哪里 |

## `virtual:webpod`

如需类型，添加 `/// <reference types="@webpodjs/vite-plugin/client" />`（或在 `tsconfig.json` 中设置 `"types": ["@webpodjs/vite-plugin/client"]`）。

| 导出 | |
|---|---|
| `bootPod(options?)` | 启动插件某个镜像的 pod：`Promise<Pod>` |
| `preview` | `pod.net.expose(port, preview)` 和 `<PodProvider preview>` 的选项 |
| `registerPreview()` | 注册预览 service worker 并等待其激活（`bootPod` 会调用它；使用预览源时为 `null`） |
| `images` | 插件中按名称的镜像：`{ imageUrl, manifestUrl, boot?, bootVariants? }`（`bootVariants`：其他客户机内存下的启动快照） |
| `urls` | `{ engineManifest, fsWorker, netWorker, hostExec, hostExecTree, serviceWorker }` |
| `base` | 资源的 URL 前缀，例如 `"/webpod/v0.5.0/"` |
| `devRelay` | `vite dev` 中配置了插件的 `devRelay` 时为 `{ url, getToken }`，否则为 `null` |
| `executionOrigin` | 执行源页面的 URL，或 `null` |

### `bootPod(options)`

| 选项 | 默认值 | |
|---|---|---|
| `image` | 第一个镜像 | 插件 `images` 中的镜像名 |
| `id` | `"webpod"` | pod id：命名其持久化数据盘和工作区 |
| `memory` | 启动快照的值（1 GiB），否则为 `"1GiB"` | 客户机内存 |
| `cpus` | 启动快照的值，否则为 1 | vCPU 数 |
| `dataSize` | 2 GiB | 数据盘大小，字节 |
| `cmdline` | 启动快照的值（`init_on_free=1`），否则无 | 额外的内核参数 |
| `boot` | 镜像的 `boot/` 及其变体（`boot-<ram>/`） | 新 pod 使用的启动快照 URL，也可以是多个；`false` 表示不使用 |
| `bootSnapshotResume` | `"first"` | `"always"`：每次启动都重新使用快照的数据盘恢复（[启动 pod](/zh-cn/docs/guides/booting/#启动快照)） |
| `workspace` | `true` | 共享的 `/workspace`；`false` 表示不使用 |
| `network` | 开启客户机网络 | `NetworkOptions`；`false` 表示无网络 |
| `fs` | | 额外的 FS Worker 初始化字段（`restore`、`workspace` 等） |
| `preview` | `true` | 启动前注册预览 service worker |
| `hostExec` | | `HostExecOptions`；会自动填入插件的 Worker 和目录树，并共享整个 `/workspace` |
| `tools` | 镜像 `build.json` 中的 `tools` | pod 获得启动器的工具包 |
| `executionOrigin` | 插件的设置 | `false`：在当前页面中启动；一个 URL（`https://<host>/webpod/v<version>/sdk/exec-frame.html`）：在相同文件的那份部署中启动 |
| `waitFor` | `"guest"` | `"host"`：工作区和宿主进程就绪后即返回，客户机继续启动（`pod.ready.guest`）；`"workspace"`：工作区就绪后即返回，宿主进程继续启动（`pod.ready.host`） |
| `ephemeral` | | 即 `Pod.boot` 的选项：不保留 pod 的任何内容；此时 `id` 不对应任何存储 |
| `onLog`、`onConsole` | 警告和错误输出到控制台 | 引擎、FS 和 net Worker 以及 host-exec 的日志（`hostExec.onLog` 会改为接收 host-exec 的日志）；客户机控制台的字节 |
