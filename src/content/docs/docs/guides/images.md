---
title: Images
description: The built-in images (base, node, node-fast, python), building images of your own from OCI images with webpod-build, hosting them on a CDN and boot snapshots.
sidebar:
  order: 10
---

## Built-in images

The built-in images are defined, built and released by [webpodjs/webpod-images](https://github.com/webpodjs/webpod-images): the images of WebPod `vX.Y.Z` are its release `vX.Y.Z`, with boot snapshots bound to the engine of webpodjs/webpod's release `vX.Y.Z`.

| Name | Source | Contents |
|---|---|---|
| `base` | `alpine:3.24` | busybox, apk, musl (the Alpine of `node` and `python`) |
| `node` | `node:24-alpine3.24` | Node.js 24 LTS, npm, npx, yarn 1, `pnpm`/`pnpx` through corepack (downloaded on first use), bash, git, ripgrep, `wpm` |
| `node-fast` | `node:24-alpine3.24` | `node` with host mode (experimental): `node` runs in the page when the pod has `hostExec` ([Host processes](/docs/guides/host-exec/)) |
| `python` | `python:3.12-alpine` | Python 3.12, pip, venv |

Each image pins its OCI source by digest. In `node`, `node` is a wrapper that starts Node.js with V8's tiers tuned for an emulated CPU (`--no-maglev --no-sparkplug` and higher TurboFan thresholds), so that the guest's JIT translates far less code (`vite` HMR 6.8 → 1.6 s). `WEBPOD_NODE_FLAGS` replaces the flags; set and empty, it turns them off:

```js
pod.spawn("node", args, { env: { WEBPOD_NODE_FLAGS: "" } });
```

The images have no `git`: install the WebAssembly build with `wpm install git` ([Tool packages](/docs/guides/tools/)).

`node` and `node-fast` also carry a boot snapshot of a 384 MiB guest (`boot-384m/`), which phones and tablets take ([Booting](/docs/guides/booting/#boot-snapshots)). `node-fast` declares the host shares `webpod-home` and `webpod-tmp`, and from 0.5 `webpod-trees`, through which the guest sees host processes' read-only trees ([Host processes](/docs/guides/host-exec/)).

### What an image is made of

| File | What |
|---|---|
| `root.erofs` | the root disk (EROFS, whole 4 KiB blocks) |
| `root.erofs.wpim` | its chunk manifest, for lazy loading and verification |
| `root.erofs.wpz` | the same chunks deflate-compressed for transport, about a third of the size; read instead when present |
| `root.erofs.prefetch.json` | optional boot profile: chunks to fetch ahead |
| `image.json` | the OCI config for the agent: `{ env, workingDir, user, entrypoint, cmd }` |
| `build.json` | digest, sizes, tool versions, host `shares`, `tools` |
| `boot/` | optional boot snapshot: `boot.json`, `devstate.bin`, `ram.img` and `data.img` as their `.wpim` and `.wpz` |
| `boot-<ram>m/` | optional boot snapshots of other guest RAMs, made as `boot/` (`boot-384m/`) |

Builds are reproducible: `SOURCE_DATE_EPOCH` defaults to the image's `created` time and the file system UUID derives from the config digest.

## Building an image of your own

`webpod-build` (`crates/webpod-build` in webpodjs/webpod) converts an OCI image into a WebPod image: it pulls the image, merges its layers (whiteouts, opaque directories, hard links), adds the WebPod conventions (`/.webpod/` for the agent, `/etc/webpod/image.json`, the pod CA's anchor directory) and makes the EROFS root disk.

```sh
git clone https://github.com/webpodjs/webpod && cd webpod
cargo build --release -p webpod-build          # needs Rust; mkfs.erofs (erofs-utils >= 1.7) at run time

./target/release/webpod-build build alpine:3.20 -o images/my-alpine
./target/release/webpod-build build ghcr.io/org/img@sha256:... -o images/my-image --env FOO=1 --add ./overlay
./target/release/webpod-build build docker-archive:image.tar -o images/from-docker   # docker save output
./target/release/webpod-build build oci:./layout -o images/from-layout              # OCI image layout
```

| Option | |
|---|---|
| `--platform os/arch` | default `linux/amd64` (the engine emulates x86-64) |
| `--creds user:pass` | registry credentials |
| `--add DIR` | a host directory put on top of the image (root-owned) |
| `--env KEY=VALUE` | a variable of the image's environment, over its OCI config's |
| `--share webpod-home\|webpod-tmp\|webpod-trees` | declares a share: host processes' `$HOME` and `/tmp`, or (from 0.5) their read-only trees for the guest; `node-fast` has all three |
| `--tools FILE` | a JSON list of `{ name, version, integrity, commands }`: tool packages the image's pods get launchers for |
| `--chunk-size BYTES`, `--compress ...`, `--mkfs PATH`, `--keep-tar` | build tuning |

Registry blobs are cached in `$WEBPOD_BUILD_CACHE` (default `~/.cache/webpod-build`). Other subcommands: `webpod-build prefetch` (merge boot traces into a prefetch list), `webpod-build manifest` (the chunk manifest of a block image), `webpod-build pack` (write `.wpz`; `build` and `snapshot` write it already).

Then point the Vite plugin at the directory, `webpod({ engine, images: { mine: "images/my-image" } })`, and boot it with `bootPod({ image: "mine" })`.

### Boot snapshots

```sh
webpod-build snapshot images/my-image --engine /path/to/webpod/engine
```

writes `images/my-image/boot/`: a snapshot of the guest booted and held by the engine's initramfs before the pod's data disk (an engine of 0.5 or later), made with native QEMU 8.2 (`qemu-system-x86_64`) on the engine's own command line, and checked by resuming it once. The image's pods then resume it instead of booting Linux, their later boots too, with their own data disk. Its defaults (`--ram 1024`, `--data 2048`, a NIC, a `/workspace`) are `bootPod`'s, so its pods match the snapshot (a pod's data disk must have `--data`'s size); `--no-net` is for pods without guest networking, `--cmdline` adds kernel arguments (default `init_on_free=1`), and `--warmup CMD` runs a command in the image before the snapshot (in a throwaway overlay of its root disk: no network) and keeps the page cache it filled (the `node` image uses `node -e 0`: node's first start after a resume then takes 6 s instead of 11).

A boot snapshot matches only that engine build and that machine: make it again with each new engine. With the built-in images, the webpod-images build does it (`ENGINE=/path/to/engine-dist sh build.sh`). For a variant of another guest RAM, run `snapshot` with `--ram` (384, say) and move the `boot/` it writes to `boot-384m/`, as webpod-images' build does for an image's `boot-variants`; pass both to the pod (`boot: [".../boot/", ".../boot-384m/"]`).

## Hosting images

An image is `root.erofs` (the disk), `root.erofs.wpim` (its chunk manifest), optionally `root.erofs.wpz` (the same chunks deflate-compressed, about a third of the size, read instead when present), `root.erofs.prefetch.json` (boot profile) and `boot/` (a boot snapshot). The FS Worker reads the disk lazily with HTTP Range requests, verifies every chunk against the manifest and caches it in OPFS, so the host needs Range support (all static hosts and object stores have it) and nothing else. Images are large (node: 175 MB, 60 MB packed): host them once on a CDN rather than in every build, with CORS for the app's origin:

```
Access-Control-Allow-Origin: https://app.example
Access-Control-Expose-Headers: Content-Range, Content-Length
```

(`Range` with a single range is a CORS-safelisted header: no preflight.) Then point the pod at it:

```js
await bootPod({
  image: "node",
  fs: { imageUrl: "https://cdn.example/images/node/root.erofs", manifestUrl: "https://cdn.example/images/node/root.erofs.wpim" },
});
```

Files are content-addressed through the manifest: cache them forever and publish a new image under a new path. Boot snapshots (`webpod-build snapshot`, [`docs/design/snapshot.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/snapshot.md)) go next to the image in `boot/`, with the same CORS headers: `boot.json`, `devstate.bin`, and `ram.img` / `data.img` as their `.wpim` and `.wpz` (the raw files are sparse and only a fallback). They are tied to the engine build: make them again with each new engine, and pass their URL with the image's (`bootPod({..., boot: "https://cdn.example/images/node/boot/" })`). A pod resumes one at every boot (0.5's are taken before the pod's data disk is mounted): its first boot with the snapshot's data disk, later ones with its own, whose size must be the snapshot's (`webpod-build snapshot --data`, default 2 GiB as `bootPod`'s `dataSize`; another size boots cold), once the snapshot is in the pod's storage. The first boot after an image's snapshot changed boots cold from the cached image and fetches the new snapshot in the background, at low priority, for the next boot. Variants of another guest RAM go next to it (`boot-384m/`: `webpod-build snapshot --ram 384` writes `boot/`, which is then moved there, as webpod-images' `build.sh` does for an image's `boot-variants`): pass them all (`boot: [".../boot/", ".../boot-384m/"]`) and the SDK takes the one of `memory`, else on a phone or tablet the one of the least memory. An image whose `build.json` has `shares` (`node-fast`: `["webpod-home", "webpod-tmp"]`, host processes' `$HOME` and `/tmp`) took its boot snapshot with those 9P devices: give them to its FS Worker (`init.shares`; `bootPod` does it), or the snapshot does not resume (the SDK says so in the log) and the pod boots cold.
