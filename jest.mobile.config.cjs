// Unit tests for dependency-free helpers under mobile/lib, mobile/store and
// mobile/hooks. React Native components are not covered here because
// mobile/node_modules is not part of the root install.
module.exports = {
  displayName: 'mobile',
  testEnvironment: 'node',
  roots: ['<rootDir>/mobile/lib', '<rootDir>/mobile/store', '<rootDir>/mobile/hooks'],
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    // TS2307 is ignored because mobile's native deps (expo-router, react-native)
    // are compiled away or resolved on device and are not installed at the repo root.
    '^.+\\.(t|j)sx?$': [
      'ts-jest',
      { tsconfig: 'tsconfig.jest.json', diagnostics: { ignoreCodes: ['TS2307'] } },
    ],
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'json'],
};
