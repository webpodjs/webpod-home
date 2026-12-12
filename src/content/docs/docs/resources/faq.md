---
title: FAQ and troubleshooting
description: Answers to common questions and fixes for common problems with WebPod pods.
sidebar:
  order: 1
---

## General

### Is it a real Linux?

Yes. A pod runs a Linux kernel and unmodified x86-64 binaries from OCI images on an emulated CPU (QEMU compiled to WebAssembly). Processes, PTYs, signals, file permissions, `/proc` and the network stack behave as on a Linux machine. Only host processes (`hostExec`) and tool packages run outside the emulator, on the browser's own engines.

### Does anything run on a server?

No. The server serves static files: the app, the engine, the Workers and the images. Pods run in the user's browser. Optional infrastructure is only needed for networking that browsers cannot do (a CORS proxy for servers without CORS, a relay for raw TCP and UDP), and the SDK's default preview and execution origins are static sites.

### How fast is it?

The guest's CPU is emulated: CPU-bound code runs much slower than natively, and Safari is noticeably slower than Chromium and Firefox. A pod boots from a boot snapshot in a few seconds (about 20 s cold). Host processes run Node.js at close to the browser's own JavaScript speed: a 154-package `npm install` takes 4 to 8 s instead of 2 to 10 minutes in the guest ([Host processes](/docs/guides/host-exec/)).

### Can I use my own image?

