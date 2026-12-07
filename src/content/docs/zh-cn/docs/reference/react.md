---
title: "@webpodjs/react"
description: "@webpodjs/react 的 API 参考：PodProvider、PodTerminal、PodPreview 和 PodFileTree 的属性，以及 usePod、useProcess 和 waitForPort。"
sidebar:
  order: 2
---

```ts
import { PodProvider, usePod, PodTerminal, PodPreview, PodFileTree, useProcess, waitForPort, PREVIEW_SANDBOX } from "@webpodjs/react";
```

对等依赖：`react`、`@webpodjs/sdk`，以及 `<PodTerminal>` 所需的 `@xterm/xterm`（导入一次 `@xterm/xterm/css/xterm.css`）。带示例的指南：[React](/zh-cn/docs/guides/react/)。

## `<PodProvider>`

| 属性 | 类型 | |
|---|---|---|
| `boot` | `() => Promise<Pod>` | 启动 pod，每次挂载一次；卸载时释放 pod |
| `preview` | `ExposeOptions` | `<PodPreview>` 使用的 `pod.net.expose` 选项（`virtual:webpod` 的 `preview`） |
| `fallback` | `ReactNode` | pod 就绪前代替子组件渲染 |
| `error` | `(error: Error) => ReactNode` | 启动失败时渲染 |
| `children` | `ReactNode` | |

## `usePod()`

`usePod(): PodState`

```ts
interface PodState {
  pod: Pod | null;
  status: "booting" | "ready" | "error";
  error: Error | null;
  preview?: ExposeOptions;
}
```

## `<PodTerminal>`

| 属性 | 类型 | 默认值 | |
|---|---|---|---|
| `command` | `string` | `"sh"` | 在 PTY 上运行的程序 |
| `args` | `string[]` | `[]` | |
| `cwd` | `string` | | |
| `env` | `Record<string, string>` | | |
| `options` | `ITerminalOptions` | | xterm.js 选项（主题、字体等） |
| `onExit` | `(status: ExitStatus) => void` | | |
| `className`、`style` | | | 容器的样式；终端会适应容器大小 |

## `<PodPreview>`

| 属性 | 类型 | 默认值 | |
|---|---|---|---|
| `port` | `number` | （必填） | 要显示的 Web 服务器的客户机端口 |
| `path` | `string` | `""` | 预览根路径下的路径，例如 `"docs/"` |
| `waitForPort` | `boolean` | `true` | 加载前等待端口开始接受连接 |
| `timeout` | `number` | 120000 | 最长等待时间，毫秒 |
| `options` | `ExposeOptions` | provider 的 `preview` | `pod.net.expose` 选项（`relay`、`startRetry` 等） |
| `fallback` | `ReactNode` | | 等待端口时显示 |
| `reloadKey` | `unknown` | | 值变化时重新加载 frame |
| `onReady` | `(url: string) => void` | | 以预览的 URL 调用 |
| `title`、`className`、`style` | | | iframe 的属性 |

`PREVIEW_SANDBOX` 是预览源上预览所用的 `sandbox` 属性：`allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads`（不允许顶层导航）。

## `<PodFileTree>`

| 属性 | 类型 | |
|---|---|---|
| `root` | `string` | 要显示的目录（必填） |
| `onSelect` | `(path: string) => void` | 以被点击文件的绝对路径调用 |
| `selected` | `string` | 高亮的路径 |
| `filter` | `(entry: DirEntry, path: string) => boolean` | 要保留的条目（默认：全部） |
| `className`、`style` | | |

目录树按需加载各级目录，并通过 `pod.fs.watch` 保持最新。

## `useProcess()`

`useProcess(command: string | null, args?: string[], options?: SpawnOptions & { maxOutput?: number }, deps?: unknown[]): ProcessState`

在组件挂载期间于 pod 中运行 `command`，当 `command`、`args` 或 `deps` 变化时重新运行；`null` 表示不运行。卸载时向进程发送 `SIGTERM`。

```ts
interface ProcessState {
  output: string;            // 目前为止的 stdout 和 stderr，最后 maxOutput（默认 100 000）个字符
  running: boolean;
  exit: ExitStatus | null;
  error: Error | null;
  kill: (signal?: Signal) => void; // 默认 SIGTERM
}
```

## `waitForPort()`

`waitForPort(pod: Pod, port: number, options?: { timeout?: number; interval?: number; signal?: AbortSignal }): Promise<void>`

客户机端口开始接受 TCP 连接时 resolve。`timeout`（默认 120000 毫秒）超时后以 `code` 为 `ETIMEDOUT` 的错误 reject；`interval`（默认 500 毫秒）是两次尝试之间的间隔。
