import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90000,
  retries: 1,
  workers: 1,
  use: {
    baseURL: process.env.KRIKBUZZ_WEB_URL ?? "https://krikbuzz-live-three.vercel.app",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "mobile",
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    },
    {
      name: "desktop",
      use: { viewport: { width: 1366, height: 900 } },
    },
  ],
});
