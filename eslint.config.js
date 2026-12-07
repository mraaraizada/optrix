import typescript from '@typescript-eslint/parser'

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/prisma/**'] },
  {
    files: ['src/**/*.{js,jsx}', 'scripts/**/*.mjs', 'tests/**/*.mjs'],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true }, sourceType: 'module' } },
    rules: { 'no-unreachable': 'error', 'no-debugger': 'error', 'no-dupe-keys': 'error', 'no-constant-condition': 'error' },
  },
  {
    files: ['apps/api/**/*.ts'],
    languageOptions: { parser: typescript },
    rules: { 'no-unreachable': 'error', 'no-debugger': 'error', 'no-dupe-keys': 'error' },
  },
]
