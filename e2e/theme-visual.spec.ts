import { expect, test, type Locator, type Page } from '@playwright/test'

const THEMES = ['light', 'dark'] as const
type ThemeName = (typeof THEMES)[number]

const installTheme = async (page: Page, theme: ThemeName) => {
  await page.addInitScript((themeName) => {
    window.localStorage.setItem('waveforge-theme', themeName)
    document.documentElement.setAttribute('data-theme', themeName)
  }, theme)
}

const stabilizePage = async (page: Page) => {
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-delay: 0s !important;
        animation-duration: 0s !important;
        caret-color: transparent !important;
        transition-delay: 0s !important;
        transition-duration: 0s !important;
      }
    `,
  })
  await page.evaluate(() => document.fonts?.ready)
}

const expectActiveTheme = async (page: Page, theme: ThemeName) => {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.getAttribute('data-theme')))
    .toBe(theme)
}

const expectThemeScreenshot = async (locator: Locator, name: string) => {
  await expect(locator).toHaveScreenshot(name, {
    animations: 'disabled',
    caret: 'hide',
    maxDiffPixelRatio: 0.02,
  })
}

const openProject = async (page: Page, theme: ThemeName) => {
  await installTheme(page, theme)
  await page.goto('/')
  await stabilizePage(page)
  await expectActiveTheme(page, theme)

  const startupDialog = page.getByRole('dialog', { name: 'Welcome to WaveForge' })
  await expect(startupDialog).toBeVisible()
  await page.getByLabel('Project name').fill(`Theme Visual ${theme}`)
  await page.getByRole('button', { name: 'Create New Project' }).click()
  await expect(startupDialog).toBeHidden()
  await stabilizePage(page)
  await expectActiveTheme(page, theme)
}

const openHeaderMenu = async (page: Page, name: string) => {
  await page.getByRole('button', { name }).click()
}

test.describe('WaveForge theme visual regression', () => {
  for (const theme of THEMES) {
    test.describe(theme, () => {
      test('Startup dialog', async ({ page }) => {
        await installTheme(page, theme)
        await page.goto('/')
        await stabilizePage(page)
        await expectActiveTheme(page, theme)

        await expectThemeScreenshot(
          page.getByRole('dialog', { name: 'Welcome to WaveForge' }),
          `${theme}-startup-dialog.png`
        )
      })

      test('Projects dialog', async ({ page }) => {
        await openProject(page, theme)
        await openHeaderMenu(page, 'File')
        await page.getByRole('button', { name: 'Projects' }).click()

        await expectThemeScreenshot(
          page.getByRole('dialog', { name: 'Projects' }),
          `${theme}-projects-dialog.png`
        )
      })

      test('Timeline', async ({ page }) => {
        await openProject(page, theme)
        await page.getByRole('button', { name: 'Timeline' }).click()

        await expectThemeScreenshot(
          page.getByRole('region', { name: 'Timeline' }),
          `${theme}-timeline.png`
        )
      })

      test('Piano Roll', async ({ page }) => {
        await openProject(page, theme)
        await page.getByRole('button', { name: 'Piano Roll' }).click()

        await expectThemeScreenshot(page.locator('.piano-roll'), `${theme}-piano-roll.png`)
      })

      test('Mixer', async ({ page }) => {
        await openProject(page, theme)
        await page.getByRole('button', { name: 'Mixer' }).click()

        await expectThemeScreenshot(
          page.getByRole('region', { name: 'Mixer' }),
          `${theme}-mixer.png`
        )
      })

      test('Inspector', async ({ page }) => {
        await openProject(page, theme)
        await page.getByRole('button', { name: 'Timeline' }).click()
        await page.getByRole('button', { name: 'Select track: Audio Track 1' }).click()

        await expectThemeScreenshot(
          page.getByRole('complementary', { name: 'Inspector' }),
          `${theme}-inspector.png`
        )
      })
    })
  }
})
