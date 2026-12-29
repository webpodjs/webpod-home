---
title: Previews
description: Show servers running in the pod in iframes with pod.net.expose, call them with pod.fetch, and isolate previews on origins of their own.
sidebar:
  order: 5
---

## Reaching servers in the pod

A server listening in the pod, in the guest or as a host process, is reachable from the page in three ways:

```ts
// An iframe: a URL served by the preview service worker
const url = await pod.net.expose(5173, preview); // preview from virtual:webpod, or ExposeOptions
iframe.src = url;

// fetch() against it from the app
const res = await pod.fetch("http://localhost:8000/api/health", { method: "GET" });

// A raw TCP connection
const sock = await pod.net.connect(6379); // { readable, writable, abort() }; ECONNREFUSED if nothing listens

// Withdraw a preview: its URL (in open previews too) answers 503, as a pod that is not exposed; other ports' previews stay
pod.net.unexpose(5173);
```

In React, `<PodPreview port={5173} />` waits until the port accepts connections and shows it ([React](/docs/guides/react/)).

`expose` serves an unexposed port again at the same URL; `pod.dispose()` withdraws every preview of the pod.

`pod.fetch("https://localhost:PORT/...")` sends the same request, plaintext as all the page's connections are: a host process's TLS server takes it, a TLS server in the guest does not.

### WebSockets and cookies

A WebSocket to a server of the pod: `pod.net.webSocket(url, protocols?, { headers }?)`, with the browser's WebSocket API (the page's own `WebSocket` cannot reach the pod's loopback):

```ts
const ws = pod.net.webSocket("ws://localhost:8000/socket");
ws.binaryType = "arraybuffer";
ws.onmessage = (e) => console.log(e.data);
ws.onopen = () => ws.send("hello");
```

`pod.fetch` and `pod.net.webSocket` share the pod's cookie jar, `pod.net.cookies`: the cookies the pod's servers set (`Set-Cookie`) are sent back to them as a browser would send them (by host and port, path and expiry; `Secure` ones to `https://localhost` only), for as long as the `Pod` object lives. A browser's `fetch()` could not: `Cookie` and `Set-Cookie` are not the page's to set or read, so they are not on the `Response` either. A server that signs its client in with a cookie (a login URL that answers with one) works through the pod as it does in a browser tab. `pod.fetch` does not follow redirects: a 3xx is its answer.

### Listening ports

To list the ports the pod's processes listen on, and to hear when one opens or closes (for an IDE's port forwarding), use `pod.net.listening()` and `pod.net.on("listen" | "close")`:

```ts
// A new listener first gets the ports already open, then each change
const off = pod.net.on("listen", ({ port, address, runner, pid, command }) => showPort(port, command));
pod.net.on("close", ({ port }) => hidePort(port));
const open = await pod.net.listening(); // [{ port: 5173, address: "::", runner: "host", pid: 32770, command: "node ..." }]
```

Host processes' ports are always reported. The guest's need an agent that watches its listeners (images with `listen-watch`, from 0.4), which it does only while something listens to these events. A host process's port that the agent holds in the guest is reported once, as the host's.

### What the preview service worker does

