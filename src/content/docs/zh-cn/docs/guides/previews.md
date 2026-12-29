---
title: 预览
description: 用 pod.net.expose 在 iframe 中显示 pod 内运行的服务器，用 pod.fetch 调用它们，并把预览隔离在独立的源上。
sidebar:
  order: 5
---

## 访问 pod 中的服务器

在 pod 中监听的服务器，无论运行在客户机中还是作为宿主进程，都可以通过三种方式从页面访问：

```ts
// iframe：由预览 service worker 提供的 URL
const url = await pod.net.expose(5173, preview); // preview 来自 virtual:webpod，或传入 ExposeOptions
iframe.src = url;

// 在应用中对它调用 fetch()
const res = await pod.fetch("http://localhost:8000/api/health", { method: "GET" });

// 原始 TCP 连接
const sock = await pod.net.connect(6379); // { readable, writable, abort() }；没有程序监听时为 ECONNREFUSED

// 撤销某个预览：其 URL（包括已打开的预览）返回 503，与未暴露的 pod 相同；其他端口的预览不受影响
pod.net.unexpose(5173);
```

在 React 中，`<PodPreview port={5173} />` 会等待端口开始接受连接，然后显示它（[React](/zh-cn/docs/guides/react/)）。

对已撤销的端口再次调用 `expose`，会在同一个 URL 上重新提供它；`pod.dispose()` 会撤销该 pod 的所有预览。

`pod.fetch("https://localhost:PORT/...")` 发送同样的请求，和页面的所有连接一样是明文：宿主进程的 TLS 服务器可以接收它，客户机中的 TLS 服务器则不行。

### WebSocket 与 Cookie

连接 pod 中服务器的 WebSocket：`pod.net.webSocket(url, protocols?, { headers }?)`，接口与浏览器的 WebSocket 相同（页面自己的 `WebSocket` 连不到 pod 的回环地址）：

```ts
const ws = pod.net.webSocket("ws://localhost:8000/socket");
ws.binaryType = "arraybuffer";
ws.onmessage = (e) => console.log(e.data);
ws.onopen = () => ws.send("hello");
```

`pod.fetch` 与 `pod.net.webSocket` 共用 pod 的 Cookie 存储 `pod.net.cookies`：pod 中服务器设置的 Cookie（`Set-Cookie`）会像浏览器那样发回给它（按主机和端口、路径、过期时间；`Secure` 的只发往 `https://localhost`），在 `Pod` 对象存在期间一直保留。浏览器的 `fetch()` 做不到这一点：`Cookie` 和 `Set-Cookie` 不允许页面设置或读取，所以 `Response` 上也没有。用 Cookie 登录客户端的服务器（登录地址返回一个 Cookie）通过 pod 也能像在浏览器标签页中一样工作。`pod.fetch` 不跟随重定向：3xx 就是它的结果。

### 监听中的端口

要列出 pod 中进程正在监听的端口，并在端口打开或关闭时得到通知（例如 IDE 的端口转发），可以使用 `pod.net.listening()` 和 `pod.net.on("listen" | "close")`：

```ts
// 新的监听函数会先收到所有已经打开的端口，然后是之后的每次变化
const off = pod.net.on("listen", ({ port, address, runner, pid, command }) => showPort(port, command));
pod.net.on("close", ({ port }) => hidePort(port));
const open = await pod.net.listening(); // [{ port: 5173, address: "::", runner: "host", pid: 32770, command: "node ..." }]
```

宿主进程的端口总会上报。客户机中进程的端口需要一个能监视监听套接字的代理程序（带 `listen-watch` 的镜像，自 0.4 起），并且只在有函数监听这些事件时才会监视。代理程序在客户机中代为占用的宿主进程端口只上报一次，作为宿主进程的端口。

### 预览 service worker 做了什么

