---
title: "@webpodjs/vite-plugin"
description: API reference of @webpodjs/vite-plugin, the plugin's options and the virtual:webpod module with bootPod and its options.
sidebar:
  order: 3
---

```js
import webpod from "@webpodjs/vite-plugin";
```

A guide with examples: [Vite plugin](/docs/guides/vite-plugin/).

## Plugin options

`webpod(options: WebpodPluginOptions)`

| Option | Type | Default | |
|---|---|---|---|
| `engine` | `string` | (required) | engine build directory: `engine-manifest.json` and the files it names |
| `images` | `Record<string, string>` | | pod images by name: directories with `root.erofs` and `root.erofs.wpim` (and the optional `.wpz`, `.prefetch.json`, `boot/`) as `webpod-build` writes them |
| `path` | `string` | `"webpod"` | URL path of the assets under Vite's `base`; they are in its `v<version>/` (the installed SDK's version) |
| `fsWorker` | `string` | the installed `@webpodjs/fs-worker`'s `dist` | FS Worker build |
| `netWorker` | `string \| false` | the installed `@webpodjs/net-worker`'s `dist` | net Worker build; `false`: no guest networking |
| `isolation` | `boolean` | `true` | send COOP/COEP from the dev and preview servers |
| `copy` | `boolean \| { images?: boolean }` | `true` | copy the assets into the build output; `{ images: false }` leaves the images out |
| `devRelay` | `DevRelayOptions` | | under `vite dev`: sign tokens for a local relay |
| `previewOrigin` | `boolean \| PreviewOriginOptions` | the SDK's preview origins | previews on an origin of your own; `false`: on the app's origin |
| `executionOrigin` | `boolean \| ExecutionOriginOptions` | `true` with `hostExec` | pods in an execution origin; `false` runs host processes in the app's page |
| `hostExec` | `boolean \| { dir?, tree? }` | | host processes: serve @webpodjs/host-exec's Worker (`dir`: its build, default the installed package's `dist`) and npm's tree (`tree`: a file, served as `host-exec/tree.bin`, its URL with its content hash) |

### `DevRelayOptions`

| Option | Default | |
|---|---|---|
| `url` | `ws://127.0.0.1:8790/v1/connect` | the local relay (`webpod-relay serve --listen 127.0.0.1:8790`) |
| `secretEnv` | `WEBPOD_RELAY_SECRET` | the environment variable with the relay's secret (≥ 32 bytes) |
| `sub`, `allow`, `ttl` | `"dev"`, any, 600 | the token's claims: subject, `host:port` patterns, lifetime in seconds |

### `PreviewOriginOptions`

| Option | Default | |
|---|---|---|
| `port` | the app's port + 1 | its port under `vite dev` and `vite preview` |
| `url` | the app's host on `port` | builds: the deployed preview origin's URL (with `{id}`: an origin per preview) |
| `hosts` | | builds: the app's origins (`webpod-preview.json`, `frame-ancestors`); `["*"]` for any |
| `outDir` | `"dist-preview"` | builds: where its files go |

### `ExecutionOriginOptions`

| Option | Default | |
|---|---|---|
| `port` | the app's port + 2 | its port under `vite dev` and `vite preview`, on the other loopback name |
| `namespace` | `false` | an execution origin per embedder (0.9.0): served on `<key>.localhost` under `vite dev` and `vite preview`, its pages only to the embedder of that key; `bootPod` fills in the page's key ([Execution origin](/docs/guides/execution-origin/#an-execution-origin-per-embedder)) |
| `url` | | builds: where the deployed execution origin's `dist-exec/` is hosted, on another site than the app's (its frame: `<url>webpod/v<version>/sdk/exec-frame.html`); `{key}` in it (`"https://{key}.exec.example-sandbox.net/"`) is kept, for an execution origin per embedder |
| `hosts` | | builds: the app's origins (`webpod-exec.json`, `frame-ancestors`); `["*"]` for any |
| `outDir` | `"dist-exec"` | builds: where its files go |

## `virtual:webpod`

For types, add `/// <reference types="@webpodjs/vite-plugin/client" />` (or `"types": ["@webpodjs/vite-plugin/client"]` in `tsconfig.json`).

| Export | |
|---|---|
| `bootPod(options?)` | boots a pod of one of the plugin's images: `Promise<Pod>` |
| `preview` | options for `pod.net.expose(port, preview)` and `<PodProvider preview>` |
| `registerPreview()` | registers the preview service worker and waits until it is active (`bootPod` does it; `null` with a preview origin) |
| `images` | the plugin's images by name: `{ imageUrl, manifestUrl, boot?, bootVariants? }` (`bootVariants`: its boot snapshots of other guest RAMs) |
| `urls` | `{ engineManifest, fsWorker, netWorker, hostExec, hostExecTree, serviceWorker }` |
| `base` | the assets' URL prefix, e.g. `"/webpod/v0.5.0/"` |
| `devRelay` | `{ url, getToken }` under `vite dev` with the plugin's `devRelay`, else `null` |
| `executionOrigin` | the URL of the execution origin's page, or `null` |

### `bootPod(options)`

| Option | Default | |
|---|---|---|
| `image` | the first image | an image name from the plugin's `images` |
| `id` | `"webpod"` | the pod id: names its persistent data disk and workspace |
| `memory` | the boot snapshot's (1 GiB), else `"1GiB"` | guest RAM |
| `cpus` | the boot snapshot's, else 1 | vCPUs |
| `dataSize` | 2 GiB | data disk size, bytes |
| `cmdline` | the boot snapshot's (`init_on_free=1`), else none | extra kernel arguments |
| `boot` | the image's `boot/` and its variants (`boot-<ram>/`) | a boot snapshot URL for a new pod, or several; `false` for none |
| `bootSnapshotResume` | `"first"` | `"always"`: every boot resumes on the snapshot's data disk again ([Booting](/docs/guides/booting/#boot-snapshots)) |
| `workspace` | `true` | the shared `/workspace`; `false` for none |
| `network` | guest networking on | `NetworkOptions`; `false` for none |
| `fs` | | extra FS Worker init fields (`restore`, `workspace`, ...) |
| `preview` | `true` | register the preview service worker before booting |
| `hostExec` | | `HostExecOptions`; the plugin's Worker and tree are filled in, and the whole `/workspace` is shared |
| `tools` | the image's `build.json` `tools` | tool packages the pod gets launchers for |
| `executionOrigin` | the plugin's | `false`: boot in this page; a URL (`https://<host>/webpod/v<version>/sdk/exec-frame.html`): boot in that deploy of the same files |
| `waitFor` | `"guest"` | `"host"`: resolve once the workspace and host processes are ready, the guest booting on (`pod.ready.guest`); `"workspace"`: once the workspace is, host processes starting on (`pod.ready.host`) |
| `ephemeral` | | `Pod.boot`'s: nothing of the pod kept; `id` then names no storage |
| `onLog`, `onConsole` | warnings and errors to the console | the engine's, the FS and net Workers' and host-exec's logs (`hostExec.onLog` takes host-exec's instead); guest console bytes |
