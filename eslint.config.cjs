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
      'node_modules/**',
      'storage/**',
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
];
