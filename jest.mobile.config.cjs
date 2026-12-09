// Unit tests for dependency-free helpers under mobile/lib. React Native
// components are not covered here because mobile/node_modules is not part of
// the root install.
module.exports = {
  displayName: 'mobile',
  testEnvironment: 'node',
  roots: ['<rootDir>/mobile/lib'],
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)sx?$': ['ts-jest', { tsconfig: 'tsconfig.jest.json' }],
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'json'],
};