- Absolute-path subresources and links of a preview document are routed to the same pod and port; `Location` headers pointing at the guest are rewritten.
- HTML documents get a small shim (`__webpod/__shim.js`) that sends WebSockets aimed at the preview origin (absolute paths such as Vite's HMR endpoint) or at `localhost:PORT` to the guest; other URLs use the browser's WebSocket.
- Responses carry `Cross-Origin-Embedder-Policy` so that they load inside cross-origin isolated pages; `Set-Cookie` cannot be set on synthetic responses and is dropped.
- When the page that owns the pod is gone, previews answer 503 `Pod not running` (`x-webpod-error: pod-not-running`); so do a port's previews once `pod.net.unexpose(port)` withdrew it (`Preview not exposed`; a WebSocket to that port from a preview fails).
- **Servers that are starting**: a navigation (a GET of a page) that the server answers with 502, 503 or 504 within 20 s of its port's first answer is retried after 0.5, 1, 2 and then every 4 s, the preview showing that the server is starting meanwhile. Subresources, other methods and `pod.fetch` are not retried. `expose(port, { startRetry: false })` turns it off; a number sets the seconds.
- **Firefox's console message on a reload**: in Firefox, each reload of a preview whose page has a streamed response open logs `Failed to load ''. A ServiceWorker intercepted the request and encountered an unexpected error.` in the console. A dev server's live reload is such a response (an `EventSource`). Firefox logs this whenever a page leaves a service worker's streamed response, and nothing fails.

## Where previews run

Previews (`pod.net.expose`, `<PodPreview>`) are pages the guest serves, shown in an iframe. Where they run decides what they can reach.

**By default** (from 0.2.0 on) they run on the SDK's own preview origins: `relay` defaults to `Pod.defaultPreviewRelay`, `https://{id}.webpodsandbox.top/v<version>/preview-relay.html` (`DEFAULT_PREVIEW_RELAY`, webpodjs/webpod-sandbox), an origin per preview on a site of its own that any app may embed, as described next; from 0.3.0 the preview is that origin's root. Set `Pod.defaultPreviewRelay` (or `relay`) to a preview origin of your own, or to `false` for previews on the app's origin. Unreleased builds of the SDK (`VERSION` 0.0.0, which webpodsandbox.top does not serve) default to the app's origin.

**On a preview origin of their own** (`pod.net.expose(port, { relay })`, or the vite plugin's `previewOrigin`). The app embeds that origin's relay page in a hidden iframe and hands it a `MessagePort`; the relay registers the preview origin's own service worker, which passes preview requests back to the app over the port, and the app's net Worker serves them from the pod. On an origin per preview (`{id}` in the relay's host name, as in the default) a preview is that origin's root, `https://<id>.webpodsandbox.top/`; on a preview origin that previews share, it is `<preview origin>/__webpod/<podId>/<port>/` ("Paths in a preview" below). The guest's pages run on the preview origin, so they cannot reach the app's DOM, pods or tokens, nor its storage (OPFS holds the pod disks and each pod's interception CA). The relay only accepts the app origins listed in its `webpod-preview.json`, and the app only opens ports of pods it registered with that relay.

A preview origin is a static host serving one directory:

| File | |
|---|---|
| `preview-relay.html`, `preview-relay.js`, `preview-serviceworker.js` | from `@webpodjs/sdk/dist` |
| `webpod-preview.json` | `{ "hosts": ["https://app.example.com"] }`: the app origins that may use it |

with these headers on every file: `Cross-Origin-Embedder-Policy: require-corp` and `Cross-Origin-Resource-Policy: cross-origin` (a cross-origin isolated app embeds it), and `Content-Security-Policy: frame-ancestors https://app.example.com` (the same origins). When the files are not at the origin's root, `preview-serviceworker.js` also needs `Service-Worker-Allowed: /`: on an origin per preview the relay registers the worker for the whole origin, to serve the preview at its root (without the header the worker stays in the files' directory and previews keep the prefix, with a warning in the console). `vite build` with `previewOrigin: { url, hosts }` writes that directory (`dist-preview/`, with a `_headers` file for Netlify and Cloudflare Pages); the app then uses `relay: "<url>preview-relay.html"`.

- **Use another site**, a host name under another registrable domain (`example-usercontent.com` for `app.example.com`), not a subdomain of the app's: subdomains share cookies set for the parent domain and count as same-site.
- **An origin per preview**: put `{id}` in the relay URL (`https://{id}.preview.example-usercontent.com/preview-relay.html`) and serve the same files on every subdomain (wildcard DNS and certificate). The SDK replaces `{id}` with a random id per pod and port, kept in the app origin's localStorage: a pod booted with `persist` keeps its ids by that name, so its previews get the same origins after a reload (another pod's id is new at each boot). A page holds its preview ids while it exposes them (a Web Lock), so a second tab of the same persistent pod gets ids of its own meanwhile. Each preview origin then serves one pod: the app opens ports of that pod only, so one pod's pages cannot reach another pod or its previews. Nobody else knows these names, and browsers partition the frames' service workers by the embedding site, so a domain shared by many apps can admit any of them (`{ "hosts": ["*"] }`, `frame-ancestors *`). With the domain on the Public Suffix List, the previews' cookies stay apart too.
- **Without `{id}`, one preview origin serves all of the app's pods**: a page any pod serves can reach every port of every pod previewed on that origin (through the relay frame, which is same-origin with it), script their previews and answer for them in the shared service worker.
- A guest's page is same-origin with its own relay frame either way: it can unregister that origin's service worker, which breaks its own preview only.
- `<PodPreview>` sandboxes previews on a preview origin (`PREVIEW_SANDBOX` of `@webpodjs/react`: scripts, same origin, forms, modals, popups, downloads, but no top-level navigation), so a guest's page cannot navigate the app's page away; the SDK's relay frame gets `allow-scripts allow-same-origin` only. Frames of your own can use the same `sandbox`.
- **Frames only**: browsers partition the service workers of embedded cross-site frames by the top-level site, so preview URLs work in the app's frames, not opened in a tab of their own.
- **Development**: `vite dev` and `vite preview` with `previewOrigin: true` serve it on the next port of the same host (`http://localhost:5174` for an app on `:5173`). Another origin, so the guest's pages cannot reach the app's DOM or storage, but the same site: cookies are shared across ports. All previews share that origin, so they are under the prefix.

## Paths in a preview

The guest's server sees the paths it serves wherever the preview runs. What its pages see in `location` depends on where that is:

- **The root of an origin per preview** (from 0.3.0; a relay with `{id}` in its host name, so the default too): `location.pathname` is the guest's path, as when its server is opened directly. Client-side routers (react-router, vue-router, Next.js, SvelteKit) match it, reloads and deep links work, and a page's `Path=/` cookie covers that preview only. Every path is the guest's but `/__webpod/` (`/__webpod/<podId>/<port>/` for the pod's other ports, and the WebSocket shim) and the relay's four file names (`preview-relay.html`, `preview-relay.js`, `preview-serviceworker.js`, `webpod-preview.json`) in any directory, so that another SDK version's relay loads there too.
- **Under a prefix**: on a preview origin that previews share (no `{id}` in the host name, as `previewOrigin: true` under `vite dev`) and on the app's origin (`relay: false`), a preview is `<scope>__webpod/<podId>/<port>/`. The service worker strips the prefix before the guest sees the path, but `location.pathname` keeps it, so a client-side router sees a path it has no route for (the app's 404 page, or a hydration mismatch after server rendering) unless it is given the prefix as its base: a single-page app's `createBrowserRouter(routes, { basename })` or vue-router's `createWebHistory(base)`, with `location.pathname.match(/^.*\/__webpod\/[^/]+\/\d+/)?.[0]`. Server-rendering frameworks (react-router's framework mode, Next.js, Nuxt) render with a base of their own, which does not know the prefix: show them on an origin per preview.
- **Cookies**: previews on a preview origin are cross-site frames of the app, so their pages' cookies follow the browser's third-party cookie policy (Firefox keeps them partitioned by the app's site, Chromium only `Partitioned` ones, Safari none). A guest's `Set-Cookie` never reaches the browser (a service worker's response cannot set cookies), nor the browser's cookies the guest.
- **Header bytes**: a response's header values and reason phrase reach the preview's page as the guest sent them, one char per byte, as a browser's `fetch()` has them (raw UTF-8 such as a `Content-Disposition`'s `filename="..."`, latin1), and a page's request header values reach the guest as their bytes. Chromium's service worker converts what goes through it: in a Chromium preview such a value or status text comes as its chars' UTF-8 (a byte from 0x80 as two), and a request header's bytes reach the worker decoded as UTF-8 (nothing when they are not UTF-8). `pod.fetch`, and Firefox's and Safari's previews, have the bytes.

**On the app's origin** (`relay: false`; before 0.2.0 the default): the preview service worker serves previews under the app's own origin (`<scope>__webpod/<podId>/<port>/`), in an iframe without `sandbox`. Whatever the guest serves there, HTML and scripts included, runs as the app:

- it can reach the app through `window.parent`: its DOM, its pods (`pod.exec`, files) and the `getToken` callbacks of relays and CORS proxies;
- it can read and write the origin's cookies, localStorage, IndexedDB and OPFS: pod disks, workspaces, and each pod's interception CA (certificate and private key, `webpod-net/*.ca.pem`);
- it can register as the owner of another pod's previews in the service worker.

So such a preview is as trusted as the app itself. Running untrusted code in a pod is fine (it stays in the guest, and `pod.fetch` or `pod.exec` only hand bytes to the page), but showing what it serves in a preview on the app's origin is not. An app that previews untrusted code (an agent's web server, a user's project) should use a preview origin; whatever previews it shows, issue relay and CORS proxy tokens with narrow `allow` lists and short lifetimes.
