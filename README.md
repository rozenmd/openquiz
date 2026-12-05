# openquiz

An open-source replacement for Kahoot: the host runs a live quiz on a big screen, players join
with a code on their phones, and everyone answers in real time.

The app is playable end to end. A host can author a quiz in the browser, start a game, drive its
lobby, questions, answer reveals and leaderboards from the host screen, and finish on the final
standings. Players can join from a phone by code or through the lobby link, answer inside
the timer, watch the reveal and climb the leaderboard, including joining late in a running game.
All state lives in SQLite-backed Durable Objects: a quiz library per host and one object per
live game.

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

## Run it locally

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

There are no accounts yet. A host is a random key in an httpOnly browser cookie, created the
first time the browser opens `/quizzes`, so a host's quizzes live with that browser and profile.
Clearing cookies loses them.

## Play a game

Host:

1. Open <http://localhost:3000/quizzes>. The first visit creates the host cookie and an empty
   library.
2. Choose **New quiz**, then edit the title, the questions, the choices and the correct answer.
   **Save changes** stores the quiz in the library.
3. Choose **Start game** next to a saved quiz. The host screen shows the six-digit join code and
   a QR code for the lobby link.
4. Choose **Start** once at least one player has joined, then **Reveal answer**, **Next**,
   **Next question** and **Show final results** to move the game along. **End game** finishes
   early.
5. After the final standings, **Back to my quizzes** returns to the library.

To play from phones on the same network, open the host pages at
`http://<dev-machine-lan-ip>:3000/quizzes` instead of `localhost`, so the lobby link and QR code
carry an address the phones can reach. `localhost` only resolves on the machine running the dev
servers.

Players:

1. Open the address the host screen shows (the lobby QR code links there too and prefills the
   code). On the machine running the dev servers, <http://localhost:3000/> also works.
2. Enter the six-digit code, choose **Continue**, pick a nickname and choose **Join game**.
3. Tap an answer before the timer runs out. The phone shows whether the answer was right, the
   points earned and the current standing.
4. After the final results, **Join another game** returns to the join screen.

## Limits

- A quiz has 1–50 questions; each question has 2–4 choices and exactly one correct answer.
- A question's timer is 5–120 seconds; the default is 20.
- Nicknames are 1–20 characters, unique per room and compared case-insensitively.
- A room holds up to 200 players. One host library holds up to 100 quizzes.
- Players can join late: new seats are accepted in the lobby, during a question, in an answer
  reveal and on a leaderboard. Joining stops at the final screen, and a player who missed a
  question scores no points for it.
- A finished game stays viewable for 24 hours, after which the room and its join code are
  released.

## Commands

| Command                 | What it does                                                        |
| ----------------------- | ------------------------------------------------------------------- |
| `pnpm dev`              | Run the web and API dev servers together                            |
| `pnpm build`            | `vp build` for the web app, `wrangler deploy --dry-run` for the API |
| `pnpm typecheck`        | TypeScript across every package                                     |
| `pnpm test`             | `vp test` (Vitest) across every package                             |
| `pnpm test:e2e`         | Playwright browser tests; starts the dev servers itself             |
| `pnpm test:e2e:install` | Download Chromium for local browser tests                           |
| `pnpm lint`             | `vp check`: Oxlint lint plus Oxfmt format check (fails on both)     |
| `pnpm lint:fix`         | `vp check --fix`: apply formatting and safe lint fixes              |
| `pnpm format`           | `vp fmt --write .`: format the repository                           |
| `pnpm format:check`     | `vp fmt --check .`: check formatting without writing                |

## Layout

```
apps/
  api/       Hono + Effect Worker; rooms/ and quizzes/ Durable Objects
  web/       TanStack Start app with the room WebSocket proxy
packages/
  shared/    Effect Schema contracts shared by the apps
```

## Deployment

Pushes to `main` deploy two Cloudflare Workers to production: `openquiz-web` (the TanStack Start
app) and `openquiz-api` (the Hono API and its Durable Objects), each built by Cloudflare Workers
Builds from its own `wrangler.jsonc`. The API deploy applies the Durable Object migrations
declared there (`v1` creates the `GameRoom` and `QuizLibrary` SQLite classes), and the web Worker
reaches the API through its `API` service binding.

Other branches build Worker Previews. A Preview gets its own Durable Object namespace for the
API, while the web Preview's `API` service binding still points at the production API, because a
Preview service binding can only call a deployed Worker.

See `AGENTS.md` for conventions, and the individual `wrangler.jsonc` files for the bindings.
