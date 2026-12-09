import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e", workers: 1, retries: 0, timeout: 60000,
  use: { baseURL: "http://localhost:3100", ...devices["Desktop Chrome"], trace: "off", screenshot: "off", video: "off" },
  reporter: "list"
});
