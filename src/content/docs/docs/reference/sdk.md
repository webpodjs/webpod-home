---
title: "@webpodjs/sdk"
description: API reference of @webpodjs/sdk, Pod.boot and its options, processes, files, networking, snapshots, tools, host processes and errors.
sidebar:
  order: 1
---

`@webpodjs/sdk` is the JavaScript API of WebPod. It is plain ES modules with no runtime dependencies.

```ts
import { Pod, fsWorker, netWorker, WebPodError } from "@webpodjs/sdk";
```

| Entry | |
|---|---|
| `@webpodjs/sdk` | everything below |
| `@webpodjs/sdk/testing` | `createMemoryBackend()`: the API without an engine, for tests |
| `dist/coi-serviceworker.js` | service worker that adds the isolation headers (`ensureCrossOriginIsolation`) |
| `dist/preview-serviceworker.js` | service worker that serves previews on the app's origin |
| `dist/preview-relay.html`, `preview-relay.js` | the files of a preview origin |
| `dist/exec-frame.html` | the page of an execution origin |

## `Pod`

### `Pod.boot(options?)`

`static boot(options?: BootOptions): Promise<Pod>`

Boots a pod and resolves once its guest agent answers (and the shared workspace is mounted), or sooner with `waitFor`. A built-in image by name without an engine of the app's (`Pod.boot({ image: "node-fast" })`, from 0.8.2) boots in the SDK's execution origin (`Pod.defaultExecutionOrigin`), with that origin's engine, Workers and copy of the image ([Booting](/docs/guides/booting/#with-the-sdk-directly)). Otherwise, without `engine` or `backend` it rejects with `ENGINE_UNAVAILABLE`. In a Vite app, `bootPod()` from `virtual:webpod` calls it for you ([Vite plugin](/docs/reference/vite-plugin/#bootpodoptions)).

### `BootOptions`

