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
- `pnpm test:e2e` — Playwright browser tests; starts the dev servers itself and is not part of
  `pnpm test`
- `pnpm test:e2e:install` — download Chromium for local browser tests
- `pnpm lint` — `vp check`: Oxlint lint plus Oxfmt format check; fails on lint errors,
  lint warnings or unformatted files
- `pnpm lint:fix` — `vp check --fix`: applies formatting and safe lint fixes
- `pnpm format` — `vp fmt --write .`; `pnpm format:check` checks without writing
- `pnpm --filter @openquiz/web cf-typegen` — regenerate the web Worker `Env` types after
  changing `apps/web/wrangler.jsonc`

CI runs install, lint, typecheck, test and build on pull requests and pushes to `main`. Browser
tests run in a separate job that installs Chromium and runs `pnpm test:e2e`, so the regular test
job never needs a browser.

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

## Web UI

### Styling

The web app uses Tailwind CSS v4 through `@tailwindcss/vite`. Design tokens live in
`apps/web/src/styles/app.css`:

- semantic colours are CSS variables declared with `light-dark()` (`--canvas`, `--surface`,
  `--surface-2`, `--ink`, `--ink-muted`, `--line`, `--brand`, `--brand-ink`, `--danger*`,
  `--success*`, `--tile-coral|amber|teal|violet`, `--on-tile`, `--focus`). `color-scheme` follows
  the OS, and `<html data-theme="light|dark">` overrides it. Use the generated utilities
  (`bg-surface`, `text-ink-muted`, `border-line`, ...) instead of raw colour values.
- type scale: `text-label`, `text-small`, `text-body`, `text-heading`, `text-title`,
  `text-display`, `text-code`. Fonts are system stacks only; do not add webfonts or third-party
  assets.
- radius: `rounded-tile`, `rounded-card`, `rounded-pill`; spacing uses Tailwind's 4px scale.
- `px-safe`, `pt-safe`, `pb-safe` add safe-area padding and `min-h-dvh` fills the dynamic
  viewport. The root route sets `viewport-fit=cover` for those insets.

Phone-first rules:

- build the phone layout first; the host screen is the same components at larger sizes.
- controls are at least 44px tall (`min-h-11`) and inputs never drop below 16px, so iOS does not
  zoom on focus. The base CSS enforces both.
- no filler or marketing copy in product screens or the gallery: headings, field labels, button
  labels and status text only.
- motion must stay optional: transitions are short and the base CSS disables them under
  `prefers-reduced-motion`.
- answer tiles carry state with shape and icon as well as colour (spark, ring, triangle, square;
  check, cross and dot when selected or revealed).

### Components

`apps/web/src/components/ui/` exports:

- `PhoneScreen`, `HostScreen`, `ScreenHeader` — page shells and a heading/eyebrow/actions header.
- `Button` — `variant` primary|secondary|ghost|danger, `size` md|lg, `fullWidth`; defaults to a
  44px tap target and `type="button"`.
- `TextField` — `label`, `hint`, `error`; wires the label, `aria-invalid` and `aria-describedby`.
- `JoinCodeInput` — six-digit numeric field (`inputMode="numeric"`, `autoComplete="one-time-code"`).
- `Panel` — card with optional `title`, `actions` and `tone` default|quiet|brand.
- `AnswerTiles` — `choices`, `layout` phone|host, `selectedId`, `correctId`, `onSelect`,
  `disabled`, `counts`; interactive on phones, a display grid on the host screen.
- `Countdown` — `endsAt` absolute timestamp, `totalMs`, `label`, `onEnd`; announces the end once.
- `JoinCode` — grouped, screen-reader-friendly code in md/lg sizes.
- `PlayerChip`, `PlayerList` — lobby nicknames and count, with an empty state.
- `LeaderboardRow`, `Leaderboard` — ranked scores with an optional highlighted row.
- `StatusMessage`, `EmptyState` — neutral/success/error status and empty placeholders.

Import from `components/ui`; do not restyle these components from routes. Add a component only
when a screen needs it. The dev-only gallery at `/gallery` renders every component and state and
answers with a 404 in production builds.

## Browser tests

`pnpm test:e2e` runs Playwright from `apps/web/e2e`. It starts `pnpm dev` itself (web on :3000 and
API on :8787) unless `E2E_BASE_URL` points at an existing server. Tests live in
`apps/web/e2e/tests`; the projects are `phone` (390x844, touch) and `desktop` (1280x800).

- local browsers: `pnpm test:e2e:install`, then `pnpm test:e2e`.
- remote browser: set `PLAYWRIGHT_CDP_URL` to a Chrome DevTools endpoint. `http(s)://` endpoints
  are resolved through `/json/version`; `ws://` endpoints are used directly.
- `E2E_BASE_URL` skips starting the dev servers and must be reachable from the browser.

Use `capture(page, testInfo, name)` from `apps/web/e2e/screenshot.ts` for a named screenshot; it
saves to `apps/web/e2e/.artifacts/screenshots/<project>/<name>.png` and attaches it to the report.
For PR evidence, run the app with `pnpm dev` and take readable crops of `/gallery` at phone and
desktop sizes (light and dark where useful). Keep browser tests out of `pnpm test`: the regular CI
test job has no browser, so browser tests run in their own job with Chromium installed.
