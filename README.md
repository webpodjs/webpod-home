# webpod-home

Source of [webpodjs.com](https://webpodjs.com): the WebPod product homepage and documentation, a static site built with [Astro](https://astro.build) and [Starlight](https://starlight.astro.build).

## Layout

| Path | Contents |
|---|---|
| `src/pages/index.astro`, `src/pages/zh-cn/index.astro` | Landing page (English, Simplified Chinese) |
| `src/components/landing/` | Landing page markup, icons and code samples |
| `src/i18n/landing.ts` | Landing page strings of both languages |
| `src/content/docs/docs/` | English documentation, served at `/docs/` |
| `src/content/docs/zh-cn/docs/` | Simplified Chinese documentation, served at `/zh-cn/docs/` |
| `src/styles/theme.css`, `src/styles/landing.css` | Docs theme colors, landing page styles (same brand colors) |
| `astro.config.mjs` | Site, i18n and sidebar configuration |

The sidebar groups (`start`, `guides`, `reference`, `resources`, `release-notes`) are generated from the directories of the same name; order pages with `sidebar.order` in their frontmatter. A Chinese page has the same path as its English page under `zh-cn/`; a missing translation falls back to English.

The landing page and the docs share the color theme: both read and write Starlight's `starlight-theme` key in `localStorage`, and follow `prefers-color-scheme` until a theme is picked.

## Development

Requires Node.js 22.23.4 or later (see `.node-version`).

```sh
npm install
npm run dev      # http://localhost:4321
npm run build    # static site in dist/
npm run preview  # serve dist/
```

## Deploying to Cloudflare

The site is fully static. `wrangler.toml` deploys `dist/` as a Worker with static assets (no Worker script; `dist/404.html` for a path that is no page).

**Workers Builds** (Workers & Pages → Create → Import a repository): build command `npm run build`, deploy command `npx wrangler deploy` (the defaults), production branch `main`. Add `webpodjs.com` under the Worker's Settings → Domains & Routes. Locally:

```sh
npm run build
npx wrangler deploy
```

**Domains and routes** are set in the dashboard, not in `wrangler.toml` (a deploy leaves them as they are). The `webpodjs.com` zone also has a wildcard route `*.webpodjs.com/*` to another Worker (WebCode's CDN), which takes any host of the zone without a more specific route: keep the route `www.webpodjs.com/*` → `webpod-home`, and give a new subdomain of this site a record or route of its own.

**Cloudflare Pages** works too (Workers & Pages → Create → Pages → Connect to Git): framework preset Astro, build command `npm run build`, build output directory `dist`; Pages skips this `wrangler.toml`, which is a Worker's.

Both take the Node.js version from `.node-version`.

`public/_headers` makes the hashed assets under `/_astro/` cacheable forever.

## License

Apache-2.0, like [webpod](https://github.com/webpodjs/webpod).
