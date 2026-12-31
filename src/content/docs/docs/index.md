---
title: Overview
description: WebPod documentation, getting started, guides, API reference and release notes.
---

**WebPod** runs unmodified x86-64 Linux container images inside a browser tab: boot a pod, run processes and terminals in it, read and write its files, and show the servers it runs, with nothing but static files on the server.

## Getting started

- [Introduction](/docs/start/introduction/): what WebPod is and what you can build with it.
- [Quick start](/docs/start/quickstart/): a pod with a terminal and a web server in a Vite app.
- [Concepts](/docs/start/concepts/): the engine, images, Workers, storage, host processes, preview and execution origins.

## Guides

| | |
|---|---|
| [Booting a pod](/docs/guides/booting/) | packages and assets, `bootPod` and `Pod.boot`, before the guest is up (`waitFor`), sharing a pod with another page, isolation, boot snapshots |
| [Processes and terminals](/docs/guides/processes/) | `pod.exec`, `pod.spawn`, PTYs, output buffering, agent restarts |
| [Files and snapshots](/docs/guides/files/) | storage layers, `pod.fs`, watching, tar, snapshots, listing and deleting pods, ephemeral pods |
| [Networking](/docs/guides/networking/) | egress, CORS proxy and relay, routes, DNS, pods on a LAN |
| [Previews](/docs/guides/previews/) | `pod.net.expose`, `pod.fetch`, WebSockets and cookies, preview origins and isolation |
| [Host processes](/docs/guides/host-exec/) | `node`, `npm` and `npx` on the browser's JavaScript engine; host-only pods, their terminals and shell, debugging |
| [Tool packages](/docs/guides/tools/) | `wpm`: git, ripgrep, jq, sqlite, Python, PostgreSQL, Valkey, PHP, DuckDB, pandoc |
| [React](/docs/guides/react/) | `PodProvider`, `PodTerminal`, `PodPreview`, `PodFileTree`, hooks |
| [Vite plugin](/docs/guides/vite-plugin/) | assets, `bootPod`, dev relay, preview and execution origins |
| [Images](/docs/guides/images/) | built-in images, `webpod-build`, hosting, boot snapshots |
| [Deploying](/docs/guides/deployment/) | headers, without cross-origin isolation, build output, release assets |
| [Execution origin](/docs/guides/execution-origin/) | running pods apart from the app's origin |
| [Self-hosting the shared origins](/docs/guides/self-hosting/) | your own webpodexec.top and webpodsandbox.top |
| [Browser support and storage](/docs/guides/browser-support/) | browsers, OPFS, quotas, the back/forward cache, storage the browser cleared |

## Reference

- [`@webpodjs/sdk`](/docs/reference/sdk/)
- [`@webpodjs/react`](/docs/reference/react/)
- [`@webpodjs/vite-plugin`](/docs/reference/vite-plugin/)

## Resources

- [FAQ and troubleshooting](/docs/resources/faq/)
- [Upgrading to 0.9](/docs/resources/upgrade-0-9/), [to 0.8](/docs/resources/upgrade-0-8/), [to 0.7](/docs/resources/upgrade-0-7/), [to 0.6](/docs/resources/upgrade-0-6/), [to 0.5](/docs/resources/upgrade-0-5/), [to 0.4](/docs/resources/upgrade-0-4/), [to 0.3](/docs/resources/upgrade-0-3/)
- [Release notes](/docs/release-notes/)
- Source code: [webpodjs/webpod](https://github.com/webpodjs/webpod), with its [developer guide](https://github.com/webpodjs/webpod/blob/main/docs/contributing/development.md) and [design documents](https://github.com/webpodjs/webpod/tree/main/docs/design)
- Related repositories: [webpod-images](https://github.com/webpodjs/webpod-images) (built-in images), [webpod-examples](https://github.com/webpodjs/webpod-examples) (example apps and the [webpod.top](https://webpod.top) demo), [webpod-tools](https://github.com/webpodjs/webpod-tools) (tool packages), [webpod-exec](https://github.com/webpodjs/webpod-exec) and [webpod-sandbox](https://github.com/webpodjs/webpod-sandbox) (the shared origins), [webpod-edge](https://github.com/webpodjs/webpod-edge) (the relay and CORS proxy on Cloudflare)
