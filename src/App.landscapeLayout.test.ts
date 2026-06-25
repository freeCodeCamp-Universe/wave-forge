import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const appCss = readFileSync(join(process.cwd(), 'src/App.css'), 'utf8')

const getMediaBlock = (query: string): string => {
  const mediaStart = appCss.indexOf(`@media (${query}) {`)
  expect(mediaStart).toBeGreaterThanOrEqual(0)

  const blockStart = appCss.indexOf('{', mediaStart)
  let depth = 0

  for (let index = blockStart; index < appCss.length; index += 1) {
    const char = appCss[index]

    if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1

      if (depth === 0) {
        return appCss.slice(blockStart + 1, index)
      }
    }
  }

  throw new Error(`Unable to find end of @media (${query}) block`)
}

describe('short landscape layout CSS', () => {
  const landscapeBlock = getMediaBlock('max-height: 500px) and (orientation: landscape')

  it.each([
    ['mobile landscape', 844, 390],
    ['large mobile landscape', 932, 430],
  ])('uses compact chrome for %s %ix%i', (_label, width, height) => {
    expect(width).toBeGreaterThan(height)
    expect(height).toBeLessThanOrEqual(500)
    expect(landscapeBlock).toContain('.daw-toolbar')
    expect(landscapeBlock).toContain('padding: 0.2rem 0.5rem;')
    expect(landscapeBlock).toContain('.transport {')
    expect(landscapeBlock).toContain('gap: 0.28rem;')
    expect(landscapeBlock).toContain('.workspace-tab')
    expect(landscapeBlock).toContain('min-height: 1.75rem;')
  })

  it('caps and scrolls the inspector in short landscape screens', () => {
    expect(landscapeBlock).toContain('.daw-workspace__inspector')
    expect(landscapeBlock).toContain('max-height: 30vh;')
    expect(landscapeBlock).toContain('overflow-y: auto;')
  })

  it('keeps workspace content internally bounded instead of enabling page scroll', () => {
    expect(landscapeBlock).toContain('.daw-workspace')
    expect(landscapeBlock).toContain('min-height: 0;')
    expect(landscapeBlock).toContain('overflow: hidden;')
    expect(landscapeBlock).toContain('.timeline__toolbar')
    expect(landscapeBlock).toContain('.piano-roll__header')
    expect(landscapeBlock).toContain('.mixer-tab-scroll')
  })
})
