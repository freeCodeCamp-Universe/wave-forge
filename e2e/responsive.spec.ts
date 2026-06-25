import { expect, test, type Locator, type Page } from '@playwright/test'

const VIEWPORTS = [
  { name: 'mobile portrait small', width: 390, height: 844 },
  { name: 'mobile portrait large', width: 430, height: 932 },
  { name: 'tablet portrait', width: 768, height: 1024 },
  { name: 'tablet landscape', width: 1024, height: 768 },
  { name: 'mobile landscape small', width: 844, height: 390 },
  { name: 'mobile landscape large', width: 932, height: 430 },
] as const

const expectElementInViewport = async (
  locator: Locator,
  viewport: { width: number; height: number }
) => {
  const box = await locator.boundingBox()

  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(0)
  expect(box!.height).toBeGreaterThan(0)
  expect(box!.x).toBeGreaterThanOrEqual(-1)
  expect(box!.y).toBeGreaterThanOrEqual(-1)
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1)
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1)
}

const expectNoHorizontalPageScroll = async (page: Page) => {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const documentElement = document.documentElement
          return Math.max(
            0,
            document.body.scrollWidth - window.innerWidth,
            documentElement.scrollWidth - documentElement.clientWidth
          )
        }),
      { message: 'page should not gain horizontal document/body scroll' }
    )
    .toBeLessThanOrEqual(1)
}

const openHeaderMenu = async (page: Page, name: string) => {
  const menuButton = page.getByRole('button', { name })
  await menuButton.scrollIntoViewIfNeeded()
  await menuButton.click()
}

const openProject = async (page: Page, projectName: string) => {
  await page.goto('/')

  const createProjectDialog = page.getByRole('dialog', { name: 'Create project' })
  await expect(createProjectDialog).toBeVisible()
  await expectElementInViewport(
    createProjectDialog,
    page.viewportSize() ?? { width: 1280, height: 720 }
  )
  await page.getByLabel('Project name').fill(projectName)
  await page.getByRole('button', { name: 'Create Project' }).click()
  await expect(createProjectDialog).toBeHidden()
}

const addTracksForMixerOverflow = async (page: Page) => {
  for (let index = 0; index < 6; index += 1) {
    await openHeaderMenu(page, 'Track')
    await page.getByRole('button', { name: 'Add Audio Track' }).click()
  }
}

const expectWorkspaceTabsReachable = async (
  page: Page,
  viewport: { width: number; height: number }
) => {
  const tabNames = ['Timeline', 'Piano Roll', 'Drum Editor', 'Mixer']

  for (const name of tabNames) {
    const tab = page.getByRole('button', { name })
    await tab.scrollIntoViewIfNeeded()
    await expect(tab).toBeVisible()
    await expectElementInViewport(tab, viewport)
  }
}

const expectTransportVisible = async (page: Page, viewport: { width: number; height: number }) => {
  const transport = page.getByRole('region', { name: 'Transport' })
  await expect(transport).toBeVisible()
  await expectElementInViewport(transport, viewport)

  for (const title of ['Play', 'Stop']) {
    const control = page.locator(`.transport-btn[title="${title}"]`)
    await expect(control).toBeVisible()
    await expectElementInViewport(control, viewport)
  }

  const record = page.locator('.transport-btn[title^="Record"]')
  await expect(record).toBeVisible()
  await expectElementInViewport(record, viewport)
}

const expectTimelineCanvasVisible = async (page: Page) => {
  await page.getByRole('button', { name: 'Timeline' }).click()
  const timeline = page.getByRole('region', { name: 'Timeline' })
  const canvas = timeline.locator('canvas')

  await expect(timeline).toBeVisible()
  await expect(canvas).toBeVisible()

  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(120)
  expect(box!.height).toBeGreaterThan(80)
}

