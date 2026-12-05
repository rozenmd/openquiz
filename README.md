# openquiz

An open-source replacement for Kahoot: the host runs a live quiz on a big screen, players join
with a code on their phones, and everyone answers in real time.

This repository is a scaffold. It contains the monorepo layout, tooling and a working
web → API health check; the game itself is not built yet.

## Stack

- **Web** (`apps/web`): TanStack Start (React) on Cloudflare Workers, built with Vite+ (Vite and
  Rolldown) and `@cloudflare/vite-plugin`.
- **API** (`apps/api`): Hono on Cloudflare Workers, with Effect for services and business logic.
- **Shared** (`packages/shared`): Effect Schema contracts used by both apps and (later) the
  realtime protocol.

[Vite+](https://viteplus.dev) (`vite-plus`) is the repository's single toolchain: `vp dev` and
`vp build` run the web app, `vp test` runs Vitest, and `vp check` runs Oxlint and Oxfmt. It is a
devDependency, so no global CLI install is needed.

## Quick start

Requirements: Node 26 (see `.nvmrc`) and pnpm 12 (pinned via `packageManager`). Corepack no
longer ships with Node, so if you don't have pnpm, install it first with
`npm install --global corepack` and then run `corepack enable`.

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

| Command             | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `pnpm dev`          | Run the web and API dev servers together                            |
| `pnpm build`        | `vp build` for the web app, `wrangler deploy --dry-run` for the API |
| `pnpm typecheck`    | TypeScript across every package                                     |
| `pnpm test`         | `vp test` (Vitest) across every package                             |
| `pnpm lint`         | `vp check`: Oxlint lint plus Oxfmt format check (fails on both)     |
| `pnpm lint:fix`     | `vp check --fix`: apply formatting and safe lint fixes              |
| `pnpm format`       | `vp fmt --write .`: format the repository                           |
| `pnpm format:check` | `vp fmt --check .`: check formatting without writing                |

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
