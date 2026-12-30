// ESLint 10 flat configuration — Wave 3 (EEMP-CQ-001)
// Note: Add `typescript-eslint`, `eslint-plugin-react-hooks`, and `eslint-plugin-jsx-a11y`
// in the maintenance window to extend full AST linting across `src/**/*.ts(x)`.
export default [
  {
    ignores: [
      'dist/**/*',
      'node_modules/**/*',
      'docs/legacy-firebase/**/*',
      '.eemp-data/**/*',
      '.gmp_cache/**/*',
      'src/**/*',
      'server/**/*',
      'server.ts',
    ],
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-debugger': 'error',
      'eqeqeq': ['warn', 'always'],
      'no-var': 'warn',
      'prefer-const': 'warn',
    },
  },
];
