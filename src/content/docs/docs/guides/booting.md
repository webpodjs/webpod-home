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

A released image includes a boot snapshot bound to that release's engine build, so a pod's first boot resumes in a few seconds instead of a cold Linux boot of about 20 s; with another engine build it boots cold. Where to download everything: [Quick start](/docs/start/quickstart/) and [Deploying](/docs/guides/deployment/#release-assets).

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
| `boot` | the image's boot snapshot | a boot snapshot URL, or `false` for a cold boot |
| `workspace` | `true` | the shared `/workspace`; `false` for none |
| `network` | guest networking on | `NetworkOptions` ([Networking](/docs/guides/networking/)), or `false` for none |
| `fs` | | extra FS Worker init fields, e.g. `{ restore: "snapshot-name" }` |
| `hostExec` | off | host processes ([Host processes](/docs/guides/host-exec/)) |
| `tools` | the image's | tool packages the pod gets launchers for ([Tool packages](/docs/guides/tools/)) |
| `executionOrigin` | the plugin's | `false` boots in this page even when the plugin has an execution origin |
| `onLog`, `onConsole` | warnings to the console | engine and Worker logs; the guest console's bytes from the first one |

The plugin's own options are in the [Vite plugin reference](/docs/reference/vite-plugin/).

## With the SDK directly

Without the plugin, serve the engine, the Workers and the image yourself and pass them to `Pod.boot`:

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

When the FS Worker reports a data disk that was never written (a new pod), the SDK imports the boot snapshot (only the chunks it lacks), restores the data disk from it and resumes the engine from it. If anything does not match (the engine build, memory, kernel command line, devices or image), the pod boots cold. Memory, vCPUs and the kernel command line left to their defaults come from the snapshot's `boot.json` on every boot of the pod, so the machine matches it.

Make one for an image of your own with `webpod-build snapshot` ([Images](/docs/guides/images/#boot-snapshots)).

## How long a boot takes

- The engine's download (its wasm and guest package, about 29 MB) and a boot snapshot's import (27 MB for the node image) happen once, then come from the browser's cache and OPFS.
- With a boot snapshot, a new pod is ready in a few seconds; a cold boot of Linux takes about 20 s.
- To start the engine earlier, e.g. on page load, pass `engine.prepared: PodHost.prepare({ manifestUrl, memoryBytes })`; a prepared engine serves one boot.

Downloads are not timed: the engine's download fails only when it makes no progress for `engine.downloadStallMs` (default 30 s). Boot and command timeouts (`engine.engineTimeoutMs`, default 60 s; `engine.bootTimeoutMs`, default 120 s) count visible time only: a hidden page does not count. A boot that fails says how far it got, e.g. `guest agent did not say hello (its last step: console: webpod: formatting /dev/vdb, at 12.3 s)`.

## Disposing

Call `await pod.dispose()` when the pod is no longer needed: it stops the engine and resolves once the FS Worker has flushed pending writes. Further calls on the pod fail with `DISPOSED`. The pod also flushes the guest and the FS Worker when the page is hidden or goes away (`pagehide`).

## Several pods

A page may run several pods, each with its own id. Pods with the same `network.lan` reach each other by host name ([Networking](/docs/guides/networking/#pods-talking-to-each-other)).
