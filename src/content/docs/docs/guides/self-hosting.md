---
title: Self-hosting the shared origins
description: Deploy your own copies of the SDK's default execution origin (webpodexec.top) and preview origins (webpodsandbox.top), and the relay and CORS proxy.
sidebar:
  order: 13
---

Out of the box, the SDK uses two shared sites, both run by the WebPod project on Cloudflare:

| Site | What | Default in the SDK | Repository |
|---|---|---|---|
| `webpodexec.top` | the shared execution origin, where pods with host processes run | `Pod.defaultExecutionOrigin`: `https://webpodexec.top/webpod/v<version>/sdk/exec-frame.html` | [webpodjs/webpod-exec](https://github.com/webpodjs/webpod-exec) |
| `*.webpodsandbox.top` | preview origins, one per preview | `Pod.defaultPreviewRelay`: `https://{id}.webpodsandbox.top/v<version>/preview-relay.html` | [webpodjs/webpod-sandbox](https://github.com/webpodjs/webpod-sandbox) |

Both serve each SDK version under a path of its own and admit any app (`{ "hosts": ["*"] }`). That is safe because browsers partition an embedded frame's storage and service workers by the top-level site: every app that embeds them gets an empty, separate origin of its own. Both are registrable domains of their own, so they are another site than every app.

You may want your own copies: to control availability, to keep everything on your infrastructure, or to restrict who may embed them. Point the SDK at them:

```js
import { Pod } from "@webpodjs/sdk";

Pod.defaultExecutionOrigin = "https://exec.example-sandbox.net/webpod/v0.5.0/sdk/exec-frame.html";
Pod.defaultPreviewRelay = "https://{id}.preview.example-usercontent.com/v0.5.0/preview-relay.html";
```

or pass `executionOrigin` to `Pod.boot` and `relay` to `pod.net.expose` (the Vite plugin's `executionOrigin` and `previewOrigin` options do it for `bootPod` and `preview`). Either should be on **another site** than the app: another registrable domain, not a subdomain of the app's.

## An execution origin like webpodexec.top

webpodjs/webpod-exec is a Cloudflare Worker with static assets and an R2 bucket. Per SDK version, under `/webpod/v<version>/`, it serves:

| Path | What | Where |
|---|---|---|
| `sdk/` | `@webpodjs/sdk`'s `dist` (`exec-frame.html`) and `webpod-exec.json` | static assets |
| `engine/` | the engine's runtime files (from 0.5 with the guest package's gzip copy) | static assets |
| `fs-worker/`, `net-worker/`, `host-exec/` | the Workers' `dist` (Workers are same-origin with their page), npm's tree as `host-exec/tree.bin` and its gzip copy `tree.bin.gz` | static assets |
| `images/<name>/` | the built-in images with their boot snapshots | R2, through the Worker (Range requests) |

Every response has `Cross-Origin-Embedder-Policy: require-corp` and `Cross-Origin-Resource-Policy: cross-origin`, and every static file `Document-Isolation-Policy: isolate-and-require-corp` (for every version: Chromium then isolates the frame under any page); each version's frame page and Worker scripts get the Content Security Policy that version's Vite plugin gives an execution origin. A version's files never change under its directory: they are served with `Cache-Control: public, max-age=31536000, immutable`.

To deploy your own: use the repository's **Deploy to Cloudflare** button (it creates the R2 bucket too), or connect the repository in Cloudflare Workers Builds with build command `npm run build` and deploy command `npm run deploy`. The build downloads every version listed in `versions` from the GitHub releases (each file checked against its release's `SHA256SUMS`); the deploy uploads the images of new versions to R2 and runs `wrangler deploy`. Its README has the details, including local testing with `wrangler dev`.

To host an execution origin of your app's own instead (on any static host), build it with the Vite plugin (`executionOrigin: { url, hosts }` writes `dist-exec/`, its files under `webpod/v<version>/` as on webpodexec.top) and serve it with the headers listed in [Execution origin](/docs/guides/execution-origin/#hosting-it). The two layouts are the same, so `bootPod({ executionOrigin: "https://<host>/webpod/v<version>/sdk/exec-frame.html" })` boots in either.

## Preview origins like webpodsandbox.top

webpodjs/webpod-sandbox is a Cloudflare Worker with static assets: per SDK version, `/v<version>/preview-relay.html`, `preview-relay.js`, `preview-serviceworker.js` (from that version's `@webpodjs/sdk`) and `webpod-preview.json`, on every subdomain of the domain. Preview content never reaches the domain: the preview service worker answers in the browser, from the app's pod through the relay.

To deploy your own you need a domain of your own:

- **DNS**: a proxied wildcard record `*` (e.g. `AAAA 100::`; the Worker answers).
- **Certificate**: one that covers `*.<domain>` (Cloudflare's Universal SSL does).
- Optional: list the domain on the Public Suffix List, so that previews cannot share cookies through `Domain=<domain>`.

Deploy it with its **Deploy to Cloudflare** button or Workers Builds (`npm run build`, `npm run deploy`), set `DOMAIN` and add the route `*.<domain>/*` to the Worker. Apps then use `relay: "https://{id}.<domain>/v<version>/preview-relay.html"`.

A preview origin of your app's own on any static host is what the Vite plugin's `previewOrigin: { url, hosts }` builds (`dist-preview/`); its headers are listed in [Previews](/docs/guides/previews/).

## Relay and CORS proxy

The L4 relay and the CORS proxy have no shared deployment: run your own, on Cloudflare ([webpodjs/webpod-edge](https://github.com/webpodjs/webpod-edge), with its Deploy to Cloudflare button: both, without UDP) or self-hosted (`webpod-relay`, with TCP and UDP, and `webpod-cors-proxy`). Both take tokens that your backend issues for the users it has authenticated. See [Networking](/docs/guides/networking/#cors-proxy-and-relay).

## Deploying a new version

A version's shared origins must be live before apps use that SDK version: until then, a pod booted in the default execution origin fails with `ENGINE_UNAVAILABLE`, and previews on the default preview origins do not load. Each repository keeps every published version listed, since a deploy replaces the whole set of static assets.
