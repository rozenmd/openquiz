import { createServerFn } from '@tanstack/react-start'
import { getHealth as fetchHealth } from '../lib/api'

/**
 * Server function: runs on the web Worker (or the Vite dev server), where it
 * can reach the API through the dev URL or the `API` service binding.
 * Routes load data through server functions, never by calling the API
 * directly from the browser.
 */
export const getHealth = createServerFn({ method: 'GET' }).handler(async () => fetchHealth())
