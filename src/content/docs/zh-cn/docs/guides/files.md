---
title: 文件与快照
description: pod 的存储层、pod.fs、持久写入、变更监听、tar 导入导出以及磁盘快照。
sidebar:
  order: 3
---

## 存储层

| 挂载点 | 存储后端 | 行为 |
|---|---|---|
| `/`（根镜像） | 只读 EROFS 镜像，以数据盘作为其 overlay 的上层 | 镜像按分块延迟获取（HTTP Range）并缓存在 OPFS 中；写入 `/` 中任何位置的内容都会进入数据盘 |
| `/data`（数据盘） | 存放在 OPFS 分块中的 ext4 块设备 | 页面重新加载后依然保留；每个 pod id 一个 |
| `/workspace` | 共享的 9P 卷（OPFS） | 页面（`pod.fs`）、客户机进程和宿主进程都可直接读写，带实时变更通知，并可跨标签页共享 |
| `/root`、`/tmp`（宿主共享） | `/root` 在 OPFS 中，`/tmp` 在内存中（最多 512 MiB） | 在声明了它们的镜像（`node-fast`）上启用 `hostExec` 时：由客户机进程和宿主进程共享（[宿主进程](/zh-cn/docs/guides/host-exec/#node-fast-镜像)） |

数据盘以分块方式存储，因此占用的配额取决于客户机实际写入的数据，而不是 `dataSize`（`bootPod` 中默认为 2 GiB；刚格式化的磁盘约占 20 MiB）。在 OPFS 不可用的地方，pod 把存储放在 IndexedDB 中。

工作区的**本地路径**（FS Worker 的 `workspace.localPaths`，默认 `["node_modules"]`）保留在客户机的数据盘上，以 bind mount 的方式覆盖在共享卷之上：`node_modules` 放在 ext4 上比通过 9P 快得多。宿主进程需要共享整个工作区（`localPaths: []`），`bootPod` 在启用 `hostExec` 时会自动这样设置。

## `pod.fs`

`pod.fs` 覆盖整个客户机文件系统：路径都是客户机中的绝对路径。`/workspace` 由 FS Worker 直接提供，不经过客户机；其他路径都通过客户机代理程序访问。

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
await pod.fs.lstat("/workspace/l"); // 链接本身
await pod.fs.rm("/workspace/src", { recursive: true, force: true });
```

大文件可以双向流式传输：

```ts
await pod.fs.writeFile("/workspace/big.bin", readableStream); // 分块写入，大小不限
for await (const chunk of pod.fs.createReadStream("/var/log/messages")) {
  // 只有读取了当前块，才会获取下一块
}
```

错误是带有类 POSIX 错误码的 `WebPodError`：`ENOENT`、`EEXIST`、`ENOTDIR`、`EISDIR`、`ENOTEMPTY`、`EACCES`、`ENOSPC`（存储已满）、`EXDEV`（跨挂载点重命名）等。

## 持久写入

`writeFile` 在文件写入存储后才 resolve（`durable`，默认 `true`）：客户机会对文件及其所在目录执行 fsync，工作区会同步，因此紧接着重新加载页面也不会丢失。`{ durable: false }` 则交给客户机的回写机制（几秒钟）。

在客户机的数据盘上，仿真环境下每次持久写入每个文件大约多花 37 毫秒。要写入大量文件时，请用 `{ durable: false }` 写入，最后调用一次 `pod.fs.sync()`（1000 个 1 KiB 的文件：持久写入需 48 秒，这种方式只需 14 秒）。写入 `/workspace` 两种方式的开销都很小。

```ts
for (const [path, text] of files) await pod.fs.writeFile(path, text, { durable: false });
await pod.fs.sync(); // 全部写入存储
```

页面被隐藏或关闭（`pagehide`）时，pod 也会写回客户机和 FS Worker 的数据；`pod.dispose()` 在 FS Worker 写回后才 resolve。从镜像的启动快照首次启动后不久，它还会等待快照的 RAM 存储完毕（[启动 pod](/zh-cn/docs/guides/booting/#释放)）。

## 监听变更

```ts
const watcher = await pod.fs.watch("/workspace", (events) => {
  for (const { type, path } of events) console.log(type, path); // "create" | "modify" | "delete" | "overflow"
}, { recursive: true, exclude: ["**/node_modules/*/**", "**/.git/objects/**"] });
await watcher.close();
```

客户机进程、宿主进程、页面以及其他标签页做出的变更都会成批到达：`/workspace` 和宿主共享目录（`/root`、`/tmp`）大约每 30 ms 最多送出一批。`exclude` 可以排除不需要的路径，例如依赖目录：变更的路径相对于被监视的路径匹配某个 glob，或者其所在的某个目录匹配时，该变更会被排除（以 `/` 开头的 glob 匹配绝对路径）。`*` 和 `?` 在一段之内匹配，包括以 `.` 开头的名称；`**` 匹配任意多段；`[abc]`、`[!abc]` 和 `{a,b}` 的含义与通常相同：VS Code 的 `files.watcherExclude` glob 可以原样使用。排除后为空的批次不会调用任何监听函数；在执行源中，被排除的变更不会传到应用的页面。`overflow` 事件表示 `path` 下有事件丢失：请重新扫描它。对客户机路径的监听在代理程序重启后会继续，并收到一个 `overflow` 事件。`<PodFileTree>` 就是基于 `watch` 构建的（[React](/zh-cn/docs/guides/react/)）。

## Tar 导入与导出

`exportTar` 和 `importTar` 读写任意 `PodFs` 目录树的 tar 归档（带 pax 头的 POSIX ustar：权限、修改时间、符号链接、长文件名和 UTF-8 文件名；也能读回 GNU 和 POSIX 格式的 tar）。可以用它们下载项目、上传模板，或在 pod 之间复制文件：

```ts
import { exportTar, importTar } from "@webpodjs/sdk";

const tar = await new Response(exportTar(pod.fs, "/workspace")).blob(); // 边流式输出边读取文件
const result = await importTar(other.fs, tar, "/workspace"); // { files, dirs, symlinks, skipped }；会跳过 ".."

// 直接写入 OPFS 文件，Safari 也可以：
await exportTar(pod.fs, "/workspace").pipeTo(await handle.createWritable());
```

`importTar` 以 `durable: false` 写入，最后同步一次。

## 快照

磁盘快照保存数据盘和 `/workspace`（按内容寻址且是增量的，因此快照只占用变化的部分）。`pod.snapshot(name, meta?)` 冻结客户机的数据文件系统（`engine.freezePaths`，默认 `["/data"]`），拍摄快照，然后解冻。

```ts
await pod.snapshot("after-install", { note: "deps installed" }); // { name, created, volumes, meta }

await pod.snapshots.list();                  // [{ name, created, volumes, meta }]
const file = await pod.snapshots.export("after-install"); // 一个 File，例如用于下载
await pod.snapshots.import(file, "copy");    // 导入到当前源的存储中
await pod.snapshots.delete("copy");
```

用快照启动 pod 即可恢复它：

```ts
// 使用 Vite 插件
const restored = await bootPod({ image: "node", id: "my-project", fs: { restore: "after-install" } });

// 使用 SDK
fsWorker(url, { ...spec, restore: "after-install" });
```

快照与拍摄它时的镜像绑定：在其他镜像上恢复会被拒绝。

内存快照（`pod.backend.snapshotMemory(name)`，通过 `engine.snapshot` 恢复）还会保存运行中的机器；内置镜像附带的则是启动快照（[启动 pod](/zh-cn/docs/guides/booting/#启动快照)）。

## 列出与删除 pod

pod 的存储会一直留在浏览器中，直到被删除。`Pod.listStorage` 列出有存储的 pod：它们的 id、此刻是否有标签页在使用，以及（传入 `sizes: true` 时）大约占用多少字节。`Pod.deleteStorage` 删除一个 pod 的存储：数据盘、工作区、主目录、快照和 pod CA。之后用这个 id 启动会从空开始。pod 正在使用中时（在本页或其他标签页中）它会拒绝（`EBUSY`），除非传入 `wait: true`。请先 dispose 该 pod。对于在执行源中运行过的 pod（`hostExec`），请传入它启动时使用的同一个 `executionOrigin`：

```ts
import { Pod } from "@webpodjs/sdk";

const pods = await Pod.listStorage({ sizes: true }); // [{ id: "my-workspace", inUse: false, bytes: 52428800 }, ...]
await pod.dispose();
await Pod.deleteStorage("my-workspace"); // { removed: ["webpod-pods/my-workspace", "webpod-ws/my-workspace", ...] }
```

`pod.dispose({ deleteStorage: true })` 一次完成这两步：先 dispose 该 pod，再在它运行的地方删除它的存储。源中各 pod 共享的分块（镜像缓存、启动快照的分块）会保留；FS Worker 会清理不再被任何 pod 引用的分块。

源中各 pod 共享的内容不属于任何一个 pod，`Pod.deleteStorage` 不会删除它们：镜像和快照的缓存，以及为所有 pod 只保存一份的 wpm 工具包（[工具包](/zh-cn/docs/guides/tools/#文件与-path)“文件与 PATH”）。`Pod.listSharedStorage` 列出这些工具包（`{ name, version, integrity, bytes, lastUsed, inUse }`），传入 `sizes: true` 时还给出缓存的字节数；`Pod.deleteSharedStorage` 删除工具包（`tools: true`，或它们的 integrity），此刻有标签页在用的除外。包被删除的 pod 会在下次运行其命令时重新下载它。两者都像上面一样接受 `executionOrigin`（0.6.0 起）：

```ts
const shared = await Pod.listSharedStorage({ sizes: true }); // { tools: [{ name: "@webpodjs/tool-cpython", bytes: 22300000, inUse: false, ... }], imageChunks, snapshotChunks }
await Pod.deleteSharedStorage({ tools: true }); // { removed: ["sha512-..."], inUse: [] }
```

## 临时 pod

用 `ephemeral: true` 启动的 pod 不保留任何东西。它的数据盘、工作区和主目录都在内存中，pod 被 dispose 或页面关闭后即消失。它不持有锁，所以即使 id 相同，每个标签页也会得到各自独立的 pod，`Pod.listStorage` 也永远不会列出它。适合用于嵌入和一次性沙箱。镜像和启动快照的下载仍会进入源级共享缓存，因此同一镜像的下一个 pod 启动更快；`ephemeral: { cache: false }` 会把这些也留在内存中，这样完全不会向浏览器存储写入任何内容。`maxBytes` 限制工作区和主目录各自最多能存放的数据量，超出后写入会以 `ENOSPC` 失败：

```ts
const pod = await bootPod({ image: "node-fast", ephemeral: { maxBytes: 512 << 20 } });
```

使用 `Pod.boot` 时，传入 `ephemeral`，并以数据形式（`{ url, init }`）给出 `engine.fs`，或者自己在 FS Worker 的 init 中加上 `ephemeral`；同时使用 `ephemeral` 和 `persist` 会得到 `EINVAL`。

## 存储配额

请申请持久化存储，以免浏览器逐出 pod 的数据：

```js
await navigator.storage.persist();
```

源的存储已满时，错误为 `ENOSPC`，在客户机中（`No space left on device`）和对 `pod.fs` 都是如此，而不是 `EIO`。各浏览器允许的配额以及 WebKit 的计算方式见[浏览器支持与存储](/zh-cn/docs/guides/browser-support/)。
