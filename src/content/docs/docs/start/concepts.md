---
title: Concepts
description: The pieces of a WebPod pod (engine, image, FS and net Workers, guest agent, host processes, preview and execution origins) and how they fit together.
sidebar:
  order: 3
---

A pod is an x86-64 Linux machine emulated in the browser. This page names its parts, as the rest of the documentation uses them.

```
 App page (your origin, cross-origin isolated)
 ├── Pod (@webpodjs/sdk)  ── pod.exec / spawn / fs / net / snapshot
 │    │
 │    ├── Engine Worker (QEMU-Wasm)     emulated CPU, Linux kernel, virtio devices
 │    │     └── guest: Linux + webpod-agent (processes, PTYs, files, signals)
 │    ├── FS Worker (@webpodjs/fs-worker)   root image cache, data disk, /workspace, snapshots → OPFS
 │    ├── net Worker (@webpodjs/net-worker) TCP/IP stack, DNS, fetch()/WebSocket egress, previews
 │    └── host Workers (@webpodjs/host-exec, optional)  node, npm, Wasm tools on the browser's engines
 ├── preview iframes  ── on a preview origin (default: *.webpodsandbox.top)
 └── execution origin iframe (optional; default with host processes: webpodexec.top)
```

## Pod

A `Pod` is the SDK's handle on one machine: `Pod.boot()` (or `bootPod()` from the Vite plugin) starts it, and its API runs processes (`pod.exec`, `pod.spawn`), reads and writes files (`pod.fs`), reaches servers in it (`pod.net.expose`, `pod.fetch`, `pod.net.connect`), takes snapshots and installs tools. `pod.dispose()` stops it and flushes its storage.

A pod has an **id** (`bootPod({ id })`, `Pod.boot({ persist })`) that names its persistent storage: booting with the same id after a reload opens the same disks, so the files and installed packages are still there. `Pod.listStorage()` and `Pod.deleteStorage(id)` list and delete the pods that have storage; an **ephemeral** pod (`ephemeral: true`) keeps nothing.

`Pod.boot` resolves once the guest is up. With `waitFor: "host"` it resolves once the pod's own side is ready (the workspace, the net Worker, host processes), and with `waitFor: "workspace"` once the workspace is, while Linux boots on: `pod.ready` and `pod.guestState` tell how far it got ([Booting](/docs/guides/booting/#before-the-guest-is-up)).

## Engine

The engine is the CPU emulator: **QEMU-Wasm**, QEMU compiled to WebAssembly, which runs a Linux kernel and the guest's x86-64 code with a JIT that translates it to WebAssembly. It runs in a Worker and talks to the rest of WebPod through shared-memory rings (the ABI). It is a directory with `engine-manifest.json` and the files it names, licensed GPL-2.0 and distributed separately from the Apache-2.0 packages.

The engine needs `SharedArrayBuffer`, so the page must be **cross-origin isolated** (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`). `pod.mode` is `"iso"` in such a page and `"noiso"` otherwise.

## Image

An image is a pod's root file system: an OCI image (`alpine`, `node:22-alpine`, your own) converted by `webpod-build` into a read-only EROFS disk (`root.erofs`), its chunk manifest (`root.erofs.wpim`) and a compressed copy for transport (`root.erofs.wpz`). The FS Worker reads it lazily with HTTP Range requests, verifies every chunk against the manifest and caches it in OPFS: a pod downloads only what it reads.

The built-in images are `base` (Alpine), `node` (Node.js 22, npm, yarn, pnpm through corepack), `node-fast` (`node` with host processes) and `python` (Python 3.12). See [Images](/docs/guides/images/).

### Boot snapshot

A released image carries a **boot snapshot** (`boot/`): the memory and devices of a guest that has booted, held by its initramfs before the pod's data disk is mounted. A pod resumes it instead of booting Linux, at its first boot and at later ones (with its own data disk), so it is ready in a few seconds instead of about 20. A boot snapshot is bound to the engine build it was made with: use the engine and the images of the same release, or the first boot is a cold one.

## Storage

| Mount | Backing store | Behavior |
|---|---|---|
| `/` | the read-only image, with the data disk as its overlay's upper layer | writes anywhere in `/` go to the data disk |
| `/data` | the data disk: ext4 in OPFS chunks | persistent, one per pod id; the quota used follows what the guest writes |
| `/workspace` | a shared 9P volume in OPFS | read and written by the page (`pod.fs`) and by guest and host processes alike, with live change notifications and sharing across tabs |
| `/root`, `/tmp` | host shares, with host processes on `node-fast`: `$HOME` in OPFS, `/tmp` in memory | shared by guest and host processes |

The **FS Worker** (`@webpodjs/fs-worker`) serves all three: the image cache, the data disk and the workspace, and their snapshots. See [Files and snapshots](/docs/guides/files/).

## Network

The **net Worker** (`@webpodjs/net-worker`) is the pod's network: a TCP/IP stack (`smoltcp`) with DHCP and DNS. The guest's HTTP and HTTPS go out through the browser's `fetch()` (HTTPS is intercepted with a per-pod CA, which the agent installs in the guest's trust stores), WebSockets through the browser's `WebSocket`. For servers without CORS, and for raw TCP and UDP, a **CORS proxy** and an **L4 relay** can be added. See [Networking](/docs/guides/networking/).

The same Worker serves inbound connections: previews, `pod.fetch` and `pod.net.connect` reach servers listening in the pod.

## Guest agent

`webpod-agent` is a small Rust program in the guest (from the initramfs, at `/.webpod/`) that the SDK talks to over a virtio channel: it starts processes with their PTYs, delivers signals, serves files and installs the pod CA. If it is killed or runs out of memory, it starts again with a new session (`pod.on("agent-restart")`, [Processes](/docs/guides/processes/)).

## Host processes and tools

The guest's emulated CPU is compatible but slow for JavaScript tooling. **Host processes** (experimental, `hostExec`) run `node`, `npm` and `npx` in Web Workers on the browser's own JavaScript engine, against the same files (`/workspace`, `$HOME`, `/tmp`), network and ports as the guest; whatever they cannot run falls back to the guest. The `node-fast` image makes every `node` started in the pod, from a terminal or an npm script, a host process; host processes and the guest share unix sockets and read-only trees (from 0.5). A **host-only pod** (`guest: false`) has host processes and no guest at all. See [Host processes](/docs/guides/host-exec/).

**Tool packages** (`@webpodjs/tool-<name>`) are command-line tools built for WebAssembly: `git`, `ripgrep`, `jq`, `sqlite3`, Python, PostgreSQL and more. `wpm`, in the `node` and `node-fast` images, installs them; with host processes they run on the browser's WebAssembly engine. See [Tool packages](/docs/guides/tools/).

## Preview origin

A preview shows, in an iframe, a page that a server in the pod serves. Since that page runs whatever the guest serves, it should not run on the app's origin, where it could reach the app's DOM, storage and pods. By default the SDK shows each preview on an origin of its own (`https://<id>.webpodsandbox.top/`). See [Previews](/docs/guides/previews/).

## Execution origin

An execution origin runs a whole pod (the engine, the Workers, host processes) in a hidden cross-origin iframe on another site, so that the code it runs (for example what `npm install` brings) cannot reach the app's storage or cookies. Pods with host processes run in one by default (`https://webpodexec.top/`). See [Execution origin](/docs/guides/execution-origin/).

## Versions

A WebPod release is the npm packages, the engine, the images (from webpodjs/webpod-images, with the same version) and the SDK's default preview and execution origins for that version. Use them together: a boot snapshot only resumes on the engine build it was made with.
