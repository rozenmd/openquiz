# AGENTS.md

openquiz is a pnpm workspace with two Cloudflare Workers apps and one shared package.
TypeScript is strict everywhere via `tsconfig.base.json`. `.nvmrc` pins Node 26, and
`packageManager` pins the pnpm version.

## Layout

```
apps/api            Hono on Workers; Effect services in src/services; wrangler.jsonc
apps/web            TanStack Start (React) on Workers; routes in src/routes
packages/shared     Effect Schema contracts shared by the apps
```

## Commands

Run from the repository root:

- `pnpm dev` — web on :3000 and API on :8787 together (`vp dev` runs the web app)
- `pnpm build` — `vp build` for web, `wrangler deploy --dry-run` for API
- `pnpm typecheck` — `tsc --noEmit` in every package
- `pnpm test` — `vp test` (Vitest) in every package
- `pnpm lint` — `vp check`: Oxlint lint plus Oxfmt format check; fails on lint errors,
  lint warnings or unformatted files
- `pnpm lint:fix` — `vp check --fix`: applies formatting and safe lint fixes
- `pnpm format` — `vp fmt --write .`; `pnpm format:check` checks without writing
- `pnpm --filter @openquiz/web cf-typegen` — regenerate the web Worker `Env` types after
  changing `apps/web/wrangler.jsonc`

CI runs install, lint, typecheck, test and build on pull requests and pushes to `main`.

There is intentionally no `preview` script in `apps/web`: the built Worker reaches the API
through the `API` service binding, and the Vite preview server and `wrangler dev` use different
local Worker registries. Use `pnpm dev` for end-to-end checks; `pnpm build` validates that both
workers bundle. Wire up preview with a shared registry if a built-app preview is needed later.

## Tooling

Vite+ (`vite-plus`) is the repository's toolchain and is a root devDependency. Root scripts call
`vp` through pnpm, so neither contributors nor CI need a global install or a setup action. Lint
and format configuration lives in the root `vite.config.ts` (`lint` and `fmt` blocks); package
`vite.config.ts` files keep the Vite plugin configuration and `vitest.config.ts` files keep the
test includes. The `lint` block extends `@cloudflare/oxlint-config`'s Vite+ entry, so Oxlint
rules and type-aware options come from that preset; keep only project-specific ignores and
justified rule overrides in `vite.config.ts`. Tests import from `vite-plus/test`, not from `vitest`, so every package shares the
Vitest copy bundled with Vite+.

The generated `apps/web/src/routeTree.gen.ts` and `apps/web/worker-configuration.d.ts` are
excluded from linting and formatting; regenerate them with `pnpm dev`/`pnpm build` or
`cf-typegen` instead of editing them.

## Architecture direction

State lives in SQLite-backed Durable Objects in `apps/api` (game rooms first, then quizzes and
accounts). D1 and external databases are not used. Do not add bindings or migrations until the
feature that needs them lands; the wrangler config has a commented placeholder for a room DO.

## Conventions

### Contracts and schemas

All wire contracts live in `packages/shared/src` as Effect Schemas, exported from
`packages/shared/src/index.ts`. Add the schema, derive its type with
`typeof MySchema.Type`, and import it in both apps. `packages/shared` exports TypeScript source
directly; there is no build step for it.

### An Effect-backed Hono route

`apps/api/src/runtime.ts` merges every service layer into `AppLayer` and builds one
`ManagedRuntime` per isolate. `apps/api/src/services/health.ts` is the reference service: a
`Context.Service` with a typed `Schema.TaggedError` and a live `Layer`. To add a service, merge
its layer into `AppLayer`.

Route pattern (see `apps/api/src/app.ts`):

1. Select the service with `MyService.use((service) => service.method(...))`.
2. Turn errors into data with `Effect.catchTag` (or `Effect.match`) and map them to HTTP
   statuses in the handler.
3. Return `c.json(value satisfies ResponseType)` using the shared schema type so contract and
   handler cannot drift.

Routes take the runtime as a parameter through `createApp(runtime)` so tests can supply a
failing or fake layer. Do not run effects at module scope; build and run them inside handlers.

### A web route

Create a file in `apps/web/src/routes` (TanStack Start generates `src/routeTree.gen.ts`, which
is committed so typecheck works on a clean checkout — rerun `pnpm dev` or `pnpm build` after
adding a route). Put server-only data fetching in a `createServerFn` under `src/server/` and
call it from the route's `loader`. Decode API responses with the shared schema in
`src/lib/api.ts`; never call the API from the browser directly.

### Tests

Each package has at least one `vite-plus/test` test. API tests call the Hono app directly
(`app.request('/health')`), including a test with a failing layer for typed-error mapping. The
API has no bindings yet, so it uses plain Vitest; switch it to the Cloudflare Workers Vitest
pool when Durable Objects arrive.
