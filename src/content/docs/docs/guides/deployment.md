---
title: Deploying
description: Headers, what vite build produces, the release assets and where to host the engine and the images.
sidebar:
  order: 11
---

A webpod app is static files: the page, the engine and Worker builds, pod images. What a host has to provide is a few headers and Range requests.

## Headers

The page must be cross-origin isolated (`SharedArrayBuffer`: the engine's memory, its rings):

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Use `require-corp`, not `credentialless`: Safari has no `credentialless`. Every subresource then needs to be same-origin, or CORS, or carry `Cross-Origin-Resource-Policy: cross-origin`; Workers and their scripts inherit the policy, so serve them with the same two headers. `vite dev` and `vite preview` already send them with `@webpodjs/vite-plugin`.

| Host | How |
|---|---|
| Netlify, Cloudflare Pages | a `_headers` file: `/*` then the two headers, indented |
| Vercel | `vercel.json`: `{ "headers": [{ "source": "/(.*)", "headers": [{ "key": "Cross-Origin-Opener-Policy", "value": "same-origin" }, { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }] }] }` |
| nginx | `add_header Cross-Origin-Opener-Policy same-origin always; add_header Cross-Origin-Embedder-Policy require-corp always;` |
| Caddy | `header { Cross-Origin-Opener-Policy same-origin; Cross-Origin-Embedder-Policy require-corp }` |
| GitHub Pages (no custom headers) | the SDK's `coi-serviceworker.js`: `ensureCrossOriginIsolation({ serviceWorkerUrl: "/coi-serviceworker.js" })` before booting registers it and reloads once; register `coi-serviceworker.js?preview` instead of the preview worker (one worker per scope) and serve `preview-serviceworker.js` next to it |

Check in the console: `crossOriginIsolated === true`.

Serve the assets over **HTTP/2 or HTTP/3** from a server that schedules responses by priority (Cloudflare does; most CDNs do): a pod's guest downloads (the engine, the image, the boot snapshot) go at low priority and its host processes' files (node's lib, npm's tree, a node Worker's scripts) at high priority, so on a slow network host processes start first and the guest comes as soon as before (Chromium, 10 Mbit/s: the first host process 11 s after the boot instead of 37–41 s). Over HTTP/1.1 the priorities change little. A server of your own schedules by priority only with little unsent data in its sockets: set `TCP_NOTSENT_LOWAT` low (Linux `net.ipv4.tcp_notsent_lowat = 16384`, as Cloudflare does). Without it, the low-priority bytes already queued in a socket go first: on a 2 Mbit/s link the FS Worker's 21 KB image manifest waited 11 s behind the engine's.

**Two large files have gzip copies** (from 0.5), which a first open fetches instead: the engine's guest package (`engine/webpod-guest.data.gz`: 5.9 MB of 22.2, in the engine's dist and in its `engine-manifest.json` as `dataGzip`) and npm's tree for host processes (`host-exec/tree.bin.gz`: 4.0 MB of 17.1). CDNs compress text, not `application/octet-stream`, so the engine and the SDK fetch these copies where the browser has `DecompressionStream` and decode them as they come (the tree straight into its `SharedArrayBuffer`). Serve each as it is, as `application/octet-stream` (or `application/gzip`), **without `Content-Encoding`**: a copy the browser hands over decoded is not taken, and the file itself is fetched again. Without a copy the file itself is fetched (the tree after a 404 for its copy). `vite build` writes the tree's copy with `hostExec.tree`; for a host-exec served otherwise, make it with `gzip -9 -k tree.bin`, or with the vite plugin's `gzipCopy`, which also writes the tree's size into the gzip header so that the page decodes it without one more copy. A first open of a `node-fast` pod with host processes fetched 64.2 MB instead of 93.5 at 10 Mbit/s (HTTP/1.1, Chromium), its first host process ran at 49 s instead of 71 s and the guest was up at 53 s instead of 76 s.

### Without cross-origin isolation

A pod needs `SharedArrayBuffer` (its engine, its host processes), so it needs a cross-origin isolated place to run: the page, or the execution origin's frame. Where there is none, `Pod.boot` rejects at once, before it downloads anything, with `WebPodError` code `NOT_ISOLATED` (from 0.6.0; `UNSUPPORTED` before), whose message says why in this browser and what would isolate the page. `isolationStatus()` tells it without booting: `{ isolated, engine, version, embedded, frameIsolation, reason }` (`engine` `"chromium"`, `"firefox"`, `"webkit"` (every browser on iOS) or `"unknown"`; `embedded`: the page is in a frame; `frameIsolation`: an execution origin's frame can be isolated under this page).

