// Mirror the alias from tsconfig.json ("@/*": ["./*"]) for the web test project.
module.exports = {
  displayName: 'web',
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/lib', '<rootDir>/components', '<rootDir>/hooks', '<rootDir>/store'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testRegex: '.*\\.spec\\.tsx?$',
  transform: {
    '^.+\\.(t|j)sx?$': ['ts-jest', { tsconfig: 'tsconfig.jest.json' }],
  },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
  testTimeout: 15000,
  collectCoverageFrom: ['lib/**/*.ts', 'components/**/*.tsx', 'hooks/**/*.ts', 'store/**/*.ts'],
  coverageThreshold: {
    global: {
      statements: 16,
      branches: 13,
      functions: 12,
      lines: 15,
    },
  },
};
