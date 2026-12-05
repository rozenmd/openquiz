import cloudflare from '@cloudflare/oxlint-config/vite-plus'
import { defineConfig } from 'vite-plus'

// Generated files stay out of both the formatter and the linter; they are
// rewritten by TanStack Start and Wrangler and would only create churn.
const ignorePatterns = [
  '**/routeTree.gen.ts',
  '**/worker-configuration.d.ts',
  '**/dist/**',
  '**/.wrangler/**',
  '**/.output/**',
]

export default defineConfig({
  fmt: {
    ignorePatterns,
    singleQuote: true,
    semi: false,
    printWidth: 100,
    sortPackageJson: false,
    overrides: [
      {
        files: ['**/*.css'],
        options: { singleQuote: false },
      },
    ],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [...cloudflare.ignorePatterns, ...ignorePatterns],
    overrides: [
      {
        files: ['apps/web/src/routes/__root.tsx'],
        rules: {
          // HTML requires the `meta charset` value to be an ASCII
          // case-insensitive match for `utf-8`; this rule prefers `utf8`,
          // which browsers accept but the spec does not.
          'unicorn/text-encoding-identifier-case': 'off',
        },
      },
    ],
  },
})
