# AGENTS.md

openquiz is a pnpm workspace with two Cloudflare Workers apps and one shared package.
TypeScript is strict everywhere via `tsconfig.base.json`. `.nvmrc` pins Node 26, and
`packageManager` pins the pnpm version.

## Layout

```
apps/api            Hono on Workers; Effect services in src/services; wrangler.jsonc
  src/rooms         game room Durable Object, its Effect service, routes and views
  src/quizzes       quiz library Durable Object, its Effect service and routes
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

CI runs install, lint, typecheck, test and build on pull requests and pushes to `main`.
Keep Playwright in a separate job: install Chromium, then run `pnpm test:e2e`. The regular
`pnpm test` job does not install or run a browser.

There is intentionally no `preview` script in `apps/web`: the built Worker reaches the API
through the `API` service binding, and the Vite preview server and `wrangler dev` use different
local Worker registries. Use `pnpm dev` for end-to-end checks; `pnpm build` validates that both
workers bundle.

## Contracts (`packages/shared`)

Every wire shape lives in `packages/shared/src` as an Effect Schema and is re-exported from
`src/index.ts`. Import the schema (and its `typeof Schema.Type`) from `@openquiz/shared`; never
hand-write a matching interface in an app.

- `quiz.ts` — `Quiz`, `QuizQuestion`, `Choice`, `QuizInput` (editor payload), `QuizSummary`,
  `toQuizQuestions`, `summarizeQuiz`. A question has 2–4 choices, exactly one correct choice and
  a 5–120 s limit (default 20). A quiz has 1–50 questions.
- `game.ts` — `JoinCode`, `Nickname`, `GamePhase`, `GameStatus`, `RosterEntry`,
  `LeaderboardEntry`, `RoomInitRequest`/`RoomInitResult`, `joinBlockedReason`. Join codes are
  six digits. Nicknames are 1–20 characters, trimmed, unique per room (case-insensitive via
  `normalizeNickname`) and capped at `MAX_PLAYERS_PER_ROOM` (200).
- `views.ts` — the server's full state for each client, discriminated by `role` and `phase`:
  `HostLobbyView`, `HostQuestionView`, `HostRevealView`, `HostLeaderboardView`, `HostFinalView`
  and the five `Player*` equivalents, plus `RoomView`. Question views never carry the answer
  key; reveal views do. Player views carry the rejoin token.
- `realtime.ts` — `ClientMessage` (`player.join`, `player.rejoin`, `player.answer`, `host.join`,
  `host.start`, `host.advance`, `host.end`), `ServerMessage` (`view`, `error`), decoders
  (`parseClientMessage`, `parseServerMessage`) and encoders. Server messages are always full
  views, never deltas.
- `api.ts` — REST request/response bodies (`QuizListResponse`, `QuizResponse`,
  `UpdateQuizRequest`, `CreateGameRequest`, `GameResponse`) and `apiPaths`, the route
  builders shared by the web app,
  the API and tests. REST routes:
  `GET/POST /quizzes`, `GET/PUT/DELETE /quizzes/:quizId`, `POST /games`, `GET /games/:joinCode`
  and the WebSocket at `GET /rooms/:joinCode/ws?role=host|player`.
- `errors.ts` — `ErrorCode` and `ApiError` (`{ error, message }`). REST errors use the same
  shape with an HTTP status; realtime errors use `{ type: 'error', code, message }`.
- `limits.ts` — every product limit, plus `HOST_KEY_REGEX`, `generateHostKey`,
  `generatePlayerToken`, `generateJoinCode` and `hashHostKey` in `secrets.ts`.
- `scoring.ts` — `scoreAnswer({ correct, elapsedMs, timeLimitSeconds })`:
  `round(1000 * (1 - (elapsed / limit) / 2))` for a correct answer, `0` otherwise.

All timestamps on the wire are epoch milliseconds (`serverTime`, `endsAt`, `createdAt`,
`updatedAt`). `serverTime` plus the absolute `endsAt` let clients render a timer without
trusting their own clock.

## API (`apps/api`)

### Durable Objects

Two SQLite-backed classes, both exported from `src/index.ts` and declared in `wrangler.jsonc`:

| Class         | Binding        | Id                            | Owns                                  |
| ------------- | -------------- | ----------------------------- | ------------------------------------- |
| `QuizLibrary` | `QUIZ_LIBRARY` | `idFromName(sha256(hostKey))` | one host's quizzes                    |
| `GameRoom`    | `GAME_ROOM`    | `idFromName(joinCode)`        | one live game: quiz snapshot, players |

- Migrations use `new_sqlite_classes`. `wrangler.jsonc` also keeps a `previews` block with the
  same Durable Object bindings: Worker Previews do not inherit top-level bindings (the classes
  and migrations stay at the top level).
- `GameRoom` refuses a second `initRoom` with `{ ok: false, code: 'game_already_live' }`, so the
  API retries `POST /games` with a fresh join code (`JOIN_CODE_ATTEMPTS`). A room keeps a
  snapshot of the quiz, so later edits do not affect a running game.
- DO state is SQLite via `ctx.storage.sql`; there is no D1 and no external database. The room
  tables (`room`, `players`) are created in the constructor inside `blockConcurrencyWhile`.
- The WebSocket path uses the Hibernation API (`ctx.acceptWebSocket`, `webSocketMessage`) and
  stores the connection's role/player id in `ws.serializeAttachment`, so a hibernated room can
  rebuild every view.

### DO RPC results and Effect services

Durable Object RPC turns thrown errors into opaque messages, so every DO method returns
`RpcResult<T>` (`apps/api/src/services/rpc.ts`): `{ ok: true, value }` or
`{ ok: false, code, message }` with a shared `ErrorCode`. `callRpc`/`callPromise` wrap the call
and unwrap the result into the Effect error channel.

Follow `apps/api/src/quizzes/quiz-service.ts` when adding a service (worker C copies it for the
room engine):

1. Declare a `Context.Service` whose methods return `Effect<A, ApiServiceError, EnvService>`.
2. Build one singleton `Layer.succeed` layer and merge it into `AppLayer` in `runtime.ts`.
3. Inside each method, `yield* EnvService` (provided per request by `runRoute`) and call the DO
   stub, unwrapping with `callRpc`. Do not capture bindings in the layer.
4. Routes select the service with `Service.use(...)` and run it with
   `runRoute(runtime, c.env, effect)`, which maps `ApiServiceError` to an HTTP status through
   `statusForErrorCode` in `http.ts`.

Routes are mounted from `app.ts`: `/quizzes` (`src/quizzes/router.ts`), `/games` and `/rooms`
(`src/rooms/router.ts`). Host-only routes read `Authorization: Bearer <hostKey>` with
`readHostKey`; routes that belong to workers C and D currently return a typed
`not_implemented` (501) through that same error path.

### Realtime

The browser opens `wss://<web origin>/rooms/:joinCode/ws?role=host|player` (see `apiPaths` and
`defaultSocketUrl`). The web Worker proxies the upgrade to the API, which forwards it to the
room DO; host connections add `?role=host` and the proxy attaches the host key from the httpOnly
cookie as a bearer credential. The room checks the key against `sha256(hostKey)` before
upgrading and stores the role in the socket attachment.

