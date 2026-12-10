---
title: Execution origin
description: Run a whole pod, host processes included, in a cross-origin iframe on a site of its own, away from the app's storage and cookies.
sidebar:
  order: 12
---

`Pod.boot({ executionOrigin })` runs the pod in another place than the app's page: a hidden, cross-origin and cross-origin isolated iframe on a site of its own (the execution origin, the SDK's `exec-frame.html`). The engine, the FS and net Workers and the guest agent connection all run there: the engine and the FS Worker share memory, and memory cannot be shared across origins. The app's page keeps a `Pod` with the same API, which forwards each call over one `MessagePort` (the control channel); hot paths (9P, the disks' rings, the console and agent channels) stay inside the frame. Previews and `pod.fetch` are unchanged: the app hands their ports to the frame's net Worker.

What it buys: whatever runs in the pod's place (the SDK's Workers, host processes with the code npm installs) has the execution origin's privileges, not the app's. It cannot read the app's OPFS, IndexedDB, Cache Storage, cookies or DOM, nor reach its BroadcastChannels; the app's cookies do not go with its requests; the app accepts nothing from it but answers on the control channel. The guest may not reach the app's origin either: the frame adds a `deny` route for it after the app's own `network.routes` (route it explicitly to allow it). And the app's own CSP no longer needs `'wasm-unsafe-eval'`: no wasm is compiled in its page.

```js
const pod = await Pod.boot({
  executionOrigin: "https://exec.example-sandbox.net/sdk/exec-frame.html",
  engine: {
    // Paths on the execution origin: its own copies.
    manifestUrl: "/engine/engine-manifest.json",
    // The Workers as data (the arguments of fsWorker() and netWorker()): created there.
    fs: { url: "/fs-worker/worker.js", init: { podId: "app", imageUrl: "/images/node/root.erofs", manifestUrl: "/images/node/root.erofs.wpim", dataSize: 2 ** 31 } },
    net: { url: "/net-worker/worker.js", options: { onLog } },
    onLog,
  },
  network: { relay: { url: "wss://relay.example/v1/connect", getToken } },
});
```

