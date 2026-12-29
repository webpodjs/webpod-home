---
title: 镜像
description: 内置镜像（base、node、node-fast、python）、用 webpod-build 从 OCI 镜像构建自己的镜像、在 CDN 上托管镜像，以及启动快照。
sidebar:
  order: 10
---

## 内置镜像

内置镜像由 [webpodjs/webpod-images](https://github.com/webpodjs/webpod-images) 定义、构建和发布：WebPod `vX.Y.Z` 的镜像就是它的 `vX.Y.Z` 版本，其中的启动快照绑定到 webpodjs/webpod 的 `vX.Y.Z` 版本的引擎。

| 名称 | 来源 | 内容 |
|---|---|---|
| `base` | `alpine:3.24` | busybox、apk、musl（`node` 和 `python` 所基于的 Alpine） |
| `node` | `node:24-alpine3.24` | Node.js 24 LTS、npm、npx、yarn 1、通过 corepack 提供的 `pnpm`/`pnpx`（首次使用时下载）、bash、git、ripgrep、`wpm` |
| `node-fast` | `node:24-alpine3.24` | 带宿主模式（实验性）的 `node`：pod 启用 `hostExec` 时，`node` 在页面中运行（[宿主进程](/zh-cn/docs/guides/host-exec/)） |
| `python` | `python:3.12-alpine` | Python 3.12、pip、venv |

每个镜像都按 digest 固定其 OCI 来源。在 `node` 中，`node` 是一个包装器，它以针对仿真 CPU 调整过的 V8 分层编译参数启动 Node.js（`--no-maglev --no-sparkplug` 以及更高的 TurboFan 阈值），使客户机的 JIT 需要翻译的代码少得多（`vite` HMR 从 6.8 秒降到 1.6 秒）。`WEBPOD_NODE_FLAGS` 可替换这些参数；设置为空则关闭它们：

```js
pod.spawn("node", args, { env: { WEBPOD_NODE_FLAGS: "" } });
```

镜像中没有 `git`：用 `wpm install git` 安装其 WebAssembly 构建（[工具包](/zh-cn/docs/guides/tools/)）。

`node` 和 `node-fast` 还带有一个客户机内存为 384 MiB 的启动快照（`boot-384m/`），手机和平板会使用它（[启动 pod](/zh-cn/docs/guides/booting/#启动快照)）。`node-fast` 声明了宿主共享 `webpod-home` 和 `webpod-tmp`，自 0.5 起还有 `webpod-trees`，客户机通过它看到宿主进程的只读树（[宿主进程](/zh-cn/docs/guides/host-exec/)）。

### 镜像由什么组成

| 文件 | 内容 |
|---|---|
| `root.erofs` | 根磁盘（EROFS，以完整的 4 KiB 块组成） |
| `root.erofs.wpim` | 它的分块清单，用于延迟加载和校验 |
| `root.erofs.wpz` | 用 deflate 压缩、用于传输的相同分块，大小约为三分之一；存在时优先读取 |
| `root.erofs.prefetch.json` | 可选的启动配置文件：需要提前获取的分块 |
| `image.json` | 供代理程序使用的 OCI 配置：`{ env, workingDir, user, entrypoint, cmd }` |
| `build.json` | digest、大小、工具版本、宿主共享 `shares`、`tools` |
| `boot/` | 可选的启动快照：`boot.json`、`devstate.bin`，以及 `ram.img` 和 `data.img` 的 `.wpim` 与 `.wpz` |
| `boot-<ram>m/` | 可选的其他客户机内存下的启动快照，制作方式与 `boot/` 相同（`boot-384m/`） |

构建是可复现的：`SOURCE_DATE_EPOCH` 默认取镜像的 `created` 时间，文件系统 UUID 由配置的 digest 派生。

## 构建自己的镜像

`webpod-build`（webpodjs/webpod 中的 `crates/webpod-build`）把 OCI 镜像转换为 WebPod 镜像：它拉取镜像，合并各层（whiteout、不透明目录、硬链接），加入 WebPod 的约定（供代理程序使用的 `/.webpod/`、`/etc/webpod/image.json`、pod CA 的锚点目录），并生成 EROFS 根磁盘。

```sh
git clone https://github.com/webpodjs/webpod && cd webpod
cargo build --release -p webpod-build          # 需要 Rust；运行时需要 mkfs.erofs（erofs-utils >= 1.7）

./target/release/webpod-build build alpine:3.20 -o images/my-alpine
./target/release/webpod-build build ghcr.io/org/img@sha256:... -o images/my-image --env FOO=1 --add ./overlay
./target/release/webpod-build build docker-archive:image.tar -o images/from-docker   # docker save 的输出
./target/release/webpod-build build oci:./layout -o images/from-layout              # OCI 镜像布局
```

| 选项 | |
|---|---|
| `--platform os/arch` | 默认 `linux/amd64`（引擎仿真的是 x86-64） |
| `--creds user:pass` | 镜像仓库凭据 |
| `--add DIR` | 叠加到镜像之上的宿主机目录（属主为 root） |
| `--env KEY=VALUE` | 镜像环境中的变量，覆盖其 OCI 配置中的值 |
| `--share webpod-home\|webpod-tmp\|webpod-trees` | 声明共享：宿主进程的 `$HOME` 和 `/tmp`，或（自 0.5 起）供客户机使用的宿主进程只读树；`node-fast` 三者都有 |
| `--tools FILE` | `{ name, version, integrity, commands }` 的 JSON 列表：该镜像的 pod 会获得这些工具包的启动器 |
| `--chunk-size BYTES`、`--compress ...`、`--mkfs PATH`、`--keep-tar` | 构建调优 |

镜像仓库的 blob 缓存在 `$WEBPOD_BUILD_CACHE`（默认 `~/.cache/webpod-build`）。其他子命令：`webpod-build prefetch`（把启动跟踪合并为预取列表）、`webpod-build manifest`（块镜像的分块清单）、`webpod-build pack`（写出 `.wpz`；`build` 和 `snapshot` 已经会写出它）。

然后把 Vite 插件指向该目录：`webpod({ engine, images: { mine: "images/my-image" } })`，再用 `bootPod({ image: "mine" })` 启动它。

### 启动快照

```sh
webpod-build snapshot images/my-image --engine /path/to/webpod/engine
```

会写出 `images/my-image/boot/`：客户机启动后、由引擎的 initramfs 停在挂载 pod 数据盘之前时的快照（需要 0.5 或更新的引擎）。它用原生 QEMU 8.2（`qemu-system-x86_64`）按引擎自身的命令行制作，并通过恢复一次进行检查。此后该镜像的 pod 会恢复这个快照，而不是启动 Linux，之后的启动也会，并使用 pod 自己的数据盘。它的默认值（`--ram 1024`、`--data 2048`、一块网卡、一个 `/workspace`）与 `bootPod` 的一致，因此它的 pod 与快照匹配（pod 的数据盘大小必须等于 `--data`）；`--no-net` 用于没有客户机网络的 pod，`--cmdline` 追加内核参数（默认 `init_on_free=1`），`--warmup CMD` 在快照前于镜像中运行一条命令（在其根磁盘的一次性 overlay 中：没有网络），并保留它填充的页缓存（`node` 镜像使用 `node -e 0`：恢复后 node 的首次启动从 11 秒缩短到 6 秒）。

启动快照只与制作它的引擎构建和机器配置匹配：每个新引擎都要重新制作。内置镜像由 webpod-images 的构建完成这一步（`ENGINE=/path/to/engine-dist sh build.sh`）。要制作其他客户机内存的变体，请带 `--ram`（例如 384）运行 `snapshot`，再把它写出的 `boot/` 移到 `boot-384m/`，webpod-images 的构建对镜像的 `boot-variants` 就是这样做的；然后把两者都传给 pod（`boot: [".../boot/", ".../boot-384m/"]`）。

## 托管镜像

一个镜像包括 `root.erofs`（磁盘）、`root.erofs.wpim`（它的块清单），可选的 `root.erofs.wpz`（同样的块经过 deflate 压缩，大约是原大小的三分之一，存在时优先读取它）、`root.erofs.prefetch.json`（启动剖析）和 `boot/`（启动快照）。FS Worker 通过 HTTP Range 请求按需读取磁盘，对照清单校验每个块，并将其缓存到 OPFS 中，所以主机只需要支持 Range（所有静态主机和对象存储都支持），别无其他要求。镜像很大（node：175 MB，打包后 60 MB）：把它们在 CDN 上托管一次，而不是放进每次构建，并为应用的源配置 CORS：

```
Access-Control-Allow-Origin: https://app.example
Access-Control-Expose-Headers: Content-Range, Content-Length
```

（只含单个范围的 `Range` 是 CORS 安全列表中的请求头：不会触发预检。）然后让 pod 指向它：

```js
await bootPod({
  image: "node",
  fs: { imageUrl: "https://cdn.example/images/node/root.erofs", manifestUrl: "https://cdn.example/images/node/root.erofs.wpim" },
});
```

文件通过清单按内容寻址：可以永久缓存它们，新镜像发布到新的路径下。启动快照（`webpod-build snapshot`，[`docs/design/snapshot.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/snapshot.md)）放在镜像旁边的 `boot/` 中，使用同样的 CORS 头：`boot.json`、`devstate.bin`，以及 `ram.img` / `data.img` 的 `.wpim` 和 `.wpz`（原始文件是稀疏文件，只作后备）。其他 guest 内存的变体放在它旁边（`boot-384m/`：`webpod-build snapshot --ram 384` 写出的是 `boot/`，再把它移到那里，webpod-images 的 `build.sh` 对镜像的 `boot-variants` 就是这样做的）：把它们都传入（`boot: [".../boot/", ".../boot-384m/"]`），SDK 会选与 `memory` 相同的那个，未给出时在手机或平板上选内存最小的那个。它们与引擎构建绑定：每个新引擎都要重新制作，并将其 URL 与镜像的一起传入（`bootPod({..., boot: "https://cdn.example/images/node/boot/" })`）。pod 每次启动都会从它恢复（0.5 的快照在挂载 pod 的数据盘之前拍摄）：首次启动使用快照的数据盘，之后的启动使用 pod 自己的数据盘，其大小必须与快照的相同（`webpod-build snapshot --data`，默认 2 GiB，与 `bootPod` 的 `dataSize` 相同；大小不同时冷启动），前提是快照已在 pod 的存储中。镜像的快照更新后的首次启动，会使用已缓存的镜像冷启动，并以低优先级在后台获取新快照，供下次启动使用。如果镜像的 `build.json` 中有 `shares`（`node-fast`：`["webpod-home", "webpod-tmp"]`，即宿主进程的 `$HOME` 和 `/tmp`），它的启动快照是带着这些 9P 设备制作的：要把它们交给它的 FS Worker（`init.shares`；`bootPod` 会这样做），否则快照无法恢复（SDK 会在日志中说明），pod 将冷启动。
