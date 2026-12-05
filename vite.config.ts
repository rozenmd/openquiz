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
    ignorePatterns,
    plugins: ['typescript', 'unicorn', 'oxc', 'react', 'jsx-a11y', 'import'],
    categories: {
      correctness: 'error',
      suspicious: 'error',
    },
    rules: {
      // React 17+ runs JSX through the automatic runtime; the legacy rule does
      // not apply to this codebase.
      'react/react-in-jsx-scope': 'off',
      // Effect exposes its tagged-error discriminant as `_tag`.
      'no-underscore-dangle': 'off',
    },
  },
})
