process.env.TZ = process.env.TEST_TZ || "UTC";

module.exports = {
  preset: "jest-expo",
  testTimeout: 20000,
  setupFiles: ["./jest.setup.js"],
  testMatch: [
    "**/lib/**/*.test.ts",
    "**/lib/**/*.test.tsx",
    "**/features/**/*.test.ts",
    "**/features/**/*.test.tsx",
    "**/components/**/*.test.ts",
    "**/components/**/*.test.tsx",
  ],
};
