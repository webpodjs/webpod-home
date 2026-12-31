---
title: Booting a pod
description: Install the packages and assets, boot a pod with the Vite plugin or the SDK, and configure memory, storage, boot snapshots and isolation.
sidebar:
  order: 1
---

## What a pod needs

A WebPod app is made of three parts that must come from the **same release**:

1. **npm packages**: `@webpodjs/sdk`, `@webpodjs/fs-worker`, `@webpodjs/net-worker`, and optionally `@webpodjs/vite-plugin`, `@webpodjs/react` and `@webpodjs/host-exec`.
2. **The emulation engine**: `webpod-engine-qemu-wasm-<version>.tar.zst` from webpodjs/webpod's release (GPL-2.0, distributed separately).
3. **Container images**: the built-in images (`base`, `node`, `node-fast`, `python`) from webpodjs/webpod-images' release of the same version, or images of your own built with `webpod-build` ([Images](/docs/guides/images/)).

A released image includes a boot snapshot bound to that release's engine build, so a pod's boots resume in a few seconds instead of a cold Linux boot of about 20 s; with another engine build it boots cold. Where to download everything: [Quick start](/docs/start/quickstart/) and [Deploying](/docs/guides/deployment/#release-assets).

## With the Vite plugin

`@webpodjs/vite-plugin` sends the cross-origin isolation headers, serves the engine, the Workers and the images, and gives the app a `bootPod()` that wires them together:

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
import { bootPod } from "virtual:webpod"; // types: /// <reference types="@webpodjs/vite-plugin/client" />

const pod = await bootPod({
  image: "node",     // a name from the plugin's images (default: the first)
  id: "my-project",  // the pod's persistent storage: the same id after a reload is the same pod
});
```

`bootPod` creates the FS Worker on the image, the net Worker and the engine, registers the preview service worker, resumes the image's boot snapshot on a new pod and calls `Pod.boot`. Its options:

| Option | Default | |
|---|---|---|
| `image` | the first image | an image name from the plugin's `images` |
| `id` | `"webpod"` | names the pod's persistent data disk and workspace (OPFS) |
| `memory` | the boot snapshot's, else `"1GiB"` | guest RAM, e.g. `"512MiB"`, `"2GiB"` or bytes |
| `cpus` | the boot snapshot's, else 1 | vCPUs; more than 1 requires cross-origin isolation |
| `dataSize` | 2 GiB | data disk size in bytes; the quota used follows what the guest writes |
| `cmdline` | the boot snapshot's | extra kernel arguments |
| `boot` | the image's boot snapshot | a boot snapshot URL (or several: variants of other guest RAMs, below), or `false` for a cold boot |
| `bootSnapshotResume` | `"first"` | `"always"`: every boot resumes on the snapshot's data disk again (below) |
| `workspace` | `true` | the shared `/workspace`; `false` for none |
| `network` | guest networking on | `NetworkOptions` ([Networking](/docs/guides/networking/)), or `false` for none |
| `fs` | | extra FS Worker init fields, e.g. `{ restore: "snapshot-name" }` |
| `hostExec` | off | host processes ([Host processes](/docs/guides/host-exec/)) |
| `tools` | the image's | tool packages the pod gets launchers for ([Tool packages](/docs/guides/tools/)) |
| `executionOrigin` | the plugin's | `false` boots in this page even when the plugin has an execution origin |
| `waitFor` | `"guest"` | `"host"` or `"workspace"`: resolve before the guest is up (below) |
| `ephemeral` | | `true` or `{ maxBytes?, cache? }`: keep nothing of the pod ([Files and snapshots](/docs/guides/files/#ephemeral-pods)) |
| `onLog`, `onConsole` | warnings to the console | the engine's, the FS and net Workers' and host-exec's logs (`hostExec.onLog` takes host-exec's instead); the guest console's bytes from the first one |

The plugin's own options are in the [Vite plugin reference](/docs/reference/vite-plugin/).

## With the SDK directly

A built-in image by name (`base`, `node`, `node-fast`, `python`) needs nothing served by the app (0.8.2 on): the pod runs in the SDK's execution origin (`Pod.defaultExecutionOrigin`, webpodexec.top), which has the engine, the Workers and the images of the SDK's version, and boots the image there with its boot snapshot, as `bootPod` does:

```ts
import { Pod } from "@webpodjs/sdk";

const pod = await Pod.boot({ image: "node-fast", persist: "my-workspace" });
await pod.exec("git", ["--version"]);
```

Options the app gives win over the image's (`memory`, `engine.bootSnapshot`, `engine.fs`'s `init` fields, `tools`, ...), and `executionOrigin` names an execution origin of your own ([Execution origin](/docs/guides/execution-origin/)).

To run the pod in the app's page, serve the engine, the Workers and the image yourself and pass them to `Pod.boot`:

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

- `engine.fs` as a **factory** (`() => fsWorker(...)`) lets the engine start while the FS Worker opens its volumes, and lets a failed boot snapshot fall back to a cold boot with a fresh FS Worker. `bootSnapshot` requires it.
- `engine.net` attaches the net Worker: guest networking, previews and `pod.fetch`. Without it the pod has no network.
- `workspace: {}` gives the pod the shared `/workspace`. The built-in images' boot snapshots were taken with it.

All of `Pod.boot`'s options are in the [SDK reference](/docs/reference/sdk/#bootoptions).

## Before the guest is up

`Pod.boot` resolves once the guest is up. With `waitFor: "host"` it resolves as soon as the pod's own side is ready (the FS Worker with the workspace, the net Worker, host processes), while the engine boots on, so an editor can show the file tree and start host processes (`node`, `npm`, a Node extension host) before Linux has booted:

```js
const pod = await bootPod({ image: "node-fast", hostExec: { node: true }, waitFor: "host" });
pod.guestState; // "booting"
await pod.fs.readdir("/workspace"); // now: the FS Worker's
const server = pod.spawn("node", ["server.js"], { cwd: "/workspace/app" }); // now: a host process
const git = pod.exec("git", ["status"]); // waits for the guest, then runs there
await pod.ready.guest; // the guest is up: pod.guestState is "ready"
```

Until the guest is up, what needs it waits for it: `pod.fs` outside the workspace, processes that run in the guest (any command but node, npm and npx, and a wpm tool's, which the image's listing of its `PATH` routes to the host: [Host processes](/docs/guides/host-exec/#before-the-guest-is-up), "Before the guest is up"; a `pty`), snapshots. A connection to a port only the guest could serve is refused (`ECONNREFUSED`). If the guest does not come up, `pod.ready.guest` rejects with the error `Pod.boot` would have rejected with, `pod.guestState` is `"failed"`, every call that needs the guest rejects with the same error, and the workspace and host processes go on until `pod.dispose()`. A waiting call has no timeout of its own: race `pod.ready.guest` against one if you need it. Details: [design/staged-boot.md](https://github.com/webpodjs/webpod/blob/main/docs/design/staged-boot.md).

**The workspace first** (`waitFor: "workspace"`): `Pod.boot` resolves once the FS Worker serves the workspace (and `$HOME` and `/tmp`, when it serves them), before the net Worker and host processes. On a slow network the editor's file tree then shows up sooner, because the net Worker's download no longer shares the link with the FS Worker's: about 1.4 s sooner at 10 Mbit/s and 6 s sooner at 2 Mbit/s, while host processes come about as late as with `"host"`. `pod.fs` on the workspace works at once, `watch` included. Processes, `pod.net` and `pod.tools` wait for `pod.ready.host`, and `pod.hostExec.status.node` is `"starting"` until then. A process spawned meanwhile starts once the host stage is done; its `runner` is `undefined` until then.

```js
const pod = await bootPod({ image: "node-fast", hostExec: { node: true }, waitFor: "workspace" });
await pod.fs.readdir("/workspace"); // now
pod.hostExec.status.node; // "starting"
await pod.ready.host; // host processes, pod.net: as after waitFor "host"
```

If the host stage fails (the net Worker does not start), `pod.ready.host` rejects with its error. So do the processes and connections waiting for it, and `pod.ready.guest`. The workspace goes on, so an app can say "terminal unavailable" and keep its editor. An execution origin from before 0.5 cannot boot this way: `Pod.boot` rejects at once with `UNSUPPORTED` (its message starts `UNSUPPORTED: waitFor "workspace":`), and `waitFor: "host"` boots there.

## Cross-origin isolation

The engine needs `SharedArrayBuffer`, so the page must be cross-origin isolated:

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

The Vite plugin sends them under `vite dev` and `vite preview`; for production hosts see [Deploying](/docs/guides/deployment/#headers). Check in the console: `crossOriginIsolated === true`.

`Pod.boot({ isolation })` decides what happens without it: `"auto"` (default) boots in `noiso` mode, `"require"` fails with `UNSUPPORTED`. `pod.mode` tells which one a pod got. A real engine requires isolation.

For hosts that cannot send headers (GitHub Pages), the SDK's service worker adds them:

```js
import { ensureCrossOriginIsolation } from "@webpodjs/sdk";

const result = await ensureCrossOriginIsolation({ serviceWorkerUrl: "/coi-serviceworker.js" });
// { isolated: true, via: "headers" | "service-worker" } or { isolated: false, reason }
```

It registers `coi-serviceworker.js` (from `@webpodjs/sdk/dist`, served from the page's origin), reloads the page once, and resolves. Only one service worker can control a scope: when previews run on the app's origin, register `coi-serviceworker.js?preview` instead of two workers.

## Feature detection

`detectFeatures()` reports what the browser can do before you boot:

```js
import { detectFeatures } from "@webpodjs/sdk";

const f = await detectFeatures();
// { secureContext, crossOriginIsolated, sharedArrayBuffer, atomicsWaitAsync, wasmThreads, memory64,
//   jspi, serviceWorker, opfs, opfsSyncAccessHandle, webLocks, compressionStreams }
```

`opfs` and `opfsSyncAccessHandle` are probed (a file is created), not only looked up.

## Boot snapshots

When the FS Worker reports a data disk that was never written (a new pod), the SDK imports the boot snapshot (only the chunks it lacks), restores the data disk from it and resumes the engine from it. A later boot resumes it too, on the pod's own data disk (0.5's snapshots are taken before the data disk is mounted). If anything does not match (the engine build, memory, kernel command line, devices or image), the pod boots cold. Memory, vCPUs and the kernel command line left to their defaults come from the snapshot's `boot.json` on every boot of the pod, so the machine matches it.

On phones and tablets the pod takes the image's boot snapshot of less guest RAM when the image has one (webpod-images' `node-fast` and `node`: `boot-384m/`, 384 MiB instead of 1 GiB; the guest's memory is most of a pod's, and a page there has little): the SDK chooses among `bootSnapshot`'s URLs, the one of `memory` when the app gives it. The Vite plugin serves an image's variants (`boot-<ram>/`) and `bootPod` passes them all.

A later boot resumes from the snapshot in the pod's storage. A pod that does not have it there yet (its first boot after an update of the image) boots cold from the image it has cached, and fetches the snapshot in the background for its next boot. The data disk must have the snapshot's size (2 GiB, `bootPod`'s default); with another size the pod boots cold. The snapshots of 0.4's images and earlier were taken with the data disk mounted: only a pod's first boot resumes them. With `bootSnapshotResume: "always"` (`bootPod`'s, or `engine.bootSnapshotResume`) every boot resumes on the snapshot's data disk again: **what the guest changed in its root file system outside the shares (`/workspace`, `$HOME`, `/tmp`) is discarded at each boot** (`apk add`, `npm i -g`, files elsewhere). It needs a workspace without `localPaths` (as host processes have it); with some, a 0.5 snapshot resumes on the pod's data disk as it is, an older one boots cold.

Make one for an image of your own with `webpod-build snapshot` ([Images](/docs/guides/images/#boot-snapshots)).

## How long a boot takes

- The engine's download (its wasm and guest package, about 29 MB) and a boot snapshot's import (27 MB for the node image) happen once, then come from the browser's cache and OPFS.
- With a boot snapshot, a new pod is ready in a few seconds; a cold boot of Linux takes about 20 s.
- To start the engine earlier, e.g. on page load, pass `engine.prepared: PodHost.prepare({ manifestUrl, memoryBytes })`; a prepared engine serves one boot.
- On a slow network, serve the files over HTTP/2 or HTTP/3: the guest's downloads go at low priority and host processes' at high, so host processes start first. From 0.5 the engine's guest package and npm's tree have gzip copies and node's lib comes in parts, about 30 MB less on a first open ([Deploying](/docs/guides/deployment/#headers)).

Downloads are not timed: the engine's download fails only when it makes no progress for `engine.downloadStallMs` (default 30 s). Boot and command timeouts (`engine.engineTimeoutMs`, default 60 s; `engine.bootTimeoutMs`, default 120 s) count only the time the page is visible and its main thread free: neither a hidden page nor a long task of the app's counts ([Execution origin](/docs/guides/execution-origin/), "A busy main thread"). A boot that fails says how far it got, e.g. `guest agent did not say hello (its last step: console: webpod: formatting /dev/vdb, at 12.3 s)`.

## Sharing a pod with another page

A page can let another page drive the pod it booted: the same processes, guest, workspace and ports, not a second pod. An editor in an iframe of the page, or in a window the page opens, then works on the page's pod. `pod.share({ allow })` returns a share whose `port` you hand to that page with `window.postMessage`; there `Pod.attach(port)` gives a `Pod` like any other. The attaching page boots nothing, holds none of the pod's storage and needs no cross-origin isolation.

`allow` lists what the other page may do; nothing else is shared, and anything else fails with `EACCES`. This is checked where the pod runs:

| `allow` | |
|---|---|
| `fs` | `true`: `pod.fs`; `"read"`: only its reads and `watch` |
| `spawn` | `pod.spawn` and `pod.exec` (host processes, terminals, `ipc`); `kill` and `resize` only of the processes that page started |
| `net` | `pod.fetch`, `pod.net.connect`, `expose`, `webSocket` |
| `console`, `hostExec`, `attachGuest`, `snapshots` | the guest's console; `hostExec.enabled` and `addTree`; `attachGuest()`; snapshots |

The pod's config and state, `hostExec.status` and its events, and its listening ports are always seen. Disposing the pod and deleting its storage are never shared: an attached pod's `dispose()` detaches. The port is the capability. Post it to the window you mean, with that page's origin as `targetOrigin`.

One share is for one page; share again for each other page. When that page goes away (it disposes its pod, closes, navigates, crashes, or goes into the back/forward cache), the processes it started get `SIGHUP`, as when a terminal closes (`onDetach: "kill"` sends `SIGKILL`, `"keep"` leaves them running). `share.revoke()` ends a share, and disposing the pod ends all of its shares. The attached pod's calls then fail with `DISPOSED`.

An iframe of this page:

```ts
const share = pod.share({ allow: { fs: true, spawn: true, net: true } });
share.on("detach", () => console.log("the editor went"));
iframe.contentWindow!.postMessage({ type: "webpod-pod" }, "https://code.example.com", [share.port]);

// in the iframe (https://code.example.com):
addEventListener("message", async (e) => {
  if (e.source !== parent || e.origin !== "https://app.example.com" || e.data?.type !== "webpod-pod") return;
  const pod = await Pod.attach(e.ports[0]);
  await pod.exec("npm", ["test"], { cwd: "/workspace/app" });
});
```

A window this page opens (WebDSH's "Open in WebCode"): a port posted to a window before it has loaded is lost, so the window says hello first, then gets the port:

```ts
// the page that shares (https://app.example.com)
const editor = "https://code.example.com";
const win = window.open(`${editor}/?attach=1`, "_blank");
addEventListener("message", function onHello(e) {
  if (e.source !== win || e.origin !== editor || e.data?.type !== "webpod-hello") return;
  removeEventListener("message", onHello);
  const share = pod.share({ allow: { fs: true, spawn: true, net: true } });
  win!.postMessage({ type: "webpod-pod" }, editor, [share.port]);
});

// the window it opened (https://code.example.com/?attach=1)
const app = "https://app.example.com";
addEventListener("message", async function onPod(e) {
  if (e.source !== window.opener || e.origin !== app || e.data?.type !== "webpod-pod") return;
  removeEventListener("message", onPod);
  const pod = await Pod.attach(e.ports[0]);
  // ...
});
window.opener?.postMessage({ type: "webpod-hello" }, app);
```

`window.opener` takes `Cross-Origin-Opener-Policy` into account. If the two pages are of different origins, neither may send `same-origin`, or the opened window gets `opener === null`. The page that shares can send `same-origin-allow-popups` or none. The window it opens does not need cross-origin isolation to attach, so it can go without `same-origin`. Chromium can isolate either page with `Document-Isolation-Policy` instead, which keeps the opener. A share's port cannot go over a `BroadcastChannel`.

A pod in an execution origin is shared by its frame, and the attached page then talks to that frame directly. A share lasts as long as the page that shares, because that frame is an iframe of it. Execution origins before 0.8.0 cannot share (`UNSUPPORTED`). Details, including the back/forward cache and `shareTabs`: [design/pod-share.md](https://github.com/webpodjs/webpod/blob/main/docs/design/pod-share.md).

## Disposing

Call `await pod.dispose()` when the pod is no longer needed: it stops the engine and resolves once the FS Worker has flushed pending writes. Further calls on the pod fail with `DISPOSED`. The pod also flushes the guest and the FS Worker when the page is hidden or goes away (`pagehide`). `pod.dispose({ deleteStorage: true })` deletes its storage too ([Files and snapshots](/docs/guides/files/#listing-and-deleting-pods)). A page that goes into the back/forward cache lets go of its pod ([Browser support and storage](/docs/guides/browser-support/#pages-in-the-backforward-cache)).

Soon after a pod's first boot from its image's boot snapshot, a dispose can take up to about 20 s. It stores the snapshot's RAM so that the pod's next boot resumes instead of booting cold. The pod also stores it by itself once it is quiet, 10–20 s after the boot, and a dispose after that is quick. If you don't want to wait, leave the dispose to finish in the background (`void pod.dispose()`). A boot of the same pod meanwhile, in the page or another tab, doesn't wait for the store: the dispose stops storing within a second and lets go of the pod, and that boot may be cold. `pod.dispose({ deleteStorage: true })` doesn't store it.

## Several pods

A page may run several pods, each with its own id. Pods with the same `network.lan` reach each other by host name ([Networking](/docs/guides/networking/#pods-talking-to-each-other)).
