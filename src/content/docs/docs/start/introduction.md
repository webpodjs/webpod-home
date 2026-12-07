---
title: Introduction
description: WebPod runs unmodified x86-64 Linux container images in a browser tab, with an SDK for processes, files, networking and previews.
sidebar:
  order: 1
---

**WebPod** runs unmodified x86-64 Linux container images directly inside a browser tab. A pod is a real Linux machine: an emulated CPU running a Linux kernel, an Alpine-based root file system, processes with PTYs and signals, a persistent disk and a TCP/IP network, all in the page. The server only serves static files.

WebPod is open source, built with Rust and TypeScript. It combines a pluggable WebAssembly CPU emulation engine (QEMU-Wasm) with a Rust host runtime (networking, OPFS/IndexedDB storage, lazily loaded EROFS images, snapshots and a shared `/workspace`), and an optional fast path that runs Node.js and WebAssembly command-line tools on the browser's own JavaScript and WebAssembly engines.

```js
import { bootPod, preview } from "virtual:webpod";

const pod = await bootPod({ image: "node" });
const { stdout } = await pod.exec("node", ["-e", "console.log(6 * 7)"]);
console.log(stdout); // "42\n"

await pod.fs.writeFile("/workspace/hello.txt", "Hello, webpod!");
const url = await pod.net.expose(3000, preview); // for an <iframe>
```

## What you can build

- **In-browser IDEs and playgrounds**: an editor, a terminal and a live preview of a Node.js project, with `npm install` and `vite dev` running in the tab (webpod-examples' `mini-ide`, the [webpod.top](https://webpod.top) demo).
- **Sandboxes for AI agents**: run code an agent wrote with timeouts, files and a network allowlist, on the user's machine instead of a server (webpod-examples' `agent-sandbox`).
- **Interactive docs and tutorials**: real shells and real tools (`git`, `sqlite3`, `psql`, Python) next to the text.
- **Anything that needs a Linux process in a page**: build tools, CLIs, language runtimes, databases.

## Highlights

- **Real Linux containers in the browser.** Boot Alpine, Node.js, Python, or custom OCI images converted with `webpod-build`, with full process, PTY, signal and file system semantics through an in-guest Rust agent.
- **Fast Node.js and CLI tools (`hostExec` and `wpm`).** Run `node`, `npm`, `pnpm`, `yarn` and WebAssembly CLI tools (`git`, `ripgrep`, `jq`, `sqlite3`, Python/Pyodide, PostgreSQL, Valkey, PHP, DuckDB, `pandoc`) directly on the browser's JavaScript/Wasm engine, sharing the pod's file system, network and ports. A 154-package `npm install` takes seconds instead of minutes.
- **Persistent storage and fast boots.** Lazy HTTP Range loading of EROFS root images, chunked OPFS/IndexedDB data disks, a live shared `/workspace` with cross-tab coordination, and boot snapshots that bring a pod up in a few seconds.
- **Complete browser networking and live previews.** A Rust (`smoltcp`) TCP/IP stack in a Web Worker with transparent HTTP(S) through `fetch()`, WebSockets, a per-pod CA, an optional CORS proxy and L4 relay (self-hosted or on Cloudflare), and isolated iframe previews of servers running in the pod.
- **A developer-ready SDK.** `@webpodjs/sdk`, `@webpodjs/vite-plugin` and `@webpodjs/react` (`PodProvider`, `PodTerminal`, `PodPreview`, `PodFileTree`).

## The packages

| Package | What |
|---|---|
| `@webpodjs/sdk` | The JavaScript API: `Pod.boot()`, `pod.spawn()`, `pod.exec()`, `pod.fs`, `pod.net`, snapshots, tools, feature detection |
| `@webpodjs/vite-plugin` | Cross-origin isolation headers, serving the engine, Workers and images, and a ready-made `bootPod()` in `virtual:webpod` |
| `@webpodjs/react` | `<PodProvider>`, `<PodTerminal>`, `<PodPreview>`, `<PodFileTree>`, `usePod()`, `useProcess()` |
| `@webpodjs/fs-worker` | The FS Worker: disks, image cache, the shared workspace, snapshots (Rust compiled to wasm) |
| `@webpodjs/net-worker` | The net Worker: the pod's TCP/IP stack, DNS, HTTP(S) through `fetch()`, CORS proxy and relay clients (Rust compiled to wasm) |
| `@webpodjs/abi` | The engine ↔ host shared-memory ABI |
| `@webpodjs/tool-<name>` | WebAssembly command-line tools installed with `wpm` |

The emulation engine (QEMU-Wasm, GPL-2.0) and the container images are not npm packages: they are assets of each GitHub release (see [Quick start](/docs/start/quickstart/)).

## Requirements

- A browser with WebAssembly threads: Chromium (Chrome, Edge), Firefox or Safari / WebKit, desktop or mobile ([Browser support and storage](/docs/guides/browser-support/)).
- A cross-origin isolated page: the app is served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` (the Vite plugin adds them in development; [Deploying](/docs/guides/deployment/) covers production hosts).

## License

All WebPod host runtime crates, TypeScript packages, tools and documentation are licensed under **Apache-2.0**. The emulation engine, `engines/qemu-wasm`, is licensed under **GPL-2.0** and distributed separately across the ABI boundary.

## Next steps

- [Quick start](/docs/start/quickstart/): a pod with a terminal and a web server in a Vite app.
- [Concepts](/docs/start/concepts/): the pieces of a pod and where each one runs.
- [webpod-examples](https://github.com/webpodjs/webpod-examples): complete example apps.
