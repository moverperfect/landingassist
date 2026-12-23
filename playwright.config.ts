import { defineConfig } from '@playwright/test'

const ci = process.env.CI !== undefined

export default defineConfig({
  testDir: 'e2e',
  // Not *.test.ts, so Vitest leaves these to Playwright
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  // Two at a time: the openclaw server's RAM is shared, and two is plenty here
  workers: 2,
  forbidOnly: ci,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    // Phone first, like the site
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    // Not a real key: the tests answer every tile request themselves
    env: { VITE_ESRI_KEY: 'test-key' },
    reuseExistingServer: !ci,
    timeout: 120_000
  }
})
