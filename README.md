# openquiz

An open-source replacement for Kahoot: the host runs a live quiz on a big screen, players join
with a code on their phones, and everyone answers in real time.

This repository is a scaffold. It contains the monorepo layout, tooling and a working
web → API health check; the game itself is not built yet.

## Stack

- **Web** (`apps/web`): TanStack Start (React) on Cloudflare Workers, built with Vite and
  `@cloudflare/vite-plugin`.
- **API** (`apps/api`): Hono on Cloudflare Workers, with Effect for services and business logic.
- **Shared** (`packages/shared`): Effect Schema contracts used by both apps and (later) the
  realtime protocol.

## Quick start

Requirements: Node 24 (see `.nvmrc`) and pnpm 12 (pinned via `packageManager`; run
`corepack enable` if you don't have pnpm).

```bash
pnpm install
pnpm dev
```

`pnpm dev` runs both apps together:

- Web: <http://localhost:3000>
- API: <http://localhost:8787> (`GET /health`)

The home page fetches `GET /health` through a TanStack Start server function and renders the
decoded result. In development the web app calls the API at `http://localhost:8787`; in
production it calls it through the `API` service binding declared in `apps/web/wrangler.jsonc`.

## Commands

| Command          | What it does                                                       |
| ---------------- | ------------------------------------------------------------------ |
| `pnpm dev`       | Run the web and API dev servers together                           |
| `pnpm build`     | Build the web app and bundle the API (`wrangler deploy --dry-run`) |
| `pnpm typecheck` | TypeScript across every package                                    |
| `pnpm test`      | Vitest across every package                                        |
| `pnpm lint`      | Biome lint + format check                                          |
| `pnpm lint:fix`  | Biome lint + format, applying safe fixes                           |

## Layout

```
apps/
  api/       Hono + Effect Worker (GET /health)
  web/       TanStack Start app
packages/
  shared/    Effect Schema contracts shared by the apps
```

See `AGENTS.md` for conventions, and the individual `wrangler.jsonc` files for deployment
configuration. Nothing is deployed by this repository yet.