| The app's page | Chromium (Chrome, Edge) | Firefox, Safari |
|---|---|---|
| top-level, with COOP and COEP (or `ensureCrossOriginIsolation()`) | isolated | isolated |
| top-level, without them | a pod in the page: send the headers; in an execution origin: isolated by the frame's `Document-Isolation-Policy` (137 and later) | send the headers |
| in a frame of a page that is not isolated (a widget in another site's page) | a pod in the page: `Document-Isolation-Policy: isolate-and-require-corp` on the app's page; in an execution origin: isolated as above | **nothing the app sends isolates it**: open it in a window of its own |

`openIsolated(url?, target?)` opens `url` (default: the page itself) in a window of its own, from a user's click (popup blockers), and returns `false` when the browser blocked it. That window is a top-level page, which its own COOP and COEP headers isolate (serve them there). It is cut off from the frame (no opener), and its storage is not the frame's: browsers partition a frame's storage by the top-level site, so a pod there has its own files, not the embedded app's.

```js
import { Pod, isolationStatus, openIsolated } from "@webpodjs/sdk";

try {
  pod = await Pod.boot({ ... });
} catch (e) {
  if (e.code !== "NOT_ISOLATED") throw e;
  show(e.message); // what would isolate the page
  if (isolationStatus().embedded) button.onclick = () => openIsolated(); // "Open in a new tab": the app, top-level
}
```

Pods without isolation (a single-threaded engine, host processes without shared memory) are not part of WebPod: [design/noiso.md](https://github.com/webpodjs/webpod/blob/main/docs/design/noiso.md) has what they would take, set aside until there is a need. A custom `backend` (`createMemoryBackend()` of `@webpodjs/sdk/testing`) boots anywhere.

## What `vite build` produces

```
dist/index.html, dist/assets/... the app
dist/webpod-sw.js preview service worker (pod.net.expose), scope: the app
dist/webpod/v<version>/engine/        engine build (engine-manifest.json, .wasm, .data, ...)
dist/webpod/v<version>/fs-worker/, net-worker/ Workers (worker.js, pkg/*.wasm)
dist/webpod/v<version>/host-exec/     host processes' Worker and npm's tree.bin (hostExec)
dist/webpod/v<version>/images/<name>/ pod images, unless copy: { images: false }
```

The service worker must stay at the app's root (its scope has to contain the page). `.wasm` must be served as `application/wasm` (streaming compilation).

`<version>` is the version of the installed `@webpodjs/sdk`, as on webpodexec.top (`/webpod/v<version>/`), so each new version gets a new path.
- **Cache for good**: `fs-worker/`, `net-worker/` and `host-exec/` of a release, which never change at that path (`Cache-Control: public, max-age=31536000, immutable`). `vite preview` sends this for installed packages at the SDK's version. npm's tree (`host-exec/tree.bin`) is fetched with its content hash in the URL (`?<hash>`), so the `host-exec/` rule is safe for it too.
- **Revalidate**: the rest. `engine/` and `images/` are your own directories, which a new engine or image build changes under the same path; the HTML is revalidated as well.

## Release assets

Each release carries everything prebuilt, made for each other, in two GitHub releases with the tag `vX.Y.Z`: webpodjs/webpod's (`scripts/release/build-assets.sh`, `.github/workflows/release.yml`) and [webpodjs/webpod-images](https://github.com/webpodjs/webpod-images)' (its `release.sh`), built from the first, whose engine its boot snapshots are bound to. Up to 0.3.2 webpodjs/webpod's release had the images and npm's tree too, and its `release.json` and `SHA256SUMS` covered them: there `images` is `base` below.

| Asset | Release | What |
|---|---|---|
| `webpod-engine-qemu-wasm-X.Y.Z.tar.zst` | webpod | the engine dist (`engine-manifest.json` and the files it names; from 0.5 with the guest package's gzip copy, `webpod-guest.data.gz`, and the ROM package a resume loads instead, `webpod-guest-roms.data` with its gzip copy and loaders). QEMU-Wasm is GPL-2.0, distributed separately from the Apache-2.0 packages |
| `webpodjs-<package>-X.Y.Z.tgz` | webpod | the npm packages: `@webpodjs/sdk`, `react`, `vite-plugin`, `fs-worker`, `net-worker`, `abi` |
| `webpodjs-host-exec-X.Y.Z.tgz` | webpod | `@webpodjs/host-exec` (from 0.2.0): the host processes' node Worker, packed only, not on npm |
| `release.json`, `SHA256SUMS` | webpod | the index (engine build id, packages) and checksums |
| `webpod-image-<name>-X.Y.Z.tar.zst` | webpod-images | built-in images (`base`, `node`, `node-fast`, `python`): `root.erofs`, `.wpim`, `.wpz`, `image.json`, `build.json` and `boot/` (a boot snapshot for this release's engine). `node-fast` (from 0.2.0) is `node` for host processes ([Host processes](/docs/guides/host-exec/)) |
| `webpod-npm-tree-X.Y.Z.bin` | webpod-images | npm's read-only tree for host processes (`hostExec.tree`, from 0.2.0): the node image's own npm, its corepack from 0.3.0, and its yarn 1 from 0.3.2. Serve its gzip copy next to it as `tree.bin.gz` (above) |
| `images.json`, `SHA256SUMS` | webpod-images | the index (the engine build, the images, the engine each boot snapshot is bound to, the tree's npm version) and checksums |

```sh
v=X.Y.Z   # a release's version: https://github.com/webpodjs/webpod/releases
base=https://github.com/webpodjs/webpod/releases/download/v$v
images=https://github.com/webpodjs/webpod-images/releases/download/v$v   # up to 0.3.2: images=$base
curl -LO "$base/webpod-engine-qemu-wasm-$v.tar.zst" && curl -L "$base/SHA256SUMS" | sha256sum --ignore-missing -c
curl -LO "$images/webpod-image-node-$v.tar.zst" && curl -L "$images/SHA256SUMS" | sha256sum --ignore-missing -c
mkdir -p webpod/engine webpod/images/node
tar --zstd -xf webpod-engine-qemu-wasm-$v.tar.zst -C webpod/engine
tar --zstd -xf webpod-image-node-$v.tar.zst -C webpod/images/node
```

Point `@webpodjs/vite-plugin` at the directories (`webpod({ engine: "webpod/engine", images: { node: "webpod/images/node" } })`), or upload them to a CDN as described above: the engine with the page's headers (same origin, or CORS plus `Cross-Origin-Resource-Policy: cross-origin`), images with CORS and Range. Use the engine and the images of one version: a boot snapshot only resumes on the engine build it was made with (`images.json` names it); with another engine the first boot is a cold one. [`docs/contributing/release.md`](https://github.com/webpodjs/webpod/blob/main/docs/contributing/release.md) describes how a release is made.

## The rest of a deployment

- [Images](/docs/guides/images/#hosting-images): host the images once on a CDN, with CORS and Range requests.
- [Networking](/docs/guides/networking/#cors-proxy-and-relay): deploy the CORS proxy and the relay, and issue their tokens from your backend.
- [Previews](/docs/guides/previews/): use the SDK's preview origins, or a preview origin of your own.
- [Execution origin](/docs/guides/execution-origin/#hosting-it): host an execution origin of your own for host processes.
- [Self-hosting the shared origins](/docs/guides/self-hosting/): deploy your own copies of webpodexec.top and webpodsandbox.top.
