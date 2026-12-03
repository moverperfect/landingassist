import { expect, test } from '@playwright/test'
import { openPage } from './helpers'

test('loads the Cloudflare Web Analytics beacon with a site token', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const beacon = page.waitForRequest('https://static.cloudflareinsights.com/beacon.min.js', { timeout: 10_000 })
  await openPage(page)
  await beacon
  const settings: unknown = await page.locator('script[data-cf-beacon]').evaluate(script => JSON.parse((script as HTMLScriptElement).dataset.cfBeacon ?? '{}'))
  // The token itself lives only in index.html; here, check the beacon got one in the right shape
  expect(settings).toEqual({ token: expect.stringMatching(/^[0-9a-f]{32}$/) })
  expect(errors).toEqual([])
})
