import { expect, test } from '@playwright/test'
import { openPage, readState, setValue } from './helpers'

test('remembers the drop zone and canopy settings between visits', async ({ page }) => {
  await openPage(page)
  await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
  await page.selectOption('#location-dropdown', 'hinton')
  await page.tap('#settings-button')
  await page.fill('#canopy-speed', '24')
  await page.locator('#canopy-speed').dispatchEvent('change')
  await page.reload()
  await expect(page.locator('#location-dropdown')).toHaveValue('hinton')
  await expect(page.locator('#canopy-speed')).toHaveValue('24')
})

test('ignores a canopy speed saved by the old page, which took any unit', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded') === null) {
      localStorage.setItem('canopy-speed', '35')
      sessionStorage.setItem('seeded', 'yes')
    }
  })
  await openPage(page)
  await expect(page.locator('#canopy-speed')).toHaveValue('20')
})

test('falls back to the first drop zone when the saved one no longer exists', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('location-dropdown', 'gone'))
  await openPage(page)
  await expect(page.locator('#location-dropdown')).toHaveValue('langar')
})

test('still works when the browser blocks storage', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, { get () { throw new DOMException('blocked', 'SecurityError') } })
    }
  })
  await openPage(page)
  await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
  expect((await readState(page)).points).toBe(4)
  await setValue(page, 'canopy-speed', '25')
  await page.locator('#canopy-speed').dispatchEvent('change')
  expect(errors).toEqual([])
})