- **Functions cannot cross origins.** `engine.fs` and `engine.net` are given as data (`{ url, init, options }`, `{ url, options }`; top-level boots take them too). The callbacks `engine.onLog`, `engine.onConsole`, the Workers' `options.onLog` and `network.relay.getToken` stay in the app and are called over the control channel. Any other function (`createWorker`, `loadManifest`, an `fsWorker()` attachment, `prepared`, `blocks`, `mounts`, a custom `backend`) is refused with `UNSUPPORTED` and what to pass instead.
- **URLs** are resolved in the execution origin (by its page; image URLs by the FS Worker, against its script's URL): Worker scripts must be the execution origin's (Workers are same-origin with their page). Images and boot snapshots may be on a CDN with CORS and `Cross-Origin-Resource-Policy: cross-origin`; the frame's CSP must then list them in `connect-src` (boot.json is fetched by the page, the image chunks by the FS Worker).
- `pod.backend` is a `RemoteBackend`: `config`, `agent`, `bootedFrom`, `storage`, `timeline` (`refreshTimeline()`), `snapshots`, `snapshotMemory()`, `caCertificate()`, `exited`, and `host` as a copy of what the engine was booted with (`boot`, `devices`, `manifest`): the `PodHost` itself lives in the frame.
- **One frame per `executionOrigin` URL**, shared by the pods booted with it and removed with the last one. Pods on one LAN (`network.lan`) must share it: a pod in another place than the LAN's other pods is refused (`EINVAL`).
- **A frame that stops answering** (crashed, out of memory, navigated away) fails its pods: their calls and streams reject with `ENGINE_UNAVAILABLE` after 20 s without an answer (visible time: a hidden page does not count).
- **The page going away** (reload, close): the frame gets `pagehide` too and the FS Worker flushes there, as on a top-level page.

## Host processes

Host node processes (`hostExec`, experimental) run the code npm installs, install scripts included, in browser Workers: in the app's page they would have its privileges (its OPFS and IndexedDB, same-origin requests with its cookies). So **a pod with `hostExec.node` runs in an execution origin unless `executionOrigin` says otherwise**: by default the SDK's own, `Pod.defaultExecutionOrigin` (`https://webpodexec.top/webpod/v<SDK version>/sdk/exec-frame.html`, webpodjs/webpod-exec: per SDK version its `sdk/`, `engine/`, `fs-worker/`, `net-worker/`, `host-exec/` and the built-in images under `images/<name>/`, for any app), or one of yours. `executionOrigin: false` runs them in the app's page: **only for code you trust**. Pods without `hostExec.node` are not affected.

```js
const pod = await Pod.boot({
  // No executionOrigin: Pod.defaultExecutionOrigin. URLs are relative to its page.
  engine: {
    manifestUrl: "../engine/engine-manifest.json",
    fs: { url: "../fs-worker/worker.js", init: { podId: "app", imageUrl: "../images/node/root.erofs", manifestUrl: "../images/node/root.erofs.wpim", dataSize: 2 ** 31, workspace: { localPaths: [] } } },
    net: { url: "../net-worker/worker.js" },
  },
  hostExec: { node: true, onLog },
});
```

With `node-fast`, add its host shares to `init` (`shares: ["webpod-home", "webpod-tmp"]`, its build.json's): host processes then have a writable `$HOME` and `/tmp`, which the guest mounts too (packages/fs-worker/README.md "Host shares"), and its boot snapshot resumes.

- The controller runs in the frame, next to the FS and net Workers: the host Workers and their pool, node's lib (`node-lib.json`, fetched once by the frame's page and shared, as the Workers may not fetch), the compiled wasm Modules, and the npm wasm cache in the workspace. `pod.hostExec` in the app is its proxy: `status` comes with the boot, `enabled` and the `fallback` events go over the control channel, `PodProcess.runner` is known at the spawn.
- `hostExec` crosses as data: `workerUrl`, `tree` (a URL or an `ArrayBuffer`, not a `SharedArrayBuffer`) and `sources` are resolved by the frame's page; `onLog` stays in the app; `createWorker`, `preflight` and `sources: false` are refused (`UNSUPPORTED`). The Worker defaults to the execution origin's `host-exec/worker.js`, npm's tree to its `host-exec/tree.bin` (the release's `webpod-npm-tree-<version>.bin`; without one, node runs there and npm does not).
- Their sockets go through the frame's net Worker, under its routes and the `deny` route for the app: npm reaches the registry, not the app.
- They do no TLS themselves: their HTTPS goes out through the browser's `fetch()` (the browser checks the certificate), and TLS that would cross the network as TLS bytes (a relay route) is refused. Their TLS servers (`https`, vite's `--https`) take plaintext: what connects to them comes from inside the browser (previews, `pod.fetch`, the guest, other host processes), never from the network, so the app's and the preview origin's HTTPS is what protects it. A host process's TLS to the pod's localhost is plaintext only to such a server; to any other server there (a proxy, a tunnel) it is refused ([Host processes](/docs/guides/host-exec/), "Security").
- The default execution origin of a version answers only once that version is deployed ([`docs/contributing/release.md`](https://github.com/webpodjs/webpod/blob/main/docs/contributing/release.md)): before, a boot fails with `ENGINE_UNAVAILABLE` (the frame did not answer).

## Hosting it

A static host on **another site** than the app (another registrable domain: not a subdomain, which shares the app's cookies and counts as same-site; the SDK refuses an execution origin on the app's site, and warns when it cannot tell, such as two names under `co.uk`). Its files sit in one directory per version, `webpod/v<version>/` (webpodexec.top and the vite plugin's `dist-exec/`), and the paths below are relative to that directory. It serves the SDK's `dist/` (as `sdk/`, with `exec-frame.html`), the engine, the FS and net Workers and the images, host-exec's `dist/` as a whole (as `host-exec/`: besides `worker.js` and `host-node.js`, the files the frame fetches for its Workers, `node-lib.json`, the wasm builds and host-node.js's chunks `host-node-*.js`, which `host-node-chunks.json` lists; a missing chunk is a warning naming it and its URL, and the process that needed it falls back to the guest), and `sdk/webpod-exec.json` listing the app origins that may attach (`{ "hosts": ["https://app.example.com"] }`; the frame refuses others). Headers:

| Path | Headers |
|---|---|
| everything | `Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: cross-origin` |
| `sdk/exec-frame.html` | `Content-Security-Policy: frame-ancestors <the app origins>; default-src 'self'; script-src 'self'; worker-src 'self'; connect-src 'self'` (a shared one: `connect-src 'self' https:`, below) |
| `fs-worker/*`, `net-worker/*` | `Content-Security-Policy: script-src 'self' 'wasm-unsafe-eval'` |
| `engine/*` | `Content-Security-Policy: script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'` |
| `host-exec/*` | `Content-Security-Policy: default-src 'self'; script-src 'self' blob: 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'none'` |

A release's `sdk/`, `fs-worker/`, `net-worker/` and `host-exec/` never change under their version's directory, so they can be cached for good (`Cache-Control: public, max-age=31536000, immutable`), as webpodexec.top and the vite plugin's `_headers` do. The frame reads `sdk/webpod-exec.json` with `cache: "no-store"`.

The engine's Worker needs `'unsafe-eval'`: `engine-worker.js` runs emscripten's file packager loader (`webpod-guest-load.js`) with `new Function`. Host process Workers need `'unsafe-eval'` too (node's builtins and CommonJS modules are compiled with `new Function`), and may not connect anywhere: `connect-src 'none'` blocks `fetch`, `WebSocket`, `XMLHttpRequest` and `EventSource` whatever npm's code does with them (their sockets go through the net Worker, `node-lib.json` comes from the frame's page; `blob:` for the ESM loader). The net Worker must keep `connect-src` open: the guest's requests are its `fetch()`. Give each path one CSP: a second one only narrows the first. The app's iframe gets `allow="cross-origin-isolated"` from the SDK; the app's page itself stays cross-origin isolated (a frame can only be isolated in an isolated page).

With `@webpodjs/vite-plugin`, `executionOrigin: true` serves it under `vite dev` and `vite preview` (port + 2 of the other loopback name: `127.0.0.1` for an app on `localhost`, another site), and `executionOrigin: { url, hosts }` makes `vite build` write it to `dist-exec/`, its files under `webpod/v<version>/`, with a `_headers` file (Netlify, Cloudflare Pages). `url` is where `dist-exec/` is hosted: `bootPod()` then boots in `<url>webpod/v<version>/sdk/exec-frame.html`. Its `hostExec` option serves @webpodjs/host-exec's Worker (and npm's tree) there with the CSP above and turns `executionOrigin` on unless it is `false`; `bootPod({ hostExec: { node: true } })` fills in their URLs.

**A shared execution origin** (one domain for many apps, like a preview domain) may admit any app (`{ "hosts": ["*"] }`, `frame-ancestors *`): browsers partition an embedded frame's storage by the top-level site, so each app gets an empty, separate execution origin of its own. Its frame's page also gets `connect-src 'self' https:` (`executionHeaders(path, ["*"])` of the vite plugin), since the apps' own images and boot snapshots are elsewhere (with CORS and `Cross-Origin-Resource-Policy: cross-origin`); the frame's page runs only the SDK's own scripts (`script-src 'self'`).

## Storage in an execution origin

The pods' storage (data disks, workspaces, snapshots, the pod CA) is the execution origin's, **partitioned by the embedding app's site**: the same pod embedded by another site starts empty; an app that moves to another domain loses its pods; clearing the app's site data clears them. Today's pods live in the app's own origin; for a single app nothing changes.

**WebKit gives a cross-origin frame a tenth of the top-level origin's quota**: gigabytes on Safari and iOS, 100 MB in Playwright's WebKit on Linux. A storage-heavy pod (images, snapshots, a large data disk) on a small iPhone can hit it earlier than the app would. A full origin is `ENOSPC`, in the guest (`No space left on device`) and for `pod.fs`, not `EIO`, also while many small files are written (npm): the write or create that finds no room gets it at once, and the workspace goes on working (remove files and write again; the few files accepted just before are written at its next sync).

**WebKit counts quota in 1 MiB blocks for each file written through a sync access handle** (its data included), which the FS Worker uses for workspace files past 16 KiB, the data disk's chunks and the image cache: Safari 27.2, iOS 18.6 and 26.0 (simulators) and Playwright's WebKit on Linux alike, top-level and in a cross-site frame. It is not given back when the handle is closed or the file removed, only once the page is gone: the next page starts from what the files hold. A handle opened only to read costs nothing; `createWritable` costs the bytes written (iOS 18 has no `createWritable`). Chromium reserves the same while a handle is open and gives it back on close. So where WebKit has `createWritable` and a small quota (Playwright's WebKit on Linux: about 1 GB, 100 MB in a frame of another site), the FS Worker writes new files with it: a workspace file past 16 KiB once it is closed (or fsynced, or at the next sync), whole; image cache chunks and snapshot blobs at once. A later change to such a file goes through a sync access handle and costs its MiB then; the data disk's chunks (4 MiB, written in place) and the metadata logs still use sync access handles. In Playwright's WebKit (a top-level page), booting node-fast from its snapshot counts 22.6 MB instead of 47 MB, and a host-mode `npm ci` of 154 packages after it 190 MB instead of 880 MB (the files hold 135 MB). But every `createWritable` stream leaves a copy of the whole file in the browser's temporary directory, which WebKit does not remove (macOS clears files unused for three days, iOS when it needs the room). Safari and iOS, whose quota is tens of GB (a few GB in a frame of another site) and grows with the usage, measure the origin's files before they refuse a request: there every file goes through a sync access handle (0.3.2), no copy is left, and `navigator.storage.estimate()` counts a MiB or more for each file written since WebKit last measured (an npm install's thousands of files: GB while the page lives), not what the files hold. iOS 18 has no `createWritable`. `packages/fs-worker/test/quota-cap.html` measures it in a browser, top-level or embedded by another site.

**Playwright's WebKit on Linux gives a top-level page about 1 GB** (Safari on a Mac, tens of GB): with each file written through a sync access handle counted as at least 1 MiB until the page is gone, a project of many small files can fill it. A host-mode `npm install` there then fails with `ENOSPC` part way, which npm logs as a warning of tar's: with `--loglevel=error` all that is left is an `exit 1` without a message. A new page starts from what the files hold.
