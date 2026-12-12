---
title: Browser support and storage
description: Supported browsers, what each one needs, OPFS storage, quotas and how WebKit counts them.
sidebar:
  order: 14
---

## Supported browsers

| Browser | Support |
|---|---|
| **Chromium** (Chrome, Edge) | Full support: OPFS sync access handles, JSPI, host processes; workspace packs on by default from 0.5 |
| **Firefox** | Full support: OPFS; JSPI from Firefox 153; workspace packs on by default |
| **Safari / WebKit** (macOS and iOS) | Supported, with workspace packs on by default. The guest's emulation runs noticeably slower: use host processes (`node-fast` with `hostExec`) for Node.js workloads. Storage quotas behave differently (below) |

Every browser needs:

- **WebAssembly threads and `SharedArrayBuffer`**, which require a cross-origin isolated page (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`; [Deploying](/docs/guides/deployment/#headers)). Use `require-corp`, not `credentialless`: Safari has no `credentialless`. Without isolation `Pod.boot` rejects with code `NOT_ISOLATED` (from 0.6.0), saying what would isolate the page; an app embedded in another site's page that is not isolated can open itself in a window of its own with `openIsolated()` (Firefox and Safari: [Deploying](/docs/guides/deployment/#without-cross-origin-isolation)).
- **A secure context** (HTTPS, or `localhost` in development).
- **OPFS** for persistent storage (IndexedDB where OPFS does not work), and **service workers** for previews.

`detectFeatures()` from `@webpodjs/sdk` reports each of these before you boot ([Booting](/docs/guides/booting/#feature-detection)).

### Mobile

Pods run on iOS and Android browsers. Phones, tablets and devices with at most 4 GB of memory get smaller defaults: a 128 MiB TCG translation buffer instead of 256 (`engine.tbSize`), and fewer host Workers and less host memory for host processes (`hostExec.maxProcesses`, `memoryBudgetMB`). On a phone or tablet the pod takes an image's boot snapshot of less guest RAM when it has one (`boot-384m/`, [Booting](/docs/guides/booting/#boot-snapshots)). iOS Safari cannot `for await` a `ReadableStream`; the streams the SDK returns can be ([Processes](/docs/guides/processes/#streams-on-ios)).

### Background tabs

Chromium and Firefox throttle a hidden page's timers; the SDK pumps the pod's rings in a Worker, so the guest keeps its speed. Safari freezes a background tab's JavaScript entirely after about 7 s: the pod stops until the tab is visible again. Timeouts count visible time only, and not the time the page's main thread is busy either ([Processes](/docs/guides/processes/#hidden-pages)).

### Pages in the back/forward cache

A browser may keep a page the user left in its back/forward cache, frozen, to show it again at once on Back. iOS Safari freezes the page's Workers with it, together with the pod storage they hold open (its Web Locks and OPFS handles), and another page of the same pod could not boot (`pod "..." is already open in another tab or worker`) until Safari was ended. So when the page goes into that cache (`pagehide` with `persisted`), the pod lets go:

- its host processes end;
- its FS Worker closes the pod's storage and is terminated;
- the pod refuses further calls (`DISPOSED`).

This also happens in an execution origin's frame, which gets its own `pagehide`. When the page comes back (`pageshow` with `persisted`), the pod is disposed and emits `released`. Then the page reloads, which boots the pod again, unless a listener calls `preventDefault()`:

```ts
pod.on("released", (event) => {
  event.preventDefault(); // keep the page as it is: boot the pod again yourself
  void bootAgain();
});
```

A page that boots while another page holds the pod's storage first waits up to 3 s for it, in case that page is still letting go. If the storage is still held after that, the boot fails with `EIO`. When the holder does not answer either, the message says why: a page in the back/forward cache from an older SDK, or a frozen tab. Close that tab, or end the browser, then reload. A host-only pod gets its workspace in memory instead, with a warning that says the same.

## Storage

Pods keep their data disk and caches in the origin's OPFS (IndexedDB where OPFS does not work). The data disk is stored in chunks, so the quota used follows what the guest wrote, not `dataSize` (default 2 GiB in `bootPod`; a freshly formatted disk takes about 20 MiB, [`docs/design/storage.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/storage.md)). Ask for persistent storage (`navigator.storage.persist()`) so the browser does not evict it.

iOS pays once per page load when the first pod opens its volumes: WebKit's first sync access handle operations after a page load take 0.3–0.55 s on the iOS 18.6 and 26.0 simulators, whatever the number of files in the origin's OPFS (none, or hundreds), but in the origin's very first page load; Safari on a Mac pays a few milliseconds, Playwright's WebKit on Linux about a second, also with 0 or 1000 files. Pass `engine.fs` as a factory (`fs: () => fsWorker(url, spec)`, or as data in an execution origin) rather than an attachment awaited before `Pod.boot`: the engine then starts while the FS Worker opens the volumes, and a boot snapshot is imported while the engine starts.

## Quotas in WebKit

**WebKit counts quota in 1 MiB blocks for each file written through a sync access handle**, and does not give it back until the page is gone; it gives a cross-origin frame (an [execution origin](/docs/guides/execution-origin/)) a tenth of the top-level origin's quota. The FS Worker works around both where it can. The details, with measurements, are in [Execution origin](/docs/guides/execution-origin/#storage-in-an-execution-origin).

## Clearing storage

A pod's data lives in the origin's storage: clearing the site's data (or the browser evicting it) removes its pods. A site's storage left inconsistent (for example Safari's website data of the site deleted in part) may stop answering: the FS Worker then gives a first call 10 s, opens the pod in memory in this tab with a warning that says to clear the site's data (`pod.backend.storage` is `{ data: "stalled", workspace: "stalled" }`; nothing is kept), and a call that stops answering later fails with `EIO`.

## Storage the browser cleared

A browser may clear a pod's storage without the app asking. Safari's tracking prevention deletes a cross-site execution origin's storage, every pod in it, at most once an hour (see [Deploying](/docs/guides/execution-origin/#storage-in-an-execution-origin), "Storage in an execution origin"), and a user may clear a site's data. The pod then boots empty, as a new one. In Safari and on iOS, a pod booted in an execution origin of another site than the app's (the default, `webpodexec.top`, is one) warns of it once per page; one on a subdomain of the app's (`Pod.allowSameSiteExecutionOrigin`) is kept. To tell that apart from a first boot, the app's page notes in its own localStorage where each pod it boots has storage: the execution origin, or the page's own origin.

A later boot that finds every store of the pod new sets `pod.backend.storage.lost` to `{ since, seen }`: when that storage was first seen, and when a boot last found it (ms since the epoch). It also logs a warning through `engine.onLog`, or `console.warn` without one. Tell the user, rather than showing an empty project:

```ts
import type { FsEphemeral } from "@webpodjs/sdk";

const lost = (pod.backend as { storage?: FsEphemeral | null }).storage?.lost;
if (lost) showNotice(`The browser cleared this project's files (last opened ${new Date(lost.seen).toLocaleString()}).`);
```

- `pod.backend.storage.fresh` is true at every boot that finds the pod's stores all new, its first boot included. Only the boot that finds the storage gone reports `lost`; the boots after it are normal ones.
- The note is kept under the pod's `persist` name, or else its id. `Pod.deleteStorage` and `pod.dispose({ deleteStorage: true })` remove it, so the next boot is a first one. For a pod whose `persist` name is not its id, pass that name to `Pod.deleteStorage` as `caKey`.
- An ephemeral pod is never noted.
- Clearing the app's own site data clears the notes with it, so a pod that runs in the page is not reported then.