- 预览文档中以绝对路径引用的子资源和链接会被路由到同一个 pod 和端口；指向客户机的 `Location` 响应头会被改写。
- HTML 文档会注入一个小的垫片（`__webpod/__shim.js`），把指向预览源（如 Vite HMR 端点这类绝对路径）或 `localhost:PORT` 的 WebSocket 发往客户机；其他 URL 使用浏览器的 WebSocket。
- 响应带有 `Cross-Origin-Embedder-Policy`，以便在跨源隔离的页面中加载；合成响应无法设置 `Set-Cookie`，该响应头会被丢弃。
- 拥有该 pod 的页面关闭后，预览返回 503 `Pod not running`（`x-webpod-error: pod-not-running`）；`pod.net.unexpose(port)` 撤销某个端口后，该端口的预览也是如此（`Preview not exposed`；预览中连向该端口的 WebSocket 会失败）。
- **正在启动的服务器**：在端口首次响应后的 20 秒内，如果服务器对导航请求（页面的 GET）返回 502、503 或 504，预览会在 0.5、1、2 秒后重试，之后每 4 秒重试一次，期间显示服务器正在启动。子资源、其他方法和 `pod.fetch` 不会重试。`expose(port, { startRetry: false })` 关闭此行为；传入数字则设置秒数。
- **Firefox 重新加载时的控制台信息**：在 Firefox 中，如果预览页面上有尚未结束的流式响应，预览每次重新加载时控制台都会输出 `Failed to load ''. A ServiceWorker intercepted the request and encountered an unexpected error.`。开发服务器的实时重载就是这样的响应（`EventSource`）。只要页面离开由 Service Worker 提供的流式响应，Firefox 就会输出这条信息，并没有出错。

## 预览在哪里运行

预览（`pod.net.expose`、`<PodPreview>`）是客户机提供、显示在 iframe 中的页面。它们在哪里运行，决定了它们能访问什么。

**默认情况下**（自 0.2.0 起），它们运行在 SDK 自己的预览源上：`relay` 默认为 `Pod.defaultPreviewRelay`，即 `https://{id}.webpodsandbox.top/v<version>/preview-relay.html`（`DEFAULT_PREVIEW_RELAY`，webpodjs/webpod-sandbox），每个预览一个源，位于一个独立的站点上，任何应用都可以嵌入，详见下文；自 0.3.0 起，预览位于该源的根路径。把 `Pod.defaultPreviewRelay`（或 `relay`）设为你自己的预览源，或设为 `false` 让预览运行在应用的源上。SDK 的未发布构建（`VERSION` 为 0.0.0，webpodsandbox.top 不提供它）默认使用应用的源。

**在独立的预览源上**（`pod.net.expose(port, { relay })`，或 vite 插件的 `previewOrigin`）。应用在一个隐藏的 iframe 中嵌入该源的中继页面，并把一个 `MessagePort` 交给它；中继注册预览源自己的 service worker，后者通过该端口把预览请求传回应用，再由应用的 net Worker 从 pod 中提供响应。在每个预览一个源的情况下（中继的主机名中含 `{id}`，默认即如此），预览位于该源的根路径 `https://<id>.webpodsandbox.top/`；在多个预览共享的预览源上，预览位于 `<preview origin>/__webpod/<podId>/<port>/`（见下文“预览中的路径”）。客户机的页面运行在预览源上，因此无法访问应用的 DOM、pod 或令牌，也无法访问它的存储（OPFS 中保存着 pod 磁盘和每个 pod 的拦截 CA）。中继只接受其 `webpod-preview.json` 中列出的应用源，而应用只打开它在该中继上注册过的 pod 的端口。

预览源是一个提供单个目录的静态主机：

| 文件 | |
|---|---|
| `preview-relay.html`、`preview-relay.js`、`preview-serviceworker.js` | 来自 `@webpodjs/sdk/dist` |
| `webpod-preview.json` | `{ "hosts": ["https://app.example.com"] }`：可以使用它的应用源 |

