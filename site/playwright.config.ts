import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4179';
export default defineConfig({
  testDir: './tests/e2e',
  webServer: {
    command: 'node tests/e2e/static-server.ts',
    url: baseURL,
    reuseExistingServer: false,
  },
  use: { baseURL, viewport: { width: 1024, height: 800 } },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
