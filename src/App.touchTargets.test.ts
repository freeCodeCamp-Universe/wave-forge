import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const appCss = readFileSync(join(process.cwd(), 'src/App.css'), 'utf8')

const getMediaBlocks = (query: string): string => {
  const mediaQuery = `@media (${query}) {`
  const blocks: string[] = []
  let searchStart = 0

  while (searchStart < appCss.length) {
    const mediaStart = appCss.indexOf(mediaQuery, searchStart)
    if (mediaStart === -1) break

    const blockStart = appCss.indexOf('{', mediaStart)
    let depth = 0

    for (let index = blockStart; index < appCss.length; index += 1) {
      const char = appCss[index]

      if (char === '{') {
        depth += 1
      } else if (char === '}') {
        depth -= 1

        if (depth === 0) {
          blocks.push(appCss.slice(blockStart + 1, index))
          searchStart = index + 1
          break
        }
      }
    }
  }

  expect(blocks.length).toBeGreaterThan(0)
  return blocks.join('\n')
}

describe('mobile touch target sizing CSS', () => {
  const compactBlock = getMediaBlocks('max-width: 700px')
  const tightBlock = getMediaBlocks('max-width: 500px')

  it('defines reusable touch target tokens', () => {
    expect(appCss).toContain('--wf-touch-target-sm: 2.2rem;')
    expect(appCss).toContain('--wf-touch-target-md: 2.45rem;')
  })

  it('raises critical editor controls toward touch-friendly sizing at 700px', () => {
    expect(compactBlock).toContain('.transport-btn,')
    expect(compactBlock).toContain('.timeline__toolbar-btn')
    expect(compactBlock).toContain('.timeline__toolbar-command,')
    expect(compactBlock).toContain('.piano-roll__tool-btn,')
    expect(compactBlock).toContain('.piano-roll__icon-btn')
    expect(compactBlock).toContain('.mixer-display-toolbar__button,')
    expect(compactBlock).toContain('var(--wf-touch-target-sm)')
  })

  it('prioritizes transport, workspace tabs, and timeline actions at 500px', () => {
    expect(tightBlock).toContain('.transport-btn')
    expect(tightBlock).toContain('.workspace-tab')
    expect(tightBlock).toContain('.timeline__toolbar-command')
    expect(tightBlock).toContain('var(--wf-touch-target-md)')
    expect(tightBlock).not.toContain('width: 30px;')
    expect(tightBlock).not.toContain('height: 30px;')
  })
})
