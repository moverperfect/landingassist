import { expect, test } from '@playwright/test'
import { openPage } from './helpers'

test('links to the terms from the map, and back', async ({ page }) => {
  await openPage(page)
  await page.click('#top-panel a[href="/terms.html"]')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Terms and privacy')
  await expect(page.locator('.important')).toContainText('follow your instructor\'s briefing')
  // Esri's agreement: users of the map must be told to follow its terms
  await expect(page.locator('a[href*="esri.com"][href*="platform-legal"]')).toBeVisible()
  const scrolls: boolean = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(scrolls).toBe(false)
  await page.click('a[href="/"]')
  await expect(page.locator('#dz-button')).toBeVisible()
})
