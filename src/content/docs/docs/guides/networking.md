---
title: Networking
description: Guest egress through fetch() and WebSocket, the CORS proxy and L4 relay, routes, DNS and pods talking to each other.
sidebar:
  order: 4
---

A pod has a network of its own: the net Worker (`@webpodjs/net-worker`) runs its TCP/IP stack, DHCP and DNS in the page. What the guest (and host processes) send goes out through the browser, so a pod can reach what the page could reach, and no more, unless you add a CORS proxy or a relay.

| Traffic | Default route | With extra infrastructure |
|---|---|---|
| HTTP and HTTPS | the browser's `fetch()` (servers with CORS) | the CORS proxy, for servers without CORS or with credentials |
| WebSocket | the browser's `WebSocket` | |
| Raw TCP and UDP (`ssh`, `psql`, `nc`, DNS to a chosen server) | refused | the L4 relay |
| Pod to pod | the page LAN (`network.lan`) | |

Networking is configured with `network`, in `bootPod({ network })` or `Pod.boot({ network })`; `network: false` (`bootPod`) boots a pod without it. The full list of options is in the [SDK reference](/docs/reference/sdk/#networkoptions).

Out of the box the guest's HTTP(S) goes through the browser's `fetch()` (HTTPS is intercepted with the pod CA, which the agent installs in the guest's trust stores, so `curl`, npm, pip and git need no flags) and WebSocket upgrades through the browser's `WebSocket`. That only reaches servers that allow the app's origin (CORS). Requests carry the browser's `User-Agent`, not the guest tool's (`curl`, `pip`, ...): Chromium never sends a page-set one, and in Firefox and Safari it would make every request need a preflight; the CORS proxy route passes the guest's on. Everything is configured with `network` (`bootPod({ network })` or `Pod.boot({ network })`; reference: [`packages/net-worker/README.md`](https://github.com/webpodjs/webpod/blob/main/packages/net-worker/README.md)).

These requests come from the app's page, so they can also reach the app's own origin (same-origin: responses are readable without CORS; cookies are never sent), `localhost` and the user's local network, and they carry the app's `Origin`. WebSockets are not limited by CORS at all. There is no built-in filter yet: a pod that runs untrusted code should use `mode: "none"` with one route per host it may reach (webpod-examples' `agent-sandbox`), and services that trust the app's `Origin` should not rely on it alone.

## CORS proxy and relay

For servers without CORS (package registries, git hosts, most APIs) deploy the CORS proxy; for raw TCP and UDP (databases, SSH, git over SSH, DNS to a chosen server) the L4 relay. Both take tokens issued by your backend for a user it has authenticated ([`docs/design/relay-protocol.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/relay-protocol.md), "Issuing tokens"), so only your app's users can use them.

| Deployment | How |
|---|---|
| Cloudflare (both) | [webpod-edge](https://github.com/webpodjs/webpod-edge): its Deploy to Cloudflare button, or from a checkout `npm ci && npx wrangler secret put RELAY_SECRET && npx wrangler secret put CORS_SECRET && npm run deploy`; `ALLOWED_ORIGINS` in its `wrangler.toml`. No UDP (Workers have no UDP sockets). |
| Self-hosted relay | `webpod-relay serve --listen 0.0.0.0:8790 --secret-env WEBPOD_RELAY_SECRET` (`crates/webpod-relay`, `Dockerfile` there) behind a TLS terminator for `wss://`; TCP and UDP |
| Self-hosted CORS proxy | `webpod-cors-proxy --listen 0.0.0.0:8791 --secret-env WEBPOD_CORS_SECRET --allow-origin https://app.example` (`crates/webpod-cors-proxy`) |

Both refuse private, loopback, link-local and metadata addresses after DNS resolution (SSRF; [`docs/design/relay-protocol.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/relay-protocol.md) §5). `--allow-private` lifts that for a development machine only; a token's `allow` claim narrows what one user may reach.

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

npm and pip work without a proxy for public packages: by default the npm and PyPI registries (`registry.npmjs.org`, `registry.yarnpkg.com`, `pypi.org`, `files.pythonhosted.org`) go through `fetch()` with `stripHeaders: "non-safelisted"`, which sends only CORS-safelisted request headers. These registries answer simple requests with `Access-Control-Allow-Origin: *` but refuse the preflights that the package managers' own headers (`npm-session`, `Cache-Control`, ...) would trigger. Every other header is dropped, `Authorization` included: for private packages or `npm publish` route the registry through the CORS proxy (`{ host: "registry.npmjs.org", via: "cors-proxy" }`; your routes come first). Other origins that refuse preflights can get the same option on a `via: "fetch"` route.

With a relay, raw TCP and UDP use it by default (`ssh`, `psql`, `nc`); DNS stays with the pod (fake IPs, so HTTP routes keep working) unless a route sends port 53 elsewhere. `mode: "none"` turns the defaults off: only the routes' hosts are reachable, which suits sandboxes for untrusted code.

With a relay the pod also has the DNS records other than A and AAAA (SRV, TXT, MX, CAA,...: a `mongodb+srv://` connection string, `dig -t txt`, `dns.resolveSrv` in host processes): the gateway asks `network.dns.upstream` (default `9.9.9.9:53`, Quad9) for them over DNS over TCP through the relay and caches the answers (their TTL, at most 5 minutes; no data at most 1 minute). A and AAAA records stay the pod's own (fake IPs), taken out of the answers. The relay's destination policy must allow the upstream on port 53 (`webpod-relay` and the Cloudflare relay do by default; a token's `allow` list must include it, [`docs/design/relay-protocol.md`](https://github.com/webpodjs/webpod/blob/main/docs/design/relay-protocol.md) §5); if it refuses, the queries fail at once (SERVFAIL; ESERVFAIL in host processes, with the reason under `WEBPOD_NODE_TRACE=1`). It follows the routes, as the TCP connection to the upstream it is: a rule that denies it (`{ host: "9.9.9.9", via: "deny" }`, a `*` one), or `mode: "none"` without a route that sends it to the relay, turns it off. Privacy: the names asked go to the relay's operator and to the upstream resolver, which sees the relay's address, not the user's. `network.dns: false` keeps them in the pod (no such records, as without a relay).

TLS tunnelled end to end (`protocol: "tls", via: "relay"`) is verified against the guest's public roots, not the pod CA. OpenSSL clients find them in `/etc/webpod/certs` through `SSL_CERT_DIR`, which the agent sets once it has indexed the system bundle (`SSL_CERT_FILE` names only the pod CA, so that each start parses one certificate instead of the whole bundle, about 1.7 s under emulation). A client that reads `SSL_CERT_FILE` but not `SSL_CERT_DIR` trusts only the pod CA and fails on such a route: give it the full bundle (`/etc/ssl/certs/ca-certificates.crt` on Debian and Alpine).

For development run the relay on your machine (`cargo run -p webpod-relay -- serve --listen 127.0.0.1:8790 --secret-env WEBPOD_RELAY_SECRET`); with `@webpodjs/vite-plugin`'s `devRelay` the dev server signs the tokens (`bootPod({ network: { relay: devRelay } })`, webpod-examples' `agent-sandbox`), else issue them with `webpod-relay token --secret-env WEBPOD_RELAY_SECRET --sub dev`. Never ship a token or a secret in a built page.

## Pods talking to each other

Pods of one page with the same `network.lan` reach each other by host name over any protocol (`psql -h db`, `curl http://api:8000`), each on a stable address derived from its `hostname`. `lan: { name, allow: ["db:5432"] }` limits what a pod may open, e.g. an agent's pod that may only reach one service. Nothing leaves the page for this traffic.