每个文件都要带上这些响应头：`Cross-Origin-Embedder-Policy: require-corp` 和 `Cross-Origin-Resource-Policy: cross-origin`（由跨源隔离的应用嵌入），以及 `Content-Security-Policy: frame-ancestors https://app.example.com`（同样的源）。如果这些文件不在源的根路径，`preview-serviceworker.js` 还需要 `Service-Worker-Allowed: /`：在每个预览一个源的情况下，中继为整个源注册该 worker，以便在根路径提供预览（没有这个头时，worker 只作用于文件所在的目录，预览保留前缀，并在控制台中给出警告）。带 `previewOrigin: { url, hosts }` 运行 `vite build` 会写出该目录（`dist-preview/`，附带一个供 Netlify 和 Cloudflare Pages 使用的 `_headers` 文件）；应用随后使用 `relay: "<url>preview-relay.html"`。

- **使用另一个站点**，即另一个可注册域名下的主机名（为 `app.example.com` 使用 `example-usercontent.com`），而不是应用的子域名：子域名共享为父域设置的 cookie，并且属于同站。
- **每个预览一个源**：在中继 URL 中加入 `{id}`（`https://{id}.preview.example-usercontent.com/preview-relay.html`），并在每个子域名上提供相同的文件（通配符 DNS 和证书）。SDK 为每个 pod 和端口用一个随机 id 替换 `{id}`，保存在应用源的 localStorage 中：用 `persist` 启动的 pod 按该名称保存这些 id，因此重新加载后其预览得到同样的源（其他 pod 的 id 每次启动都是新的）。页面在暴露预览期间持有这些 id（Web Lock），因此同一个持久 pod 的第二个标签页在此期间会得到它自己的 id。这样每个预览源只服务一个 pod：应用只打开该 pod 的端口，因此一个 pod 的页面无法访问另一个 pod 或其预览。别人不知道这些名称，而且浏览器按嵌入站点对 iframe 的 service worker 进行分区，所以多个应用共享的域名可以接纳其中任何一个（`{ "hosts": ["*"] }`、`frame-ancestors *`）。如果该域名在公共后缀列表（Public Suffix List）上，预览的 cookie 也会相互隔离。
- **不含 `{id}` 时，一个预览源服务应用的所有 pod**：任何 pod 提供的页面都能访问在该源上预览的每个 pod 的每个端口（通过与它同源的中继 iframe），可以操纵它们的预览，并在共享的 service worker 中替它们作答。
- 无论哪种情况，客户机的页面都与它自己的中继 iframe 同源：它可以注销该源的 service worker，但这只会破坏它自己的预览。
- `<PodPreview>` 会对预览源上的预览启用沙箱（`@webpodjs/react` 的 `PREVIEW_SANDBOX`：允许脚本、同源、表单、模态框、弹出窗口、下载，但不允许顶层导航），因此客户机的页面无法把应用页面导航走；SDK 的中继 iframe 只有 `allow-scripts allow-same-origin`。你自己的 iframe 也可以使用同样的 `sandbox`。
- **只能在 iframe 中使用**：浏览器按顶层站点对嵌入的跨站 iframe 的 service worker 进行分区，所以预览 URL 在应用的 iframe 中可用，在单独的标签页中打开则不可用。
- **开发**：带 `previewOrigin: true` 的 `vite dev` 和 `vite preview` 在同一主机的下一个端口上提供预览源（应用在 `:5173` 时为 `http://localhost:5174`）。这是另一个源，因此客户机的页面无法访问应用的 DOM 或存储，但属于同一站点：不同端口之间共享 cookie。所有预览共享这个源，因此它们都在前缀之下。

## 预览中的路径

无论预览在哪里运行，客户机的服务器看到的都是它自己提供的路径。客户机页面在 `location` 中看到什么，则取决于预览在哪里运行：