| Option | Type | Default | |
|---|---|---|---|
| `engine` | `EngineOptions` | | the engine build and its Workers (below) |
| `memory` | `string \| number` | `"512MiB"` (a boot snapshot's when left out) | guest RAM: `"256MiB"`, `"1GiB"` or bytes |
| `cpus` | `number` | 1 | vCPUs; more than 1 requires cross-origin isolation |
| `persist` | `string` | | the persistent volume's name; also keys the pod CA (stable fingerprint) |
| `image` | `string` | `"webpod/base"` | image name recorded in `pod.config`. A built-in one (`base`, `node`, `node-fast`, `python`, `webpod/<name>`) in an execution origin, without `engine.fs`, boots that origin's copy of the image (0.8.2) |
| `isolation` | `"auto" \| "require"` | `"auto"` | `"require"` fails with `NOT_ISOLATED` without cross-origin isolation (`UNSUPPORTED` before 0.6.0) |
| `network` | `NetworkOptions` | | guest networking; needs `engine.net` |
| `hostExec` | `HostExecOptions` | off | host processes (experimental) |
| `executionOrigin` | `string \| false` | none; `Pod.defaultExecutionOrigin` with `hostExec.node` | URL of `exec-frame.html` on another site: the pod runs in a hidden iframe there. `{key}` as the first label of its host name (`NAMESPACED_EXECUTION_ORIGIN`, 0.9.0) is the booting page's key: an execution origin of that page's own ([Execution origin](/docs/guides/execution-origin/#an-execution-origin-per-embedder)). `false`: in this page |
| `tools` | `ToolLock[]` | | tool packages the pod gets launchers for, downloaded on first use |
| `outputBuffer` | `number` | 1 MiB | default `SpawnOptions.outputBuffer` of the pod's processes |
| `waitFor` | `"workspace" \| "host" \| "guest"` | `"guest"` | when `Pod.boot` resolves: once the FS Worker serves the workspace, once host processes are ready, or once the guest is up ([Booting](/docs/guides/booting/#before-the-guest-is-up)) |
| `ephemeral` | `boolean \| { maxBytes?, cache? }` | | keep nothing of the pod in the origin's storage ([Files and snapshots](/docs/guides/files/#ephemeral-pods)); needs `engine.fs` as data or with `ephemeral` in its init; not with `persist` |
| `guest` | `boolean \| "on-demand"` | `true` | `false`: a host-only pod, without an engine or a guest: host processes on the workspace and the host shares (needs `hostExec.node` and `engine.fs` without an image). `"on-demand"` (0.6.0): a host-only pod that takes a full pod's options, until `pod.attachGuest()` boots its guest into it |
| `backend` | `PodBackend \| (config) => PodBackend` | | a custom backend instead of the engine |

### `EngineOptions`

| Option | Default | |
|---|---|---|
| `manifestUrl` | (required) | URL of the engine build's `engine-manifest.json` |
| `fs` | | the FS Worker: `() => fsWorker(url, init)` (a factory: the engine starts while it opens its volumes, and a failed boot snapshot can fall back to a cold boot), or an awaited attachment |
| `net` | | the net Worker: `netWorker(url, options?)`; also gives previews and `pod.fetch` |
| `bootSnapshot` | | URL of a published boot snapshot (`<image>/boot/`), resumed by a new pod, or several: an image's variants of other guest RAMs (`boot-384m/`), of which the one of `memory` is taken, else on a phone or tablet the one of the least memory; needs `fs` as a factory |
| `bootSnapshotResume` | `"first"` | `"always"`: every boot resumes the boot snapshot on its data disk again, which discards what the guest changed outside the shares (by default a later boot resumes a 0.5 snapshot on the pod's own disk) |
| `snapshot`, `snapshotFallback` | | resume a memory snapshot (`pod.backend.snapshotMemory(name)`); falls back to a cold boot unless `snapshotFallback: false` |
| `cmdline` | a boot snapshot's | extra kernel command line |
| `freezePaths` | `["/data"]` | file systems frozen around a disk snapshot |
| `caCertificate` | the net Worker's pod CA | CA certificate (PEM) installed in the guest's trust stores |
| `onLog(level, text)` | warnings to the console | engine and Worker logs |
| `onConsole(bytes)` | | the guest console's bytes from the first one |
| `engineTimeoutMs` | 60000 | until the engine reports its channels (visible time with the main thread free, after the engine's download) |
| `bootTimeoutMs` | 120000 | from the channels to the agent's hello (waits on while downloads make progress) |
| `downloadStallMs` | 30000 | a download the boot waits for may go this long without progress |
| `agentRestarts` | 3 | agent restarts within a minute that the pod goes on after |
| `tbSize` | 256, 128 on phones, tablets and devices with ≤ 4 GB | the TCG translation buffer, MiB |
| `prepare` | `true` | start the engine while the FS Worker opens its volumes |
| `prepared` | | an engine started ahead with `PodHost.prepare({ manifestUrl, memoryBytes })` |
| `pumps` | `"worker"` | where the console, agent and QMP rings are pumped (`"main"`: the page's thread) |
| `mounts` | | subtrees of `pod.fs` served by other `PodFs` implementations |
| `blocks` | | extra block devices |

With `executionOrigin`, `engine.fs` and `engine.net` are given as data, `{ url, init, options }` and `{ url, options }`, and only `onLog`, `onConsole`, the Workers' `options.onLog` and `network.relay.getToken` may be functions ([Execution origin](/docs/guides/execution-origin/)).

### `fsWorker(url, init, options?)` and `netWorker(url, options?)`

`fsWorker` starts the FS Worker (`@webpodjs/fs-worker`'s `dist/worker.js`) and resolves with its attachment. The main `init` fields:

| Field | |
|---|---|
| `podId` | the pod's storage name in OPFS |
| `imageUrl`, `manifestUrl` | the image's `root.erofs` and `root.erofs.wpim` (`.wpz` and `.prefetch.json` next to it are found by name); `imageUrl: null`: no disks, for a host-only pod |
| `dataSize` | data disk size in bytes |
| `workspace` | `{}` for the shared `/workspace` (`mountPoint`, `localPaths` (default `["node_modules"]`), `packs`), or `false` |
| `restore` | a snapshot to restore before serving |
| `shares` | host shares (`["webpod-home", "webpod-tmp"]` for `node-fast`; `webpod-trees` for host processes' read-only trees in the guest, with an image built with it) |
| `ephemeral` | `true` or `{ maxBytes?, cache? }`: the disks, the workspace and the shares in memory (`Pod.boot({ ephemeral })` adds it when `engine.fs` is given as data) |
| `dataBackend` | `"auto"` (default), `"opfs"`, `"idb"` or `"memory"` |

The full list is in [`packages/fs-worker/README.md`](https://github.com/webpodjs/webpod/blob/main/packages/fs-worker/README.md). `netWorker` returns the net Worker's attachment (`@webpodjs/net-worker`'s `dist/worker.js`); its options are `network`, `onLog` and `caKey` ([`packages/net-worker/README.md`](https://github.com/webpodjs/webpod/blob/main/packages/net-worker/README.md)).

### Static properties

| | |
|---|---|
| `Pod.listStorage(options?)` | the pods that have storage in this origin: `Promise<{ id, inUse, bytes? }[]>`. `executionOrigin`: those of a pod's execution origin (as its `Pod.boot`'s); `sizes: true` adds `bytes` |
| `Pod.deleteStorage(id, options?)` | deletes a pod's data disk, snapshots, workspace, home share, pod CA and IndexedDB stores: `Promise<{ removed: string[] }>`; `EBUSY` while it is in use unless `wait: true` (`signal` gives up); `executionOrigin`, `caKey` ([Files and snapshots](/docs/guides/files/#listing-and-deleting-pods)) |
| `Pod.listSharedStorage(options?)` | what the origin's pods share, which `listStorage` does not count (0.6.0): `Promise<{ tools, imageChunks?, snapshotChunks? }>`, `tools` the tool packages kept once for every pod (`{ name, version, integrity, bytes, lastUsed, inUse }`); `sizes: true` adds the image and snapshot caches' bytes; `executionOrigin` as above |
| `Pod.deleteSharedStorage({ tools, executionOrigin? })` | deletes tool packages (`tools: true`, or their integrities), but those in use: `Promise<{ removed, inUse }>`; a pod whose package went downloads it again at its next use |
| `Pod.allowSameSiteExecutionOrigin` | `false` (default): an execution origin on the app's site is refused; `true` allows one, with a warning: its code gets the app's SameSite cookies ([Execution origin](/docs/guides/execution-origin/#hosting-it)) |
| `Pod.defaultExecutionOrigin` | where pods with `hostExec.node` and no `executionOrigin` run: `DEFAULT_EXECUTION_ORIGIN`, `https://webpodexec.top/webpod/v<VERSION>/sdk/exec-frame.html`. Set it to your own, or `false` for the page |
| `Pod.attach(port, options?)` | the pod another page shares on `port` (its `pod.share()`'s, handed over with `window.postMessage`), driven from this page (0.8.0): `Promise<Pod>`, with what the share's `allow` gives (the rest `EACCES`); this page boots nothing, holds none of the pod's storage and needs no cross-origin isolation. `timeoutMs` (default 10 s) for an answer; its `dispose()` detaches ([Booting a pod](/docs/guides/booting/#sharing-a-pod-with-another-page)) |
| `Pod.defaultPreviewRelay` | where `pod.net.expose` shows previews without a `relay`: `DEFAULT_PREVIEW_RELAY`, `https://{id}.webpodsandbox.top/v<VERSION>/preview-relay.html`. Set it to your own, or `false` for the app's origin |

Unreleased builds of the SDK (`VERSION` `0.0.0`) default previews to the app's origin.

### Instance members

| Member | |
|---|---|
| `pod.id` | a random id of this pod, used in preview URLs |
| `pod.config` | `{ image, memoryBytes, cpus, persist, mode }` |
| `pod.mode` | `"iso"` (cross-origin isolated) or `"noiso"` |
| `pod.ready` | `{ workspace, host, guest }`: promises of the boot's stages, for a pod booted with `waitFor` (`guest` rejects with why the guest did not come up) |
| `pod.guestState` | `"booting"`, `"ready"`, `"failed"` or `"none"` (a host-only pod) |
| `pod.attachGuest()` | a pod booted with `guest: "on-demand"`: boots its guest into it, its host processes running on; resolves once it is up, rejects with why it did not (a later call boots it again) (0.6.0) |
| `pod.spawn(command, args?, options?)` | starts a process: `PodProcess` |
| `pod.exec(command, args?, options?)` | runs a process to completion: `Promise<ExecResult>` |
| `pod.fs` | the guest file system: `PodFs` |
| `pod.net.expose(port, options?)` | a URL showing a guest port, for an iframe |
| `pod.net.unexpose(port)` | withdraws that port's preview: its URL answers 503 until `expose` serves it again |
| `pod.net.on("listen" \| "close", listener)`, `pod.net.listening()` | the pod's listening TCP ports, `{ port, address, runner, pid, command?, inspector? }` (`inspector: true`: a host process's inspector port, 0.6.0): a new `listen` listener first gets the open ones ([Previews](/docs/guides/previews/#listening-ports)) |
| `pod.net.connect(port)` | a raw TCP connection to a guest port: `{ readable, writable, abort() }`; `ECONNREFUSED` if nothing listens |
| `pod.fetch(input, init?)` | `fetch()` against a server in the pod (`http://localhost:PORT/...`), with the pod's cookies (0.7.0); redirects are not followed |
| `pod.net.webSocket(url, protocols?, options?)` | a WebSocket to a server in the pod (`ws://localhost:PORT/path`), with the browser's `WebSocket` API and the pod's cookies; `options.headers`: more handshake headers (0.7.0; [Previews](/docs/guides/previews/#websockets-and-cookies)) |
| `pod.net.cookies` | the pod's cookie jar: the cookies its servers set in answers to `pod.fetch` and `pod.net.webSocket`, sent back as a browser would (by host and port, path, expiry), for as long as the `Pod` object lives; `clear(url?)` forgets them (0.7.0) |
| `pod.snapshot(name, meta?)` | takes a disk snapshot: `Promise<SnapshotInfo>` |
| `pod.snapshots` | `PodSnapshots` |
| `pod.tools` | `PodTools` (wpm) |
| `pod.hostExec` | `PodHostExec` |
| `pod.console` | the guest console: `{ readable, writable }` byte streams |
| `pod.on("agent-restart", listener)` | the guest agent started a new session; returns an unsubscribe function |
| `pod.on("guest-state", listener)` | each change of `guestState` (0.6.0) |
| `pod.on("released", listener)` | the page came back from the back/forward cache and the pod was disposed; `event.preventDefault()` keeps the page from reloading ([Browser support and storage](/docs/guides/browser-support/#pages-in-the-backforward-cache)) |
| `pod.backend` | the backend the pod runs on (an engine backend, or a `RemoteBackend` in an execution origin); its `storage.lost` is `{ since, seen }` at the boot that found the pod's storage cleared, `storage.fresh` whether every store was new ([Browser support and storage](/docs/guides/browser-support/#storage-the-browser-cleared)) |
| `pod.share({ allow, onDetach? })` | shares the pod with another page (0.8.0): `PodShare`, whose `port` goes to that page for `Pod.attach`. `allow`: `fs` (`true` or `"read"`), `spawn`, `net`, `console`, `hostExec`, `attachGuest`, `snapshots`, checked where the pod runs. One page per share; when it goes, its processes get `SIGHUP` (`onDetach`: `"hangup"`, `"kill"` or `"keep"`). `share.revoke()`, `share.state`, `share.on("attach" \| "detach")`. An execution origin before 0.8.0: `UNSUPPORTED` |
| `pod.attached` | whether this is another page's pod (`Pod.attach`) |
| `pod.disposed` | whether `dispose()` was called |
| `pod.dispose(options?)` | stops the pod; resolves once storage is flushed. Later calls fail with `DISPOSED`. `{ deleteStorage: true }`: then deletes its storage, where it ran |

## Processes

### `SpawnOptions`

| Option | |
|---|---|
| `cwd` | working directory |
| `env` | merged over the image's default environment |
| `pty` | `true` (80×24) or `{ cols, rows }`: a PTY; stderr is merged into stdout, `TERM` is `xterm-256color` unless `env` has one |
| `user` | `uid[:gid]` or `name[:group]`; default the image's user |
| `stdin` | `ReadableStream<Uint8Array> \| Uint8Array \| string`, piped in and then closed; without it `process.stdin` is writable |
| `outputBuffer` | bytes of each output stream held while nothing reads it (default 1 MiB; `Infinity` drops nothing) |
| `ipc` | `true`: an IPC channel to the process, as node's `fork()` gives its child (`process.send`, `process.on("message")`), the app's end `PodProcess.ipc`; JSON messages. Only a host node process has one: a spawn that would run elsewhere fails with `UNSUPPORTED` (0.7.0) |

### `ExecOptions`

`SpawnOptions` plus:

| Option | |
|---|---|
| `maxBuffer` | bytes of stdout, and of stderr, collected at most (default 16 MiB): past it the process is killed and `exec` rejects with `ENOBUFS` |
| `truncate` | `"tail"`: past `maxBuffer`, keep the last bytes and let the process run on |

### `PodProcess`

```ts
interface PodProcess {
  readonly pid: Promise<number>;
  readonly stdin: WritableStream<Uint8Array>;
  readonly stdout: ReadableStream<Uint8Array>;
  readonly stderr: ReadableStream<Uint8Array>; // empty with a PTY
  readonly exit: Promise<ExitStatus>;          // rejects when the process could not be started
  readonly dropped: { stdout: number; stderr: number };
  readonly runner?: "guest" | "host";
  readonly ipc?: ProcessIpc;                   // spawned with ipc: true
  kill(signal?: Signal): Promise<void>;        // default SIGTERM
  resize(size: { cols: number; rows: number }): Promise<void>;
}

interface ProcessIpc {                         // as node's ChildProcess: send(), on("message" | "disconnect")
  send(message: unknown): void;
  disconnect(): void;
  readonly connected: boolean;
  on(event: "message", listener: (message: unknown) => void): () => void;
  on(event: "disconnect", listener: () => void): () => void;
}

interface ExitStatus {interface ExitStatus { code: number | null; signal: Signal | null; dropped?: { stdout: number; stderr: number } }
interface ExecResult extends ExitStatus { stdout: string; stderr: string }

type Signal = "SIGHUP" | "SIGINT" | "SIGQUIT" | "SIGKILL" | "SIGUSR1" | "SIGUSR2" | "SIGTERM"
  | "SIGCONT" | "SIGSTOP" | "SIGTSTP" | "SIGWINCH";
```

`SIGNAL_NUMBERS` maps each signal to its number.

## Files: `PodFs`

Paths are absolute guest paths.

```ts
interface PodFs {
  readFile(path: string): Promise<Uint8Array>;
  readFile(path: string, encoding: "utf8"): Promise<string>;
  createReadStream(path: string): ReadableStream<Uint8Array>;
  writeFile(path: string, data: Uint8Array | string | ReadableStream<Uint8Array>,
            options?: { mode?: number; durable?: boolean }): Promise<void>; // durable: default true
  readdir(path: string): Promise<{ name: string; type: FileType }[]>;
  mkdir(path: string, options?: { recursive?: boolean; mode?: number }): Promise<void>;
  rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>;
  stat(path: string): Promise<Stat>;  // follows symlinks
  lstat(path: string): Promise<Stat>;
  rename(from: string, to: string): Promise<void>;
  chmod(path: string, mode: number): Promise<void>;
  symlink(target: string, path: string): Promise<void>;
  readlink(path: string): Promise<string>;
  watch(path: string, listener: (events: FsEvent[]) => void, options?: { recursive?: boolean; exclude?: string[] }): Promise<{ close(): Promise<void> }>; // batches at most every 30 ms or so
  sync?(): Promise<void>; // everything written so far on storage
}

type FileType = "file" | "dir" | "symlink" | "other";
interface Stat { type: FileType; size: number; mode: number; mtime: number } // mtime: ms since the epoch
interface FsEvent { type: "create" | "modify" | "delete" | "overflow"; path: string }
```

### `exportTar(fs, path)` and `importTar(fs, tar, path)`

`exportTar(fs: PodFs, path: string): ReadableStream<Uint8Array>` streams a tar archive of a tree; `importTar(fs: PodFs, tar: Blob | ReadableStream<Uint8Array> | Uint8Array, path: string): Promise<TarImportResult>` unpacks one (`{ files, dirs, symlinks, skipped }`). See [Files and snapshots](/docs/guides/files/#tar-import-and-export).

## Networking

### `ExposeOptions`

`pod.net.expose(port, options?)`:

| Option | Default | |
|---|---|---|
| `relay` | `Pod.defaultPreviewRelay` | URL of a preview origin's `preview-relay.html` (`{id}` in it: an origin per preview), or `false` for the app's origin |
| `startRetry` | 20 | seconds during which a navigation answered with 502, 503 or 504 is retried; `false` or 0: none |
| `serviceWorker` | `"./preview-serviceworker.js"` | with `relay: false`: the preview service worker's URL |
| `scope` | the worker's directory | with `relay: false`: its registration scope |

### `NetworkOptions`

| Option | |
|---|---|
| `mode` | `"browser"` (default): HTTP(S) through `fetch()`, WebSocket through the browser. `"none"`: no egress unless a route allows it |
| `corsProxy` | `string \| { url, token? }`: a WebPod CORS proxy, for `via: "cors-proxy"` routes |
| `relay` | `{ url, token?, getToken? }`: an L4 relay; raw TCP goes through it by default. `getToken()` is called for each connection |
| `dns` | `{ upstream? }` (default `"9.9.9.9:53"` with a relay) or `false`: DNS records other than A and AAAA through the relay |
| `routes` | `NetworkRoute[]`: first match wins, before the defaults |
| `lan` | `string \| { name, allow? }`: join a LAN with the page's other pods of that name |
| `hostname` | this pod's name on the LAN (default: the persistent volume's name, else `pod-<n>`) |
| `mtu` | link MTU (default 65520, the engine's) |

```ts
interface NetworkRoute {
  host?: string;                       // "example.com", "*.pypi.org", "10.0.0.0/8" or "*" (default)
  ports?: number | [number, number];   // one port or an inclusive range
  protocol?: "http" | "tls" | "websocket" | "tcp" | "udp";
  via: "fetch" | "websocket" | "cors-proxy" | "relay" | "deny";
  stripHeaders?: "non-safelisted";     // with via "fetch": only CORS-safelisted request headers
}
```

Defaults after your routes: the public npm and PyPI registries through `fetch` with `stripHeaders: "non-safelisted"`, HTTP and TLS through `fetch`, WebSocket through `websocket`, TCP and UDP through the relay, or denied without one. See [Networking](/docs/guides/networking/).

## Snapshots

```ts
interface PodSnapshots {
  take(name: string, meta?: Record<string, unknown>): Promise<SnapshotInfo>;
  list(): Promise<SnapshotInfo[]>;
  delete(name: string): Promise<boolean>;
  export(name: string): Promise<File>;
  import(file: Blob, name?: string): Promise<SnapshotInfo>;
}
interface SnapshotInfo { name: string; created: number; volumes: Record<string, string>; meta: Record<string, unknown> }
```

Restore a snapshot by booting with `fsWorker(url, { ...init, restore: name })` (`bootPod({ fs: { restore: name } })`). `pod.snapshots` throws `UNSUPPORTED` on a backend without an FS Worker.

## Tools: `PodTools`

`pod.tools` runs `wpm` in the pod (images `node` and `node-fast`). See [Tool packages](/docs/guides/tools/).

| Method | |
|---|---|
| `install(specs?, options?)` | installs packages (`"git"`, `"git@2.52.0-wp.1"`, or `ToolLock`s checked against their integrity); none: what the nearest `.webpod/tools.json` pins. `Promise<ToolPackage[]>` |
| `register(locks, options?)` | launchers for locked packages, downloaded on first use |
| `list()` | `Promise<ToolPackage[]>` |
| `remove(names)` | removes packages (a name, a command, or `name@version`) |
| `which(command, options?)` | what a command runs in `options.cwd`: `ToolCommand`, or `null` |

`ToolOptions`: `cwd` (default `/workspace`), `save` (pin in `.webpod/tools.json`), `force` (take commands another package has). `ToolLock` is `{ name, version, integrity, commands, low? }`; `ToolPackage` is `{ name, version, integrity, abi, commands, default, size, license?, source?, lazy? }`.

## Host processes: `HostExecOptions` and `pod.hostExec`

| Option | Default | |
|---|---|---|
| `node` | `false` | run `node`, `npm` and `npx` on the host |
| `workerUrl` | the execution origin's `host-exec/worker.js` | @webpodjs/host-exec's `dist/worker.js`; required in the page |
| `tree` | `tree.bin` next to `workerUrl` | npm's read-only tree (`webpod-npm-tree-<version>.bin`), a URL or an `ArrayBuffer`, or several, each over the ones before; without it node runs, npm does not |
| `pool`, `poolBurst` | 1, 3 | booted Workers kept ready |
| `maxProcesses` | 8 (6 on constrained devices) | host processes alive at once |
| `maxThreads` | twice `maxProcesses` | `worker_threads` alive at once |
| `memoryBudgetMB` | 2048 (768 on constrained devices) | host memory for processes that declare theirs (tool packages) |
| `env`, `uid`, `gid`, `commands`, `execPath` | | environment, identity, the commands run as host node (default `node`, `npm`, `npx`), node's path in the image |
| `workerOptions` | | the host Workers' boot options (`clientSpinUs`, default 50: how long a blocking 9P wait spins before it sleeps) |
| `defaultTools` | `true` in a pod without a guest | a host-only pod's default tool packages: coreutils' commands registered at boot, downloaded on first use (needs the home share); `false`: none (0.6.0) |
| `onLog(level, text)` | | host-exec logs (`bootPod` passes its own `onLog` when this is unset) |

`pod.hostExec`:

```ts
interface PodHostExec {
  readonly status: { node: "on" | "off" | "unavailable" | "starting"; reason?: string; runners: "node"[] };
  enabled: boolean; // false: processes started from now on run in the guest
  addTree(tree: HostTree | HostTree[], options?: { roots?: string[] }): Promise<void>; // more read-only files at "/", over the others
  on(event: "fallback", listener: (e: { pid: number | null; argv: string[]; reason: string; rerun: boolean }) => void): () => void;
  // a pod without a guest was asked for what only a guest runs (0.6.0)
  on(event: "needsguest", listener: (e: { pid: number | null; argv: string[]; reason: string }) => void): () => void;
}
```

See [Host processes](/docs/guides/host-exec/).

## Isolation and features

| Function | |
|---|---|
| `detectFeatures()` | `Promise<Features>`: `secureContext`, `crossOriginIsolated`, `sharedArrayBuffer`, `atomicsWaitAsync`, `wasmThreads`, `memory64`, `jspi`, `serviceWorker`, `opfs`, `opfsSyncAccessHandle`, `webLocks`, `compressionStreams` |
| `isolationStatus()` | whether this page is cross-origin isolated, in which browser, whether it is in a frame, and what would isolate it: `{ isolated, engine, version, embedded, frameIsolation, reason }` (0.6.0; [Deploying](/docs/guides/deployment/#without-cross-origin-isolation)) |
| `openIsolated(url?, target?)` | opens `url` (default: the page) in a window of its own, a top-level page its COOP and COEP can isolate; call it from a click; `false` when blocked (0.6.0) |
| `ensureCrossOriginIsolation({ serviceWorkerUrl, coep? })` | registers `coi-serviceworker.js` and reloads once when the page is not isolated: `{ isolated: true, via: "headers" \| "service-worker" }` or `{ isolated: false, reason }` |

## Errors: `WebPodError`

Errors are `WebPodError`s, with `name` `"WebPodError"`, a `code`, and a message that starts with the code.

```ts
try {
  await pod.fs.readFile("/nope");
} catch (e) {
  if (e instanceof WebPodError && e.code === "ENOENT") { /* ... */ }
}
```

| Code | |
|---|---|
| `ENOENT`, `EEXIST`, `ENOTDIR`, `EISDIR`, `ENOTEMPTY`, `EACCES`, `EPERM`, `EROFS`, `EXDEV`, `EBUSY`, `EIO` | file system errors, as POSIX (`EBUSY` also: `Pod.deleteStorage` of a pod in use) |
| `EINVAL` | an invalid argument or option |
| `ENOSPC` | the origin's storage is full |
| `ENOBUFS` | `pod.exec` past `maxBuffer` |
| `ECONNREFUSED`, `ECONNRESET` | `pod.net.connect`, `pod.fetch`: nothing listens, or the connection broke |
| `ABORTED` | the operation was aborted |
| `SPAWN_FAILED` | the process could not be started |
| `PROTOCOL` | an unexpected message between the SDK and the agent or a Worker |
| `ENGINE_UNAVAILABLE` | no engine configured, or the engine or the execution origin's frame does not answer |
| `UNSUPPORTED` | not available here (no backend support, an option that cannot cross to an execution origin) |
| `NOT_ISOLATED` | no cross-origin isolation where the pod would run, the page or its execution origin's frame; the message says what would isolate it (0.6.0; `UNSUPPORTED` before) |
| `DISPOSED` | the pod has been disposed |
| `AGENT_RESTARTED` | the guest agent started a new session ([Processes](/docs/guides/processes/#agent-restarts)) |

## Utilities

| Export | |
|---|---|
| `VERSION` | the SDK's version |
| `parseSize(value)` | `"1GiB"`, `"512MiB"` or a number to bytes |
| `iterate(stream)`, `withAsyncIterator(stream)` | async iteration of a `ReadableStream`, on iOS too |
| `WPM` | where the node images carry wpm |
| `NAMESPACED_EXECUTION_ORIGIN` | webpodexec.top's execution origin per embedder, `https://{key}.webpodexec.top/webpod/v<VERSION>/sdk/exec-frame.html` (0.9.0) |
| `executionKey(origin)` | an embedder's key: `Promise<string>`, the first 16 bytes of SHA-256 over its origin as 32 hex digits (0.9.0) |
| `resolveExecutionOrigin(url, origin?)` | the URL with `{key}` filled in for `origin` (default `location.origin`); a URL without `{key}` as it is: `Promise<string>` (0.9.0) |
| `createMemoryBackend()` (`@webpodjs/sdk/testing`) | an in-memory backend for tests: `Pod.boot({ backend: createMemoryBackend() })` |

### Lower-level APIs

`createEngineBackend`, `createAgentBackend` (the guest agent protocol over any byte stream), `createWorkspaceFs`, `createFsRouter`, `PodHost`, `PreparedEngine`, `DeviceWorker` and the ring classes (`RingProducer`, `RingConsumer`, `createRing`, `waitReadable`, ...) are exported for custom backends and device Workers. They are described in [`packages/sdk/README.md`](https://github.com/webpodjs/webpod/blob/main/packages/sdk/README.md) and the design documents.
