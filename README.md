# openquiz

An open-source replacement for Kahoot: the host runs a live quiz on a big screen, players join
with a code on their phones, and everyone answers in real time.

The repository has the monorepo layout, tooling, the shared contracts, and a working
web → API → Durable Object skeleton: hosts create quizzes and games through the REST API, and a
room's WebSocket (proxied through the web Worker) already serves the lobby phase. The game
engine and the screens are being built on top of those contracts.

## Stack

- **Web** (`apps/web`): TanStack Start (React) on Cloudflare Workers, built with Vite+ (Vite and
  Rolldown) and `@cloudflare/vite-plugin`.
- **API** (`apps/api`): Hono on Cloudflare Workers, with Effect for services and business logic.
- **Shared** (`packages/shared`): Effect Schema contracts for the quiz model, REST requests and
  responses, the realtime protocol, room views and scoring. State lives in SQLite-backed
  Durable Objects; there is no D1 or external database.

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

In development the web app calls the API at `http://localhost:8787`; in production it calls it
through the `API` service binding declared in `apps/web/wrangler.jsonc`. Room WebSockets use a
same-origin URL (`/rooms/:code/ws`) and are proxied by the web Worker, in development and in
production.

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
  api/       Hono + Effect Worker; rooms/ and quizzes/ Durable Objects
  web/       TanStack Start app with the room WebSocket proxy
packages/
  shared/    Effect Schema contracts shared by the apps
```

See `AGENTS.md` for conventions, and the individual `wrangler.jsonc` files for deployment
configuration. Nothing is deployed by this repository yet.