The client always sends one `join`/`rejoin`/`host.join` first, then receives `view` messages.
A phone generates its `playerToken` with `generatePlayerToken()` _before_ the first
`player.join` and keeps it; the room stores it as the seat token. Resending `player.join` with
the same token returns the existing seat, so a connection that drops after the room reserved a
nickname still completes its join. Once a view has arrived, reconnects send `player.rejoin` with
the same token; a reloaded page can persist it (`sessionStorage`) and pass it back with
`createRoomConnection({ playerToken })`.

### Tests

`apps/api` tests run in the real Workers runtime with the Cloudflare Vitest integration
(`@cloudflare/vitest-plugin`, the successor to `@cloudflare/vitest-pool-workers`, which supports
the Vitest 5 that Vite+ bundles). `apps/api/vitest.config.ts` registers `cloudflareTest()` with
`wrangler.configPath`, so tests get real Durable Objects, SQLite and WebSockets via Miniflare.
There is no mocking of the DO classes.

- `test/game-room.test.ts` — the full handshake: init a room through the DO RPC surface, open a
  WebSocket through the Worker entry, join as a player, decode the lobby view with the shared
  schema, host auth, roster broadcast, rejoin, typed errors and room status.
- `test/api-routes.test.ts` — host auth, the Effect service → DO → route path and typed error
  mapping.
- `test/helpers.ts` — `initRoom`, `connect`, `nextMessage` and `fetchApp` helpers.

`vp test run` from `apps/api` runs them; `pnpm test` runs every package. The web package uses
plain Node tests for the room client, its fake, the API transport and cookie helpers.

## Web (`apps/web`)

### Host key

No accounts yet: a host is an opaque random `hostKey` (32 bytes) kept in the httpOnly
`openquiz_host_key` cookie by `src/server/host-key.ts`. Server functions read or create it and
send it to the API as a bearer credential. It never reaches browser JavaScript. Replacing host
keys with accounts means changing `readHostKey` on the API and the cookie helpers on the web.

### REST

Call the API from `createServerFn` functions in `src/server/openquiz.ts`, never from the
browser. They use `requestJson`/`requestVoid` in `src/lib/api.ts`, which add the host key,
decode responses with the shared schemas and return `ApiResult<T>` (`ok: true` or a typed
`code`/`message`/`status`). In development the transport calls `http://localhost:8787`; in
production it uses the `API` service binding. Route files should render the result as data.

