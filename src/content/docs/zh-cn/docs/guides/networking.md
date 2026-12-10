---
title: 网络
description: 通过 fetch() 和 WebSocket 的客户机出站流量、CORS 代理与 L4 中继、路由、DNS，以及 pod 之间的互相通信。
sidebar:
  order: 4
---

每个 pod 都有自己的网络：net Worker（`@webpodjs/net-worker`）在页面中运行它的 TCP/IP 协议栈、DHCP 和 DNS。客户机（以及宿主进程）发出的流量经由浏览器发送，所以 pod 能访问的就是页面能访问的，不多也不少；除非你加上 CORS 代理或中继。

| 流量 | 默认路由 | 借助额外的基础设施 |
|---|---|---|
| HTTP 与 HTTPS | 浏览器的 `fetch()`（支持 CORS 的服务器） | CORS 代理：用于不支持 CORS 或需要凭据的服务器 |
| WebSocket | 浏览器的 `WebSocket` | |
| 原始 TCP 和 UDP（`ssh`、`psql`、`nc`、发往指定服务器的 DNS） | 拒绝 | L4 中继 |
| pod 到 pod | 页面局域网（`network.lan`） | |

网络通过 `network` 配置，即 `bootPod({ network })` 或 `Pod.boot({ network })`；`network: false`（`bootPod`）启动一个没有网络的 pod。完整的选项列表见 [SDK 参考](/zh-cn/docs/reference/sdk/#networkoptions)。

默认情况下，客户机（guest，pod 中仿真的 Linux）的 HTTP(S) 请求通过浏览器的 `fetch()` 发出（HTTPS 由 pod CA 拦截，代理程序会把该 CA 安装到客户机的信任库中，因此 `curl`、npm、pip 和 git 无需额外参数），WebSocket 升级则通过浏览器的 `WebSocket` 发出。这样只能访问允许应用源的服务器（CORS）。请求带的是浏览器的 `User-Agent`，而不是客户机中工具（`curl`、`pip` 等）的：Chromium 从不发送页面设置的 User-Agent，而在 Firefox 和 Safari 中设置它会让每个请求都需要预检；CORS 代理路由会传递客户机的 User-Agent。所有这些都通过 `network` 配置（`bootPod({ network })` 或 `Pod.boot({ network })`；参考：[`packages/net-worker/README.md`](https://github.com/webpodjs/webpod/blob/main/packages/net-worker/README.md)）。

这些请求来自应用的页面，因此也能访问应用自身的源（同源：无需 CORS 即可读取响应；从不发送 cookie）、`localhost` 和用户的本地网络，并且带有应用的 `Origin`。WebSocket 完全不受 CORS 限制。目前没有内置过滤：运行不受信任代码的 pod 应使用 `mode: "none"`，并为它可以访问的每个主机配置一条路由（webpod-examples 的 `agent-sandbox`），信任应用 `Origin` 的服务也不应只依赖它。

## CORS 代理和中继

对于没有 CORS 的服务器（软件包注册表、git 托管、大多数 API），部署 CORS 代理；对于原始 TCP 和 UDP（数据库、SSH、基于 SSH 的 git、发往指定服务器的 DNS），部署 L4 中继。两者都接受由你的后端为其已认证用户签发的令牌（[`docs/design/relay-protocol.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/relay-protocol.md) 的“Issuing tokens”），因此只有你的应用的用户才能使用它们。

| 部署方式 | 方法 |
|---|---|
| Cloudflare（两者） | [webpod-edge](https://github.com/webpodjs/webpod-edge)：使用它的 Deploy to Cloudflare 按钮，或在其检出目录中执行 `npm ci && npx wrangler secret put RELAY_SECRET && npx wrangler secret put CORS_SECRET && npm run deploy`；在它的 `wrangler.toml` 中设置 `ALLOWED_ORIGINS`。不支持 UDP（Workers 没有 UDP 套接字）。 |
| 自托管中继 | `webpod-relay serve --listen 0.0.0.0:8790 --secret-env WEBPOD_RELAY_SECRET`（`crates/webpod-relay`，其中有 `Dockerfile`），放在 TLS 终结器后面以提供 `wss://`；支持 TCP 和 UDP |
| 自托管 CORS 代理 | `webpod-cors-proxy --listen 0.0.0.0:8791 --secret-env WEBPOD_CORS_SECRET --allow-origin https://app.example`（`crates/webpod-cors-proxy`） |

两者都会在 DNS 解析后拒绝私有、回环、链路本地和元数据地址（SSRF；[`docs/design/relay-protocol.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/relay-protocol.md) §5）。`--allow-private` 解除这一限制，仅用于开发机；令牌的 `allow` 声明可以缩小单个用户能访问的范围。

```js
await bootPod({
  image: "node",
  network: {
    corsProxy: { url: "https://edge.example", token }, // the client adds /v1/fetch
    relay: { url: "wss://edge.example/v1/connect", getToken: () => fetch("/api/relay-token").then((r) => r.text()) },
    routes: [
      { host: "npm.example.com", via: "cors-proxy" }, // a private registry (Authorization)
      { host: "github.com", protocol: "tls", via: "relay" }, // HTTPS tunnelled end to end (git)
      { host: "8.8.8.8", ports: 53, protocol: "udp", via: "relay" }, // DNS to a chosen server
    ],
  },
});
```

公开的软件包无需代理即可用 npm 和 pip 安装：默认情况下，npm 和 PyPI 的注册表（`registry.npmjs.org`、`registry.yarnpkg.com`、`pypi.org`、`files.pythonhosted.org`）通过 `fetch()` 访问，并带有 `stripHeaders: "non-safelisted"`，即只发送 CORS 安全列表中的请求头。这些注册表对简单请求回应 `Access-Control-Allow-Origin: *`，但拒绝包管理器自己的请求头（`npm-session`、`Cache-Control` 等）会触发的预检。其他所有请求头都会被丢弃，包括 `Authorization`：对于私有包或 `npm publish`，请把注册表路由到 CORS 代理（`{ host: "registry.npmjs.org", via: "cors-proxy" }`；你的路由优先）。其他拒绝预检的源也可以在 `via: "fetch"` 路由上使用同样的选项。

有中继时，原始 TCP 和 UDP 默认走中继（`ssh`、`psql`、`nc`）；DNS 仍由 pod 处理（假 IP，使 HTTP 路由继续有效），除非有路由把 53 端口发往别处。`mode: "none"` 关闭这些默认行为：只有路由中的主机可以访问，适合运行不受信任代码的沙箱。

有中继时，pod 还能查询 A 和 AAAA 以外的 DNS 记录（SRV、TXT、MX、CAA 等：`mongodb+srv://` 连接字符串、`dig -t txt`、宿主进程中的 `dns.resolveSrv`）：网关通过中继以 TCP 上的 DNS 向 `network.dns.upstream`（默认 `9.9.9.9:53`，Quad9）查询这些记录，并缓存应答（按其 TTL，最长 5 分钟；无数据的应答最长 1 分钟）。A 和 AAAA 记录仍是 pod 自己的（假 IP），会从应答中去掉。中继的目标策略必须允许访问上游的 53 端口（`webpod-relay` 和 Cloudflare 中继默认允许；令牌的 `allow` 列表必须包含它，[`docs/design/relay-protocol.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/relay-protocol.md) §5）；如果被拒绝，查询会立即失败（SERVFAIL；宿主进程中为 ESERVFAIL，设置 `WEBPOD_NODE_TRACE=1` 可看到原因）。它遵循路由，因为它本身就是一条到上游的 TCP 连接：拒绝它的规则（`{ host: "9.9.9.9", via: "deny" }`、一条 `*` 规则），或者 `mode: "none"` 且没有把它发往中继的路由，都会关闭这一功能。隐私：查询的名称会发给中继的运营方和上游解析器，后者看到的是中继的地址，而不是用户的地址。`network.dns: false` 让这些查询留在 pod 内（没有这类记录，与没有中继时相同）。

端到端隧道传输的 TLS（`protocol: "tls", via: "relay"`）会对照客户机的公共根证书校验，而不是 pod CA。OpenSSL 客户端通过 `SSL_CERT_DIR` 在 `/etc/webpod/certs` 中找到它们，代理程序在为系统证书包建立索引后会设置该变量（`SSL_CERT_FILE` 只指向 pod CA，这样每次启动只解析一个证书，而不是整个证书包，在仿真下约为 1.7 秒）。只读取 `SSL_CERT_FILE` 而不读取 `SSL_CERT_DIR` 的客户端只信任 pod CA，在这类路由上会失败：请为它指定完整的证书包（Debian 和 Alpine 上为 `/etc/ssl/certs/ca-certificates.crt`）。

开发时可以在本机运行中继（`cargo run -p webpod-relay -- serve --listen 127.0.0.1:8790 --secret-env WEBPOD_RELAY_SECRET`）；使用 `@webpodjs/vite-plugin` 的 `devRelay` 时由开发服务器签发令牌（`bootPod({ network: { relay: devRelay } })`，见 webpod-examples 的 `agent-sandbox`），否则用 `webpod-relay token --secret-env WEBPOD_RELAY_SECRET --sub dev` 签发。切勿在构建出的页面中包含令牌或密钥。

## pod 之间互相通信

同一页面中 `network.lan` 相同的 pod 可以通过主机名以任何协议互相访问（`psql -h db`、`curl http://api:8000`），每个 pod 都有一个由其 `hostname` 派生的稳定地址。`lan: { name, allow: ["db:5432"] }` 限制一个 pod 能打开的连接，例如只允许某个代理的 pod 访问一个服务。这类流量不会离开页面。
