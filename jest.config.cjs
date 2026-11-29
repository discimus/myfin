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
  ],
  coverageProvider: 'v8',
  clearMocks: true,
};
