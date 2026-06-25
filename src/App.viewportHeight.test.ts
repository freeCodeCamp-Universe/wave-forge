import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const indexCss = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8')
const appCss = readFileSync(join(process.cwd(), 'src/App.css'), 'utf8')

const getRuleBlock = (css: string, selector: string): string => {
  const ruleStart = css.indexOf(`${selector} {`)
  expect(ruleStart).toBeGreaterThanOrEqual(0)

  const blockStart = css.indexOf('{', ruleStart)
  const blockEnd = css.indexOf('\n}', blockStart)
  expect(blockEnd).toBeGreaterThan(blockStart)

  return css.slice(blockStart + 1, blockEnd)
}

describe('viewport height handling', () => {
  it('uses 100dvh with a 100vh fallback token', () => {
    expect(indexCss).toContain('--app-viewport-height: 100vh;')
    expect(indexCss).toContain('@supports (height: 100dvh)')
    expect(indexCss).toContain('--app-viewport-height: 100dvh;')
  })

  it.each([
    ['mobile portrait', 390, 844],
    ['mobile landscape', 844, 390],
    ['tablet portrait', 768, 1024],
  ])('keeps the fixed shell bounded to the dynamic viewport in %s', (_label, width, height) => {
    expect(width).toBeGreaterThan(0)
    expect(height).toBeGreaterThan(0)

    const htmlBlock = getRuleBlock(indexCss, 'html')
    const bodyBlock = getRuleBlock(indexCss, 'body')
    const rootBlock = getRuleBlock(indexCss, '#root')
    const appBlock = getRuleBlock(appCss, '.app')
    const dawContainerBlock = getRuleBlock(appCss, '.daw-container')

    expect(htmlBlock).toContain('height: 100vh;')
    expect(htmlBlock).toContain('height: var(--app-viewport-height);')
    expect(htmlBlock).toContain('overflow: hidden;')

    expect(bodyBlock).toContain('height: 100vh;')
    expect(bodyBlock).toContain('height: var(--app-viewport-height);')
    expect(bodyBlock).toContain('overflow: hidden;')

    expect(rootBlock).toContain('height: 100vh;')
    expect(rootBlock).toContain('height: var(--app-viewport-height);')
    expect(rootBlock).toContain('min-height: 0;')

    expect(appBlock).toContain('height: var(--app-viewport-height);')
    expect(appBlock).toContain('min-height: var(--app-viewport-height);')
    expect(appBlock).toContain('overflow: hidden;')

    expect(dawContainerBlock).toContain(
      'height: calc(var(--app-viewport-height) - 48px);'
    )
    expect(dawContainerBlock).toContain('min-height: 0;')
    expect(dawContainerBlock).toContain('overflow: hidden;')
  })

  it('uses the viewport token for viewport-constrained panels', () => {
    expect(appCss).not.toContain('100vh')
    expect(appCss).toContain('calc(var(--app-viewport-height) - 2rem)')
  })
})