### Room client, hook and fake

- `src/lib/room-connection.ts` — `createRoomConnection({ joinCode, role })` opens the
  same-origin WebSocket, decodes server frames with `parseServerMessage`, stores the latest
  view and player token, reconnects with exponential backoff (500 ms doubling to 10 s) and
  rejoins with the token. It only sends while the socket is open.
- `src/lib/use-room-connection.ts` — `useRoomConnection({ joinCode, role })` returns
  `{ status, view, error, join, send }`, disconnects on unmount and replaces the connection when
  the join code, role or an injected connection changes (so a route that switches rooms never
  keeps sending to the old one). An injected connection must be stable between renders.
- `src/lib/room-connection-fake.ts` — `createFakeRoomConnection()` implements the same
  `RoomConnection` interface with no socket: assert `sent`, and drive the UI with `serverView`,
  `fail` or `emit`. Pass it to the hook (`connection`) or to a component that accepts a
  `RoomConnection` while the engine cannot produce a phase yet.

### Custom Worker entry

`src/worker-entry.ts` is the web Worker entry (set as `main` in `wrangler.jsonc`). It proxies
room WebSocket upgrades and delegates everything else to TanStack Start. In development the
proxy fetches the API dev server (`http://localhost:8787`); in production it uses the `API`
service binding. This is what makes a same-origin `wss://` URL work in `pnpm dev` too.

## Conventions

### An Effect-backed Hono route

`apps/api/src/runtime.ts` merges every service layer into `AppLayer` and builds one
`ManagedRuntime` per isolate. `apps/api/src/services/health.ts` is the minimal reference
service. The route pattern:

1. Select the service with `MyService.use((service) => service.method(...))`.
2. Run it with `runRoute(runtime, c.env, effect)`, which provides `EnvService` and folds the
   typed error into a result.
3. Return `c.json(value satisfies ResponseType)` or `apiError(c, code, message)`.

Do not run effects at module scope; build and run them inside handlers.

### A web route

Create a file in `apps/web/src/routes` (TanStack Start generates `src/routeTree.gen.ts`, which is
committed so typecheck works on a clean checkout — rerun `pnpm dev` or `pnpm build` after
adding a route). Put server-only data fetching in a `createServerFn` under `src/server/` and
call it from the route's `loader`.

`src/routeTree.gen.ts` is generated. When it conflicts during a merge or rebase, resolve by
regenerating it (`pnpm --filter @openquiz/web build` or `pnpm dev`), never by hand.

Generated `apps/web/src/routeTree.gen.ts` and `apps/web/worker-configuration.d.ts` are excluded
from linting and formatting; regenerate them with `pnpm dev`/`pnpm build` or `cf-typegen`
instead of editing them.

### Formatting

Single quotes, no semicolons, 100-column lines, Oxfmt through `vp fmt`. Tests import from
`vite-plus/test`, not from `vitest`, so every package shares the Vitest copy bundled with Vite+.

## Directory ownership

Five areas are being built in parallel; keep edits inside your area:

| Area                          | Paths                                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| Shared contracts              | `packages/shared/src`                                                                        |
| Game room engine              | `apps/api/src/rooms`                                                                         |
| Quiz storage + API            | `apps/api/src/quizzes`                                                                       |
| Shared UI components, web e2e | `apps/web/src/components/ui`, `apps/web/src/styles`, `apps/web/e2e` (worker B)               |
| Quiz editor screens           | `apps/web/src/routes/quizzes.*`, plus your own modules under `apps/web/src/features/quizzes` |
| Host game screens             | `apps/web/src/routes/host.$code.tsx`, plus `apps/web/src/features/host`                      |
| Player phone screens          | `apps/web/src/routes/play.$code.tsx`, plus `apps/web/src/features/play`                      |

`apps/api/src/services`, `apps/api/src/runtime.ts`, `apps/api/src/env.ts`,
`apps/api/src/http.ts`, `apps/web/src/lib`, `apps/web/src/server` and `apps/web/src/routes/index.tsx`
are shared plumbing: change them additively and say why in the pull request.

## Cloudflare Previews

Both `wrangler.jsonc` files declare a `previews` block because Worker Previews do not inherit
top-level bindings. The API Preview provisions its own Durable Object namespaces (classes and
migrations stay top level); the web Preview points its `API` service binding at the deployed
API, because Preview service bindings always call a deployed Worker. `wrangler deploy --dry-run`
must keep passing for both Workers.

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
desktop sizes (light and dark where useful). To run the suite on a clean Linux CI runner, install
Chromium with `pnpm --filter @openquiz/web exec playwright install --with-deps chromium` first.
