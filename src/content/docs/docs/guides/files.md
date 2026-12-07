---
title: Files and snapshots
description: The pod's storage layers, pod.fs, durable writes, watching, tar import and export, and disk snapshots.
sidebar:
  order: 3
---

## Storage layers

| Mount | Backing store | Behavior |
|---|---|---|
| `/` (root image) | read-only EROFS image, with the data disk as its overlay's upper layer | the image is fetched lazily in chunks (HTTP Range) and cached in OPFS; writes anywhere in `/` go to the data disk |
| `/data` (data disk) | ext4 block disk in OPFS chunks | persistent across reloads; one per pod id |
| `/workspace` | shared 9P volume (OPFS) | read and written directly by the page (`pod.fs`) and by guest and host processes, with live change notifications and sharing across tabs |

The data disk is stored in chunks, so the quota used follows what the guest wrote, not `dataSize` (default 2 GiB in `bootPod`; a freshly formatted disk takes about 20 MiB). Where OPFS does not work, pods keep their storage in IndexedDB.

The workspace's **local paths** (FS Worker `workspace.localPaths`, default `["node_modules"]`) stay on the guest's data disk, bind-mounted over the share: `node_modules` is much faster on ext4 than over 9P. Host processes need the whole workspace shared (`localPaths: []`), which `bootPod` sets with `hostExec`.

## `pod.fs`

`pod.fs` covers the whole guest file system: paths are absolute guest paths. `/workspace` is served by the FS Worker directly, without going through the guest; everything else goes through the guest agent.

```ts
await pod.fs.mkdir("/workspace/src", { recursive: true });
await pod.fs.writeFile("/workspace/src/index.js", "console.log('hi');\n");
const text = await pod.fs.readFile("/workspace/src/index.js", "utf8");
const bytes = await pod.fs.readFile("/workspace/logo.png"); // Uint8Array
const entries = await pod.fs.readdir("/workspace/src"); // [{ name, type: "file" | "dir" | "symlink" | "other" }]
const st = await pod.fs.stat("/workspace/src"); // { type, size, mode, mtime }
await pod.fs.rename("/workspace/a", "/workspace/b");
await pod.fs.chmod("/workspace/b", 0o755);
await pod.fs.symlink("b", "/workspace/l");
await pod.fs.readlink("/workspace/l"); // "b"
await pod.fs.lstat("/workspace/l"); // the link itself
await pod.fs.rm("/workspace/src", { recursive: true, force: true });
```

Large files stream both ways:

```ts
await pod.fs.writeFile("/workspace/big.bin", readableStream); // chunked, any size
for await (const chunk of pod.fs.createReadStream("/var/log/messages")) {
  // the next chunk is fetched only as this one is read
}
```

Errors are `WebPodError`s with POSIX-like codes: `ENOENT`, `EEXIST`, `ENOTDIR`, `EISDIR`, `ENOTEMPTY`, `EACCES`, `ENOSPC` (storage full), `EXDEV` (a rename across mounts), ...

## Durable writes

`writeFile` resolves once the file is on storage (`durable`, default `true`): the guest fsyncs it and its directory, the workspace syncs, so a reload right after keeps it. `{ durable: false }` leaves it to the guest's writeback (a few seconds).

On the guest's data disk a durable write costs about 37 ms more per file under emulation. To write many files, write them with `{ durable: false }` and call `pod.fs.sync()` once at the end (1000 files of 1 KiB: 48 s durable, 14 s this way). `/workspace` writes are cheap either way.

```ts
for (const [path, text] of files) await pod.fs.writeFile(path, text, { durable: false });
await pod.fs.sync(); // all of them on storage
```

The pod also flushes the guest and the FS Worker when the page is hidden or goes away (`pagehide`), and `pod.dispose()` resolves once the FS Worker has flushed.

## Watching for changes

```ts
const watcher = await pod.fs.watch("/workspace", (events) => {
  // [{ type: "create" | "modify" | "delete" | "overflow", path }], coalesced in batches
});
await watcher.close();
```

Changes made by guest processes, host processes, the page and other tabs all arrive. An `overflow` event means events were lost below `path`: rescan it. A watch of a guest path goes on after an agent restart with an `overflow` event. `<PodFileTree>` is built on `watch` ([React](/docs/guides/react/)).

## Tar import and export

`exportTar` and `importTar` read and write tar archives of any `PodFs` tree (POSIX ustar with pax headers: modes, mtimes, symlinks, long and UTF-8 names; GNU and POSIX tar formats read back). Use them to download a project, upload a template or copy files between pods:

```ts
import { exportTar, importTar } from "@webpodjs/sdk";

const tar = await new Response(exportTar(pod.fs, "/workspace")).blob(); // files read as it streams
const result = await importTar(other.fs, tar, "/workspace"); // { files, dirs, symlinks, skipped }; skips ".."

// Straight into an OPFS file, Safari too:
await exportTar(pod.fs, "/workspace").pipeTo(await handle.createWritable());
```

`importTar` writes with `durable: false` and syncs once at the end.

## Snapshots

A disk snapshot captures the data disk and `/workspace` (content-addressed and incremental, so a snapshot costs only what changed). `pod.snapshot(name, meta?)` freezes the guest's data file system (`engine.freezePaths`, default `["/data"]`), takes the snapshot and thaws it.

```ts
await pod.snapshot("after-install", { note: "deps installed" }); // { name, created, volumes, meta }

await pod.snapshots.list();                  // [{ name, created, volumes, meta }]
const file = await pod.snapshots.export("after-install"); // one File, e.g. to download
await pod.snapshots.import(file, "copy");    // into this origin's storage
await pod.snapshots.delete("copy");
```

Restore one by booting the pod with it:

```ts
// with the Vite plugin
const restored = await bootPod({ image: "node", id: "my-project", fs: { restore: "after-install" } });

// with the SDK
fsWorker(url, { ...spec, restore: "after-install" });
```

A snapshot is bound to the image it was taken on: a restore on another image is refused.

Memory snapshots (`pod.backend.snapshotMemory(name)`, resumed with `engine.snapshot`) also capture the running machine; boot snapshots are what the built-in images ship with ([Booting](/docs/guides/booting/#boot-snapshots)).

## Storage quota

Ask for persistent storage so that the browser does not evict the pod's data:

```js
await navigator.storage.persist();
```

A full origin is `ENOSPC`, in the guest (`No space left on device`) and for `pod.fs`, not `EIO`. How much each browser allows, and how WebKit counts it, is described in [Browser support and storage](/docs/guides/browser-support/).
