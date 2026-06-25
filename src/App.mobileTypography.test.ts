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

describe('mobile typography readability CSS', () => {
  const compactBlock = getMediaBlocks('max-width: 700px')

  it('defines mobile-only readable type tokens', () => {
    expect(appCss).toContain('--wf-mobile-type-caption: 0.72rem;')
    expect(appCss).toContain('--wf-mobile-type-label: 0.75rem;')
    expect(appCss).toContain('--wf-mobile-type-control: 0.8rem;')
  })

  it('raises readable labels and status text at the compact breakpoint', () => {
    expect(compactBlock).toContain('.transport-bpm-label')
    expect(compactBlock).toContain('.transport-midi__label')
    expect(compactBlock).toContain('.timeline__toolbar-label')
    expect(compactBlock).toContain('.mixer-routing-block__label')
    expect(compactBlock).toContain('.inspector-section__header')
    expect(compactBlock).toContain('.track-inspector-overview__field span')
    expect(compactBlock).toContain('.status-bar')
    expect(compactBlock).toContain('.project-complexity')
    expect(compactBlock).toContain('font-size: var(--wf-mobile-type-caption);')
  })

  it('raises operational control text without changing grid metadata selectors', () => {
    expect(compactBlock).toContain('.timeline__toolbar-command')
    expect(compactBlock).toContain('.mixer-display-toolbar__button')
    expect(compactBlock).toContain('.track-inspector__name-control')
    expect(compactBlock).toContain('.clip-inspector__action')
    expect(compactBlock).toContain('font-size: var(--wf-mobile-type-control);')
    expect(compactBlock).not.toContain('.piano-roll__pitch-label')
    expect(compactBlock).not.toContain('.piano-roll__bar-label')
    expect(compactBlock).not.toContain('.piano-roll__velocity-gutter')
  })
})
