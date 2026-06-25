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

describe('mobile workspace inspector layout CSS', () => {
  const compactWorkspaceBlock = getMediaBlock('max-width: 700px')

  it.each([
    ['390x844', 390],
    ['430x932', 430],
  ])('stacks the inspector below the editor at %s', (_label, width) => {
    expect(width).toBeLessThanOrEqual(700)
    expect(compactWorkspaceBlock).toContain('.daw-workspace {\n    flex-direction: column;')
    expect(compactWorkspaceBlock).toContain('.daw-workspace__inspector')
    expect(compactWorkspaceBlock).toContain('width: 100%;')
    expect(compactWorkspaceBlock).toContain('flex: 0 0 auto;')
    expect(compactWorkspaceBlock).toContain('border-left: 0;')
    expect(compactWorkspaceBlock).toContain('border-top: 1px solid var(--border-color);')
    expect(compactWorkspaceBlock).toContain('overflow-y: auto;')
  })

  it('preserves the side-by-side workspace layout at 768x1024', () => {
    expect(768).toBeGreaterThan(700)
    expect(appCss).not.toContain('@media (max-width: 900px) {\n  .daw-workspace')
  })
})
