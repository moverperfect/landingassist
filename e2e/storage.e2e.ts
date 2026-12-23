import { expect, test } from '@playwright/test'
import { chooseDropZone, openPage, readState, setValue } from './helpers'

test('remembers the drop zone and canopy settings between visits', async ({ page }) => {
  await openPage(page)
  await expect(page.locator('#forecast-time')).toHaveText(/09:00/)
  await chooseDropZone(page, 'Hinton')
  await page.tap('#settings-button')
  await page.fill('#canopy-speed', '24')
  await page.locator('#canopy-speed').dispatchEvent('change')
  await page.reload()
  await expect(page.locator('#dz-button')).toHaveText(/Hinton/)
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
  // The 20 mph it starts with
  await expect(page.locator('#canopy-speed')).toHaveValue('17.4')
})

test('falls back to Langar when the saved drop zone, here Errol, is no longer listed', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('location-dropdown', 'errol'))
  await openPage(page)
  await expect(page.locator('#dz-button')).toHaveText(/Langar/)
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
