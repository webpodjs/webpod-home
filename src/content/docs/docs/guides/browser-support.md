---
title: Browser support and storage
description: Supported browsers, what each one needs, OPFS storage, quotas and how WebKit counts them.
sidebar:
  order: 14
---

## Supported browsers

| Browser | Support |
|---|---|
| **Chromium** (Chrome, Edge) | Full support: OPFS sync access handles, JSPI, host processes |
| **Firefox** | Full support: OPFS; JSPI from Firefox 153; workspace packs on by default |
| **Safari / WebKit** (macOS and iOS) | Supported, with workspace packs on by default. The guest's emulation runs noticeably slower: use host processes (`node-fast` with `hostExec`) for Node.js workloads. Storage quotas behave differently (below) |

Every browser needs:

- **WebAssembly threads and `SharedArrayBuffer`**, which require a cross-origin isolated page (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`; [Deploying](/docs/guides/deployment/#headers)). Use `require-corp`, not `credentialless`: Safari has no `credentialless`.
- **A secure context** (HTTPS, or `localhost` in development).
- **OPFS** for persistent storage (IndexedDB where OPFS does not work), and **service workers** for previews.

`detectFeatures()` from `@webpodjs/sdk` reports each of these before you boot ([Booting](/docs/guides/booting/#feature-detection)).

### Mobile

Pods run on iOS and Android browsers. Phones, tablets and devices with at most 4 GB of memory get smaller defaults: a 128 MiB TCG translation buffer instead of 256 (`engine.tbSize`), and fewer host Workers and less host memory for host processes (`hostExec.maxProcesses`, `memoryBudgetMB`). iOS Safari cannot `for await` a `ReadableStream`; the streams the SDK returns can be ([Processes](/docs/guides/processes/#streams-on-ios)).

### Background tabs

Chromium and Firefox throttle a hidden page's timers; the SDK pumps the pod's rings in a Worker, so the guest keeps its speed. Safari freezes a background tab's JavaScript entirely after about 7 s: the pod stops until the tab is visible again. Timeouts count visible time only ([Processes](/docs/guides/processes/#hidden-pages)).

## Storage

Pods keep their data disk and caches in the origin's OPFS (IndexedDB where OPFS does not work). The data disk is stored in chunks, so the quota used follows what the guest wrote, not `dataSize` (default 2 GiB in `bootPod`; a freshly formatted disk takes about 20 MiB, [`docs/design/storage.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/storage.md)). Ask for persistent storage (`navigator.storage.persist()`) so the browser does not evict it.

iOS pays once per page load when the first pod opens its volumes: WebKit's first sync access handle operations after a page load take 0.3–0.55 s on the iOS 18.6 and 26.0 simulators, whatever the number of files in the origin's OPFS (none, or hundreds), but in the origin's very first page load; Safari on a Mac pays a few milliseconds, Playwright's WebKit on Linux about a second, also with 0 or 1000 files. Pass `engine.fs` as a factory (`fs: () => fsWorker(url, spec)`, or as data in an execution origin) rather than an attachment awaited before `Pod.boot`: the engine then starts while the FS Worker opens the volumes, and a boot snapshot is imported while the engine starts.

## Quotas in WebKit

**WebKit counts quota in 1 MiB blocks for each file written through a sync access handle**, and does not give it back until the page is gone; it gives a cross-origin frame (an [execution origin](/docs/guides/execution-origin/)) a tenth of the top-level origin's quota. The FS Worker works around both where it can. The details, with measurements, are in [Execution origin](/docs/guides/execution-origin/#storage-in-an-execution-origin).

## Clearing storage

A pod's data lives in the origin's storage: clearing the site's data (or the browser evicting it) removes its pods. A site's storage left inconsistent (for example Safari's website data of the site deleted in part) may stop answering: the FS Worker then gives a first call 10 s, opens the pod in memory in this tab with a warning that says to clear the site's data (`pod.backend.storage` is `{ data: "stalled", workspace: "stalled" }`; nothing is kept), and a call that stops answering later fails with `EIO`.
