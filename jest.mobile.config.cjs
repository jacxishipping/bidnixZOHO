// Unit tests for dependency-free helpers under mobile/lib, mobile/store and
// mobile/hooks. React Native components are not covered here because
// mobile/node_modules is not part of the root install.
module.exports = {
  displayName: 'mobile',
  testEnvironment: 'node',
  roots: ['<rootDir>/mobile/lib', '<rootDir>/mobile/store', '<rootDir>/mobile/hooks'],
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    // TS2307 and TS2304 are ignored because mobile's native deps
    // (expo-router, react-native) and their globals (__DEV__) are compiled
    // away or resolved on device and are not installed at the repo root.
    '^.+\\.(t|j)sx?$': [
      'ts-jest',
      { tsconfig: 'tsconfig.jest.mobile.json', diagnostics: { ignoreCodes: ['TS2307', 'TS2304'] } },
    ],
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'json'],
  moduleNameMapper: {
    // Mirrors the "@/*" path alias of mobile/tsconfig.json.
    '^@/(.*)$': '<rootDir>/mobile/$1',
  },
};
