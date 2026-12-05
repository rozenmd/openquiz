import { createFileRoute } from '@tanstack/react-router'
import { getHealth } from '../server/health'

export const Route = createFileRoute('/')({
  loader: () => getHealth(),
  component: Home,
})

function Home() {
  const result = Route.useLoaderData()

  return (
    <main>
      <h1>openquiz</h1>
      <p className="tagline">
        Open-source live multiplayer quizzes. The host runs the quiz on a big screen; players join
        with a code and answer in real time.
      </p>

      <section className="health" aria-labelledby="health-heading">
        <h2 id="health-heading">API health</h2>
        {result.ok ? (
          <dl>
            <div>
              <dt>Status</dt>
              <dd>{result.health.status}</dd>
            </div>
            <div>
              <dt>Service</dt>
              <dd>{result.health.service}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>{result.health.version}</dd>
            </div>
            <div>
              <dt>Uptime</dt>
              <dd>{result.health.uptimeSeconds}s</dd>
            </div>
          </dl>
        ) : (
          <p className="error" role="alert">
            Could not load API health: {result.message}
          </p>
        )}
      </section>
    </main>
  )
}
