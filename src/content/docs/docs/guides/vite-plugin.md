---
title: Vite plugin
description: Use @webpodjs/vite-plugin for isolation headers, serving and building the engine, Workers and images, bootPod, a dev relay, and preview and execution origins.
sidebar:
  order: 9
---

`@webpodjs/vite-plugin` runs WebPod pods in a Vite app: cross-origin isolation, the engine and Worker builds, pod images and the preview service worker, and a ready-made `bootPod()`.

```js
// vite.config.js
import { defineConfig } from "vite";
import webpod from "@webpodjs/vite-plugin";

export default defineConfig({
  plugins: [
    webpod({
      engine: "webpod/engine",                 // engine build (engine-manifest.json, ...)
      images: { node: "webpod/images/node" },  // webpod-build output, by name
    }),
  ],
});
```

```js
// main.js
import { bootPod, preview } from "virtual:webpod"; // types: /// <reference types="@webpodjs/vite-plugin/client" />

const pod = await bootPod({ image: "node", id: "my-project" });
console.log(await pod.exec("node", ["-e", "console.log(process.version)"]));
const url = await pod.net.expose(3000, preview); // iframe.src = url
```

## What it does

| | |
|---|---|
| Isolation | `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on the dev and preview servers (`isolation: false` to opt out). `require-corp` because Safari has no `credentialless`. |
| Assets | Served under `<base>webpod/v<version>/`, the installed SDK's version, in webpodexec.top's layout: `engine/`, `fs-worker/`, `net-worker/`, `images/<name>/`, with Range requests (images load lazily, chunk by chunk), correct MIME types (`application/wasm`) and `Cross-Origin-Resource-Policy`. The SDK's preview service worker is served at `<base>webpod-sw.js`. |
| Build | `vite build` copies them into `<outDir>/webpod/v<version>/` (`copy: { images: false }` to host the images elsewhere, `copy: false` for none). |
| Caching | A new version changes the path of a release's files. `vite preview` (and a build's `dist-exec/_headers`) sends `Cache-Control: public, max-age=31536000, immutable` for `fs-worker/`, `net-worker/` and `host-exec/` when the installed package is a release at the SDK's version, and for npm's tree, whose URL carries its content hash; `engine/` and `images/`, your own directories, are revalidated, and so is everything under `vite dev`. |
| `virtual:webpod` | `urls`, `images`, `preview` (options for `pod.net.expose`), `devRelay`, `executionOrigin` and `bootPod(options)`: FS Worker on the image, net Worker, `Pod.boot` with the engine, all through the SDK's public API. |
| Preview origin | With `previewOrigin`, previews run on an origin of their own: on the next port under `vite dev` and `vite preview`, in `dist-preview/` for a build. |
| Execution origin | With `executionOrigin`, `bootPod` boots pods in an origin of their own: port + 2 of the other loopback name under `vite dev` and `vite preview`, in `dist-exec/` for a build. |
| Host processes | With `hostExec` (experimental), @webpodjs/host-exec's node Worker and npm's tree are served too, and `bootPod({ hostExec: { node: true } })` runs node, npm and npx on the host, in the execution origin. |

`bootPod`'s options are listed in [Booting a pod](/docs/guides/booting/#with-the-vite-plugin), the plugin's in the [Vite plugin reference](/docs/reference/vite-plugin/).

## Boot snapshots

An image directory with `boot/boot.json` (`webpod-build snapshot`, made with `bootPod`'s defaults: 1 GiB, a 2 GiB data disk, `/workspace`, guest networking) is served with it, and a new pod (its data disk never written) of that image resumes the snapshot instead of booting Linux: the pod is ready in a few seconds instead of about 20. If it does not match the engine or the pod's configuration (memory, kernel command line, devices, image), the pod boots cold. Builds copy `boot/` without the raw `ram.img` and `data.img` (sparse, only a fallback for their `.wpz`). Variants of other guest RAMs next to it (`boot-<ram>/`, webpod-images' `boot-384m/`) are served and copied the same way, and `bootPod` passes them all (`images[name].bootVariants`): the SDK takes the one of `memory`, else on a phone or tablet the one of the least memory.

## Guest networking in development

`bootPod({ network })` takes the SDK's `NetworkOptions` ([Networking](/docs/guides/networking/)). For raw TCP and UDP during development, `devRelay` signs tokens for a local relay so that the app needs no backend yet:

```js
webpod({ engine, images, devRelay: { allow: ["github.com:22"] } }) // url, secretEnv, sub, ttl too
```

```sh
export WEBPOD_RELAY_SECRET=$(openssl rand -hex 32)
cargo run -p webpod-relay -- serve --listen 127.0.0.1:8790 --secret-env WEBPOD_RELAY_SECRET &
npx vite
```

```js
import { bootPod, devRelay } from "virtual:webpod";
const pod = await bootPod({ network: { relay: devRelay } }); // devRelay: { url, getToken }
```

`devRelay` exists only under `vite dev` (`<base>webpod/relay-token`, HS256, 10 minutes); in a build and in `vite preview` it is `null`, and your backend issues the tokens.

## Previews

Without `previewOrigin`, previews go where the SDK puts them by default (`Pod.defaultPreviewRelay`): its own preview origins, one per preview on `webpodsandbox.top`. With `previewOrigin: false` (and with an unreleased SDK, whose default it is), `preview` points `pod.net.expose` at the preview service worker on the app's origin (`<base>webpod-sw.js`, scope `<base>`): previews live at `<base>__webpod/<pod>/<port>/` and run with the app's privileges, so only preview code you trust.

`previewOrigin` puts them on an origin of your own, where the guest's pages cannot reach the app's DOM, storage or tokens; `preview` then holds the relay URL and `<PodPreview>` and `pod.net.expose(port, preview)` need no change:

```js
webpod({ engine, images, previewOrigin: true })                  // vite dev / vite preview
webpod({ engine, images, previewOrigin: {                        // vite build
  url: "https://preview.example-usercontent.com/",               // where dist-preview/ is hosted
  hosts: ["https://app.example.com"],                            // the app's origins
} })
```

- `vite dev` and `vite preview` serve it on the next port of the same host (`port` to choose), for the app on that host and port only: another origin, the same site.
- `vite build` writes `outDir` (default `dist-preview/`): the SDK's relay page and preview worker, `webpod-preview.json` listing `hosts`, and `_headers` (Netlify, Cloudflare Pages) with `Cross-Origin-Embedder-Policy`, `Cross-Origin-Resource-Policy: cross-origin` and `frame-ancestors`; other hosts need these headers too. Host it on another site than the app, at `url`. With `{id}` in `url` (`https://{id}.preview.example-usercontent.com/`, wildcard DNS) each preview gets an origin of its own.