const expectInspectorDoesNotCrushWorkspace = async (
  page: Page,
  viewport: { width: number; height: number }
) => {
  await page.getByRole('button', { name: 'Timeline' }).click()
  await page.getByRole('button', { name: 'Select track: Audio Track 1' }).click()

  const workspace = page.locator('.daw-workspace')
  const timeline = page.getByRole('region', { name: 'Timeline' })
  const inspector = page.getByRole('complementary', { name: 'Inspector' })

  await expect(inspector).toBeVisible()

  const workspaceBox = await workspace.boundingBox()
  const timelineBox = await timeline.boundingBox()
  const inspectorBox = await inspector.boundingBox()

  expect(workspaceBox).not.toBeNull()
  expect(timelineBox).not.toBeNull()
  expect(inspectorBox).not.toBeNull()

  expect(timelineBox!.width).toBeGreaterThan(Math.min(260, viewport.width * 0.45))
  expect(timelineBox!.height).toBeGreaterThan(viewport.height <= 500 ? 70 : 160)

  if (viewport.width <= 700) {
    expect(inspectorBox!.y).toBeGreaterThanOrEqual(timelineBox!.y + timelineBox!.height - 1)
    expect(inspectorBox!.width).toBeGreaterThanOrEqual(workspaceBox!.width - 2)
  }

  if (viewport.height <= 500) {
    expect(inspectorBox!.height).toBeLessThanOrEqual(viewport.height * 0.3 + 2)
  }
}

const expectMixerScrollsHorizontally = async (page: Page) => {
  await addTracksForMixerOverflow(page)
  await page.getByRole('button', { name: 'Mixer' }).click()
  await expect(page.getByRole('region', { name: 'Mixer' })).toBeVisible()

  const mixerScroller = page.locator('.mixer-tab-scroll')
  await expect(mixerScroller).toBeVisible()
  await expect
    .poll(
      () =>
        mixerScroller.evaluate((element) => element.scrollWidth - element.clientWidth),
      { message: 'mixer should expose horizontal scroll when channels overflow' }
    )
    .toBeGreaterThan(0)

  await mixerScroller.evaluate((element) => {
    element.scrollLeft = element.scrollWidth
  })
  const scrollLeft = await mixerScroller.evaluate((element) => element.scrollLeft)
  expect(scrollLeft).toBeGreaterThan(0)
}

const expectModalInViewport = async (
  locator: Locator,
  viewport: { width: number; height: number }
) => {
  await expect(locator).toBeVisible()
  await expectElementInViewport(locator, viewport)
}

const expectProjectBrowserUsable = async (
  page: Page,
  viewport: { width: number; height: number }
) => {
  await openHeaderMenu(page, 'File')
  await page.getByRole('button', { name: 'Projects' }).click()

  const projectBrowser = page.getByRole('dialog', { name: 'Projects' })
  await expectModalInViewport(projectBrowser, viewport)
  await expect(projectBrowser.getByPlaceholder('Search projects')).toBeVisible()
  await expect(projectBrowser.getByRole('button', { name: 'Close Projects' })).toBeVisible()

  const browserBounds = await projectBrowser.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }))
  expect(browserBounds.clientHeight).toBeGreaterThan(0)
  expect(browserBounds.scrollHeight).toBeGreaterThanOrEqual(browserBounds.clientHeight)
}

test.describe('WaveForge responsive layout', () => {
  for (const viewport of VIEWPORTS) {
    test(`${viewport.name} (${viewport.width}x${viewport.height})`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await openProject(page, `Responsive ${viewport.width}x${viewport.height}`)

      await expectNoHorizontalPageScroll(page)
      await expectTransportVisible(page, viewport)
      await expectWorkspaceTabsReachable(page, viewport)
      await expectTimelineCanvasVisible(page)
      await expectInspectorDoesNotCrushWorkspace(page, viewport)
      await expectMixerScrollsHorizontally(page)
      await expectNoHorizontalPageScroll(page)
      await expectProjectBrowserUsable(page, viewport)
    })
  }
})
