# Gearbox Physics

Umbrella site for [Gearbox2D](https://github.com/JSideris/Gearbox2D) and [Gearbox3D](https://github.com/JSideris/Gearbox3D) — open-source WebAssembly + TypeScript physics engines by Joshua Sideris (ISC).

This repository is a Cloudflare Worker that serves the landing page and reverse-proxies each engine’s GitHub Pages site under one domain.

## Routing

| Public URL | Behavior |
| --- | --- |
| `https://www.gearboxphysics.com/*` | `301` → `https://gearboxphysics.com/*` (path + query preserved) |
| `https://gearboxphysics.com/` | Static landing page (`public/`) |
| `https://gearboxphysics.com/2d` | `301` → `/2d/` |
| `https://gearboxphysics.com/2d/...` | Proxy → `https://jsideris.github.io/Gearbox2D/...` |
| `https://gearboxphysics.com/3d` | `301` → `/3d/` |
| `https://gearboxphysics.com/3d/...` | Proxy → `https://jsideris.github.io/Gearbox3D/...` |
| Anything else | Static assets / `404.html` |

Proxy routes accept `GET` and `HEAD` only (`405` otherwise). Upstream redirects whose `Location` stays under the GitHub Pages prefix are rewritten to the matching `/2d/` or `/3d/` path on this domain.

Engine origins live in `src/engines.ts` so additional engines can be added as rows in the table.

## Local development

Requires **Node.js 22** (see `.nvmrc`) and npm 10.

```bash
npm ci
npm run dev      # wrangler dev
npm test         # vitest (Worker routing)
npm run typecheck
```

Open the URL Wrangler prints (usually `http://127.0.0.1:8787`). `/2d/` and `/3d/` will proxy to the live GitHub Pages origins.

## Deploy

```bash
npm run deploy   # wrangler deploy
```

CI deploys on push to the default branch via `.github/workflows/deploy.yml`, using repository secrets:

| Secret | Purpose |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | API token with Workers deploy permission |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account id |

If those secrets are missing, the deploy workflow skips with a notice instead of failing.

The Worker is named `gearboxphysics` and binds custom domains `gearboxphysics.com` and `www.gearboxphysics.com` (see `wrangler.jsonc`). Do not commit account ids or tokens.

## License

ISC — see [LICENSE](./LICENSE).