Yes: convert any OCI image (a registry reference, an OCI layout or `docker save` output) with `webpod-build` ([Images](/docs/guides/images/#building-an-image-of-your-own)). It must be `linux/amd64`.

### Which versions go together?

The npm packages, the engine and the images of one release (`vX.Y.Z` of webpodjs/webpod and of webpodjs/webpod-images). A boot snapshot resumes only on the engine build it was made with.

## Troubleshooting

### `NOT_ISOLATED`, `crossOriginIsolated` is false, or `SharedArrayBuffer is not defined`

The page is not served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, or one of its subresources breaks isolation. Every subresource must be same-origin, CORS, or carry `Cross-Origin-Resource-Policy: cross-origin`, and Workers' scripts need the same two headers. See [Deploying](/docs/guides/deployment/#headers); for hosts without custom headers use `ensureCrossOriginIsolation` ([Booting](/docs/guides/booting/#cross-origin-isolation)). From 0.6.0 `Pod.boot` rejects with `NOT_ISOLATED` at once, and its message says what would isolate the page in this browser. In Firefox and Safari an app in a frame of another site's page that is not isolated cannot be isolated by anything it sends: offer `openIsolated()`, a window of its own ([Deploying](/docs/guides/deployment/#without-cross-origin-isolation)).

### `ENGINE_UNAVAILABLE`

- `no engine configured`: pass `engine.manifestUrl` to `Pod.boot`, or use `bootPod` from the Vite plugin.
- With host processes, the pod runs in the default execution origin, `webpodexec.top`, for the SDK's version. A version is served there only once it is deployed; an unreleased SDK (`0.0.0`) has none. Use the Vite plugin's `executionOrigin` (`true` under `vite dev`), one of your own, or `executionOrigin: false` for code you trust.
- An execution origin's frame that stops answering (crashed, out of memory) fails its pods after 20 s of visible time with the app's main thread free.
- An execution origin deployed before 0.5 cannot do `waitFor: "workspace"`, `Pod.listStorage` or `Pod.deleteStorage`: they fail with `UNSUPPORTED`.

### The first boot takes about 20 seconds

The pod booted cold instead of resuming the image's boot snapshot. Check that the engine and the images come from the same release (`images.json` of webpod-images names the engine each snapshot is bound to), that the image directory has `boot/`, and that the pod's configuration matches the snapshot's (memory, kernel command line, devices, a `/workspace`). With `onLog` the SDK says why it booted cold. A pod that already has a data disk resumes the snapshot only from its storage, with a data disk of the snapshot's size: its first boot after an update of the image is cold, and fetches the snapshot for the next one. Snapshots of 0.4's images and earlier resume on a pod's first boot only ([Booting](/docs/guides/booting/#boot-snapshots)). On a slow network, `waitFor: "workspace"` or `"host"` gives the app the workspace and host processes before the guest is up ([Booting](/docs/guides/booting/#before-the-guest-is-up)).

### Requests from the guest fail with a network or CORS error

By default the guest's HTTP(S) goes through the browser's `fetch()`, which only reaches servers that allow the app's origin (CORS). npm and PyPI work out of the box. For other servers deploy the CORS proxy, and for raw TCP and UDP (SSH, databases, `git` over SSH) the relay ([Networking](/docs/guides/networking/#cors-proxy-and-relay)).

### `git: not found`

The images have no `git`. Install the WebAssembly build: `wpm install git` in the pod, or `pod.tools.install("git")` ([Tool packages](/docs/guides/tools/)). npm, pnpm and yarn's git dependencies and tools that hash with git need it too.

### A preview shows a 404 page or nothing

- A preview URL works in the app's frames only: browsers partition the preview origin's service worker by the embedding site, so the URL opened in a tab of its own gets a 404 page explaining that.
- Under a prefix (`__webpod/<podId>/<port>/`: previews on the app's origin, or on a shared preview origin such as `previewOrigin: true` under `vite dev`) a client-side router sees a path it has no route for. Give it the prefix as its base, or use an origin per preview, the SDK's default ([Previews](/docs/guides/previews/#paths-in-a-preview)).
- `<PodPreview>` waits for the port for 120 s; check that the server listens on that port (and on `0.0.0.0` or `localhost`).

### `ENOSPC` or `No space left on device`

The origin's storage quota is full. Remove files, ask for persistent storage (`navigator.storage.persist()`), and see how WebKit counts quota ([Browser support and storage](/docs/guides/browser-support/#quotas-in-webkit)). `dataSize` is an upper bound for the data disk, not what it uses.

### `AGENT_RESTARTED`

The guest agent was killed or ran out of memory and started a new session; the processes it ran have ended. Retry what you need, and give the pod more `memory` if it happens under load ([Processes](/docs/guides/processes/#agent-restarts)).

### "output nothing read was dropped past outputBuffer"

A process wrote more than `outputBuffer` (1 MiB) to a stream that nothing read, and the oldest output was dropped. Read `stdout` and `stderr` as they come, use `pod.exec`, or raise `outputBuffer` ([Processes](/docs/guides/processes/#output-buffering)).

### The pod stops in a background tab

Safari freezes a background tab's JavaScript after about 7 s; the pod goes on when the tab is visible again. Chromium and Firefox keep it running.

### `pod "..." is already open in another tab or worker`

Another page holds the pod's storage: a tab with the same pod open, a frozen tab, or (on iOS) a page in the back/forward cache from an SDK before 0.4.4. A boot waits up to 3 s for a page that is letting go of it, then fails with `EIO` and says which it is. Close that tab, or end the browser, then reload. For a pod each tab may have on its own, boot it with `ephemeral: true` ([Browser support and storage](/docs/guides/browser-support/#pages-in-the-backforward-cache)).

### A project's files are gone in Safari

Safari's tracking prevention deletes a cross-site execution origin's storage (the default `webpodexec.top` is one for every app) when the user has not interacted with that site as a first party, at most once an hour. The pod then boots empty, and `pod.backend.storage.lost` says so: tell the user. For pods that must persist in Safari, use a same-site execution origin or run the pod in the app's page ([Browser support and storage](/docs/guides/browser-support/#storage-the-browser-cleared), [Execution origin](/docs/guides/execution-origin/#storage-in-an-execution-origin)).

### How do I start over with a fresh pod?

Delete its storage, `Pod.deleteStorage(id)` or `pod.dispose({ deleteStorage: true })`, and boot it again; `Pod.listStorage()` lists the pods that have storage ([Files and snapshots](/docs/guides/files/#listing-and-deleting-pods)). Boot with `ephemeral: true` for a pod that keeps nothing. To go back to a known state, take a snapshot and restore it ([Files and snapshots](/docs/guides/files/#snapshots)).

## More help

- [GitHub issues](https://github.com/webpodjs/webpod/issues)
- Each release's known issues: [Release notes](/docs/release-notes/)
- The [design documents](https://github.com/webpodjs/webpod/tree/main/docs/design) describe how WebPod works inside.
