---
title: 概览
description: WebPod 文档：快速开始、指南、API 参考和发布日志。
---

**WebPod** 在浏览器标签页中运行未经修改的 x86-64 Linux 容器镜像：启动一个 pod，在其中运行进程和终端，读写它的文件，并显示它运行的服务器，而服务器上只需要静态文件。

## 快速开始

- [简介](/zh-cn/docs/start/introduction/)：WebPod 是什么，可以用它构建什么。
- [快速开始](/zh-cn/docs/start/quickstart/)：在 Vite 应用中运行一个带终端和 Web 服务器的 pod。
- [核心概念](/zh-cn/docs/start/concepts/)：引擎、镜像、各 Worker、存储、宿主进程、预览源和执行源。

## 指南

| | |
|---|---|
| [启动 pod](/zh-cn/docs/guides/booting/) | 软件包和资源、`bootPod` 与 `Pod.boot`、客户机就绪之前（`waitFor`）、把 pod 共享给另一个页面、隔离、启动快照 |
| [进程与终端](/zh-cn/docs/guides/processes/) | `pod.exec`、`pod.spawn`、PTY、输出缓冲、代理程序重启 |
| [文件与快照](/zh-cn/docs/guides/files/) | 存储层、`pod.fs`、变更监听、tar、快照、列出与删除 pod、临时 pod |
| [网络](/zh-cn/docs/guides/networking/) | 出站流量、CORS 代理和中继、路由、DNS、局域网中的 pod |
| [预览](/zh-cn/docs/guides/previews/) | `pod.net.expose`、`pod.fetch`、WebSocket 与 Cookie、预览源与隔离 |
| [宿主进程](/zh-cn/docs/guides/host-exec/) | 在浏览器的 JavaScript 引擎上运行 `node`、`npm` 和 `npx`；纯宿主 pod 及其终端和 shell、调试 |
| [工具包](/zh-cn/docs/guides/tools/) | `wpm`：git、ripgrep、jq、sqlite、Python、PostgreSQL、Valkey、PHP、DuckDB、pandoc |
| [React](/zh-cn/docs/guides/react/) | `PodProvider`、`PodTerminal`、`PodPreview`、`PodFileTree`、钩子 |
| [Vite 插件](/zh-cn/docs/guides/vite-plugin/) | 资源、`bootPod`、开发用中继、预览源和执行源 |
| [镜像](/zh-cn/docs/guides/images/) | 内置镜像、`webpod-build`、托管、启动快照 |
| [部署](/zh-cn/docs/guides/deployment/) | 响应头、没有跨源隔离时、构建产物、发布资产 |
| [执行源](/zh-cn/docs/guides/execution-origin/) | 让 pod 与应用的源隔离运行 |
| [自托管共享源](/zh-cn/docs/guides/self-hosting/) | 你自己的 webpodexec.top 和 webpodsandbox.top |
| [浏览器支持与存储](/zh-cn/docs/guides/browser-support/) | 浏览器、OPFS、配额、往返缓存、浏览器清除的存储 |

## 参考

- [`@webpodjs/sdk`](/zh-cn/docs/reference/sdk/)
- [`@webpodjs/react`](/zh-cn/docs/reference/react/)
- [`@webpodjs/vite-plugin`](/zh-cn/docs/reference/vite-plugin/)

## 资源

- [常见问题与故障排查](/zh-cn/docs/resources/faq/)
- [升级到 0.9](/zh-cn/docs/resources/upgrade-0-9/)、[升级到 0.8](/zh-cn/docs/resources/upgrade-0-8/)、[升级到 0.7](/zh-cn/docs/resources/upgrade-0-7/)、[升级到 0.6](/zh-cn/docs/resources/upgrade-0-6/)、[升级到 0.5](/zh-cn/docs/resources/upgrade-0-5/)、[升级到 0.4](/zh-cn/docs/resources/upgrade-0-4/)、[升级到 0.3](/zh-cn/docs/resources/upgrade-0-3/)
- [发布日志](/zh-cn/docs/release-notes/)
- 源代码：[webpodjs/webpod](https://github.com/webpodjs/webpod)，及其[开发者指南](https://github.com/webpodjs/webpod/blob/main/docs/contributing/development.zh-CN.md)和[设计文档](https://github.com/webpodjs/webpod/tree/main/docs/design)
- 相关仓库：[webpod-images](https://github.com/webpodjs/webpod-images)（内置镜像）、[webpod-examples](https://github.com/webpodjs/webpod-examples)（示例应用和演示站点 [webpod.top](https://webpod.top)）、[webpod-tools](https://github.com/webpodjs/webpod-tools)（工具包）、[webpod-exec](https://github.com/webpodjs/webpod-exec) 和 [webpod-sandbox](https://github.com/webpodjs/webpod-sandbox)（共享源）、[webpod-edge](https://github.com/webpodjs/webpod-edge)（Cloudflare 上的中继和 CORS 代理）
