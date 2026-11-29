module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  transform: {
    '^.+\\.js$': 'babel-jest',
  },
  collectCoverageFrom: [
    'src/core/**/*.js',
    'src/application/**/*.js',
    'src/infrastructure/parsers/**/*.js',
    'src/infrastructure/storage/**/*.js',
    'src/presentation/utils/**/*.js',
  ],
  coverageProvider: 'v8',
  coverageThreshold: {
    global: {
      statements: 89,
      branches: 80,
      functions: 78,
      lines: 89,
    },
  },
  clearMocks: true,
};