## Execution origin

`executionOrigin` makes `bootPod` boot pods in a cross-origin iframe on a site of their own ([Execution origin](/docs/guides/execution-origin/)): the engine, the Workers and the guest then cannot reach the app's storage, cookies or DOM. `virtual:webpod` exports its page's URL as `executionOrigin`.

```js
webpod({ engine, images, executionOrigin: true })                // vite dev / vite preview
webpod({ engine, images, executionOrigin: {                      // vite build
  url: "https://exec.example-sandbox.net/",                      // where dist-exec/ is hosted
  hosts: ["https://app.example.com"],                            // the app's origins
} })
```

- `vite dev` and `vite preview` serve it on port + 2 (`port` to choose) of the other loopback name, `127.0.0.1` for an app on `localhost` and the other way round: another site, as it must be. Only on this machine (it listens on 127.0.0.1).
- `vite build` writes `outDir` (default `dist-exec/`): under `webpod/v<version>/`, the SDK's `dist` as `sdk/` (with `exec-frame.html` and `webpod-exec.json` listing `hosts`) and its own copy of the engine, Workers and images, and `_headers` (Netlify, Cloudflare Pages); other hosts need the same headers. Host it on another site than the app, at `url`: the frame is then `<url>webpod/v<version>/sdk/exec-frame.html`. That is webpodexec.top's layout, so `bootPod({ executionOrigin: "https://<host>/webpod/v<version>/sdk/exec-frame.html" })` boots in a copy of `dist-exec/` and on webpodexec.top alike, and `url: "https://webpodexec.top/"` makes the build boot on webpodexec.top itself.

## Host processes

`hostExec` (experimental) serves @webpodjs/host-exec's node Worker under `<base>webpod/v<version>/host-exec/` and, in the execution origin, under its `webpod/v<version>/host-exec/` with its CSP (`connect-src 'none'`: no request leaves it). `tree` is npm's read-only tree, a file (the release's `webpod-npm-tree-<version>.bin`), served as `host-exec/tree.bin` (its URL with its content hash); a build writes its gzip copy next to it, `host-exec/tree.bin.gz`, which the SDK fetches first. With `hostExec` the plugin turns `executionOrigin` on unless it is `false`: the code npm installs then runs apart from the app.

```js
webpod({ engine, images, hostExec: { tree: "./webpod/npm-tree.bin" } }) // + executionOrigin: { url, hosts } for a build
// in the app
const pod = await bootPod({ image: "node-fast", hostExec: { node: true } });
await pod.exec("npm", ["install"], { cwd: "/workspace/app" }); // pod.hostExec.status, runner "host"
```

`executionOrigin: false` (in the plugin's options or `bootPod`'s) runs host processes in the app's page: only for code you trust.

## Production hosting

The built app needs the same two headers on its pages, and the assets need Range support (any static host or CDN has it). See [Deploying](/docs/guides/deployment/).