- **每个预览一个源的根路径**（自 0.3.0 起；中继的主机名中含 `{id}`，因此默认也是如此）：`location.pathname` 就是客户机的路径，与直接打开其服务器时相同。客户端路由（react-router、vue-router、Next.js、SvelteKit）能够匹配它，重新加载和深层链接都能正常工作，页面设置的 `Path=/` cookie 只作用于该预览。除了 `/__webpod/`（pod 其他端口的 `/__webpod/<podId>/<port>/`，以及 WebSocket 垫片）和任意目录下中继的四个文件名（`preview-relay.html`、`preview-relay.js`、`preview-serviceworker.js`、`webpod-preview.json`）之外，所有路径都属于客户机，这样其他 SDK 版本的中继也能在那里加载。
- **在前缀之下**：在多个预览共享的预览源上（主机名中不含 `{id}`，例如 `vite dev` 下的 `previewOrigin: true`）以及应用的源上（`relay: false`），预览位于 `<scope>__webpod/<podId>/<port>/`。service worker 在客户机看到路径之前会去掉前缀，但 `location.pathname` 保留它，因此客户端路由会看到一个它没有对应路由的路径（应用的 404 页面，或服务端渲染后的水合不匹配），除非把前缀作为它的 base：单页应用的 `createBrowserRouter(routes, { basename })` 或 vue-router 的 `createWebHistory(base)`，取值为 `location.pathname.match(/^.*\/__webpod\/[^/]+\/\d+/)?.[0]`。服务端渲染框架（react-router 的框架模式、Next.js、Nuxt）使用它们自己的 base 渲染，并不知道这个前缀：请在每个预览一个源的方式下展示它们。
- **Cookie**：预览源上的预览是应用的跨站 iframe，因此其页面的 cookie 遵循浏览器的第三方 cookie 策略（Firefox 按应用的站点分区保存，Chromium 只保存 `Partitioned` 的，Safari 一概不保存）。客户机的 `Set-Cookie` 永远不会到达浏览器（service worker 的响应不能设置 cookie），浏览器的 cookie 也不会到达客户机。
- **响应头字节**：响应头的值和原因短语会按客户机发送时的样子到达预览页面，每个字节对应一个字符，与浏览器 `fetch()` 中的表现一致（原始 UTF-8，例如 `Content-Disposition` 的 `filename="..."`，按 latin1），页面请求头的值也以其字节到达客户机。Chromium 的 service worker 会转换经过它的内容：在 Chromium 预览中，这样的值或状态文本会变成其字符的 UTF-8（0x80 及以上的字节变成两个字节），而请求头的字节到达 worker 时被按 UTF-8 解码（不是 UTF-8 时则为空）。`pod.fetch` 以及 Firefox 和 Safari 的预览保留原始字节。

**在应用的源上**（`relay: false`；0.2.0 之前的默认值）：预览 service worker 在应用自己的源下提供预览（`<scope>__webpod/<podId>/<port>/`），显示在不带 `sandbox` 的 iframe 中。客户机在那里提供的任何内容，包括 HTML 和脚本，都以应用的身份运行：

- 它可以通过 `window.parent` 访问应用：应用的 DOM、pod（`pod.exec`、文件），以及中继和 CORS 代理的 `getToken` 回调；
- 它可以读写该源的 cookie、localStorage、IndexedDB 和 OPFS：pod 磁盘、工作区，以及每个 pod 的拦截 CA（证书和私钥，`webpod-net/*.ca.pem`）；
- 它可以在 service worker 中把自己注册为另一个 pod 的预览的所有者。

因此这样的预览与应用本身一样受信任。在 pod 中运行不受信任的代码没有问题（代码留在客户机中，`pod.fetch` 或 `pod.exec` 只是把字节交给页面），但把它提供的内容显示在应用源上的预览中则不行。预览不受信任代码的应用（代理的 Web 服务器、用户的项目）应使用预览源；无论显示什么预览，签发中继和 CORS 代理令牌时都应使用范围窄的 `allow` 列表和较短的有效期。
