import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const violationSummary = (violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations']) =>
  violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    targets: violation.nodes.map((node) => node.target),
  }))

test.describe('accessibility', () => {
  test('main app startup view has no automatically detectable WCAG A/AA violations', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByRole('dialog', { name: 'Welcome to WaveForge' })).toBeVisible()

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()

    expect(violationSummary(accessibilityScanResults.violations)).toEqual([])
  })
})
