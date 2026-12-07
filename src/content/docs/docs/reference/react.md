---
title: "@webpodjs/react"
description: API reference of @webpodjs/react, the props of PodProvider, PodTerminal, PodPreview and PodFileTree, and the usePod, useProcess and waitForPort helpers.
sidebar:
  order: 2
---

```ts
import { PodProvider, usePod, PodTerminal, PodPreview, PodFileTree, useProcess, waitForPort, PREVIEW_SANDBOX } from "@webpodjs/react";
```

Peer dependencies: `react`, `@webpodjs/sdk` and, for `<PodTerminal>`, `@xterm/xterm` (import `@xterm/xterm/css/xterm.css` once). A guide with examples: [React](/docs/guides/react/).

## `<PodProvider>`

| Prop | Type | |
|---|---|---|
| `boot` | `() => Promise<Pod>` | boots the pod, once per mount; the pod is disposed of on unmount |
| `preview` | `ExposeOptions` | `pod.net.expose` options for `<PodPreview>` (`preview` from `virtual:webpod`) |
| `fallback` | `ReactNode` | rendered instead of the children until the pod is ready |
| `error` | `(error: Error) => ReactNode` | rendered when booting fails |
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

| Prop | Type | Default | |
|---|---|---|---|
| `command` | `string` | `"sh"` | program to run on a PTY |
| `args` | `string[]` | `[]` | |
| `cwd` | `string` | | |
| `env` | `Record<string, string>` | | |
| `options` | `ITerminalOptions` | | xterm.js options (theme, font, ...) |
| `onExit` | `(status: ExitStatus) => void` | | |
| `className`, `style` | | | of the container; the terminal fits it |

## `<PodPreview>`

| Prop | Type | Default | |
|---|---|---|---|
| `port` | `number` | (required) | guest port of the web server to show |
| `path` | `string` | `""` | path under the preview root, e.g. `"docs/"` |
| `waitForPort` | `boolean` | `true` | wait until the port accepts connections before loading |
| `timeout` | `number` | 120000 | wait at most this long, ms |
| `options` | `ExposeOptions` | the provider's `preview` | `pod.net.expose` options (`relay`, `startRetry`, ...) |
| `fallback` | `ReactNode` | | shown while waiting for the port |
| `reloadKey` | `unknown` | | a new value reloads the frame |
| `onReady` | `(url: string) => void` | | called with the preview's URL |
| `title`, `className`, `style` | | | of the iframe |

`PREVIEW_SANDBOX` is the `sandbox` attribute of previews on a preview origin: `allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads` (no top-level navigation).

## `<PodFileTree>`

| Prop | Type | |
|---|---|---|
| `root` | `string` | directory to show (required) |
| `onSelect` | `(path: string) => void` | called with the absolute path of a clicked file |
| `selected` | `string` | highlighted path |
| `filter` | `(entry: DirEntry, path: string) => boolean` | entries to keep (default: all) |
| `className`, `style` | | |

The tree loads directories lazily and is kept current with `pod.fs.watch`.

## `useProcess()`

`useProcess(command: string | null, args?: string[], options?: SpawnOptions & { maxOutput?: number }, deps?: unknown[]): ProcessState`

Runs `command` in the pod while the component is mounted, again when `command`, `args` or `deps` change; `null` runs nothing. Unmounting sends the process `SIGTERM`.

```ts
interface ProcessState {
  output: string;            // stdout and stderr so far, the last maxOutput (default 100 000) characters
  running: boolean;
  exit: ExitStatus | null;
  error: Error | null;
  kill: (signal?: Signal) => void; // default SIGTERM
}
```

## `waitForPort()`

`waitForPort(pod: Pod, port: number, options?: { timeout?: number; interval?: number; signal?: AbortSignal }): Promise<void>`

Resolves once the guest port accepts TCP connections. `timeout` (default 120000 ms) rejects with an error whose `code` is `ETIMEDOUT`; `interval` (default 500 ms) is the time between attempts.
