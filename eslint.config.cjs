const path = require('path');

// eslint-plugin-react ships as a transitive dep nested inside
// eslint-config-next. Resolve it via the nested node_modules path so the
// React rule overrides below can attach to it without the host project
// having to declare it directly.
const reactPlugin = require(
  path.join(__dirname, 'node_modules', 'eslint-config-next', 'node_modules', 'eslint-plugin-react'),
);

const nextCoreWebVitals = require('eslint-config-next/core-web-vitals');
const nextTypeScript = require('eslint-config-next/typescript');

module.exports = [
  {
    ignores: [
      '.git/**',
      '.next/**',
      '.vercel/**',
      'coverage/**',
      'dist/**',
      'extracted_app/**',
      'node_modules/**',
      'storage/**',
      'shared/api-client/openapi.json',
      'shared/api-client/types.ts',
      'mobile/**',
      'ui/**',
      '*.png',
      '*.jpg',
      '*.jpeg',
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypeScript,
  {
    files: ['**/*.{js,cjs,mjs}'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    // The new react-hooks strict-mode rules shipped with Next 16 /
    // eslint-plugin-react-hooks 5.x are advisory for this codebase; keep
    // them visible as warnings instead of failing CI.
    files: ['**/*.{ts,tsx,js,jsx}'],
    plugins: {
      'react-hooks': require('eslint-plugin-react-hooks'),
      react: reactPlugin,
    },
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/refs': 'warn',
      'react/no-unescaped-entities': 'warn',
    },
  },
];
