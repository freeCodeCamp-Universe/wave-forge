import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ProjectAssetManagerItem } from '../../assets/projectAssets'
import { ProjectAssetManager } from './ProjectAssetManager'

const createAsset = (
  overrides: Partial<ProjectAssetManagerItem> = {}
): ProjectAssetManagerItem => ({
  id: 'asset-1',
  kind: 'imported-audio',
  name: 'Loop.wav',
  size: 2048,
  duration: 12.5,
  sampleRate: 44100,
  usageCount: 1,
  status: 'used',
  trackName: 'Audio 1',
  ...overrides,
})

describe('ProjectAssetManager', () => {
  it('shows asset metadata, usage counts, and inventory summaries', () => {
    render(
      <ProjectAssetManager
        assets={[
          createAsset({ usageCount: 2 }),
          createAsset({
            id: 'missing-asset',
            name: 'Missing.wav',
            status: 'missing',
            size: 0,
            duration: 0,
            sampleRate: 0,
            usageCount: 3,
          }),
          createAsset({
            id: 'unused-asset',
            name: 'Unused.wav',
            status: 'unused',
            usageCount: 0,
          }),
        ]}
        onClose={vi.fn()}
        onRemoveUnusedAssets={vi.fn()}
      />
    )

    expect(screen.getByText('3 assets').closest('[role="status"]')).toHaveAttribute(
      'aria-atomic',
      'true'
    )
    expect(screen.getByText('1 unused')).toBeInTheDocument()
    expect(screen.getByText('1 missing')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Usage' })).toBeInTheDocument()
    const usedRow = screen.getByText('Loop.wav').closest('tr')
    expect(usedRow).not.toBeNull()
    expect(within(usedRow!).getByText('2.0 KB')).toBeInTheDocument()
    expect(within(usedRow!).getByText('0:12.5')).toBeInTheDocument()
    expect(within(usedRow!).getByText('44.1 kHz')).toBeInTheDocument()

    const missingRow = screen.getByText('Missing.wav').closest('tr')
    expect(missingRow).not.toBeNull()
    expect(within(missingRow!).getByText('3')).toBeInTheDocument()
  })

  it('relinks missing assets and removes unused assets from manager actions', () => {
    const onRelinkMissingAsset = vi.fn()
    const onRemoveUnusedAssets = vi.fn()
    const missingAsset = createAsset({
      id: 'missing-asset',
      name: 'Missing.wav',
      status: 'missing',
      usageCount: 1,
    })

    render(
      <ProjectAssetManager
        assets={[
          missingAsset,
          createAsset({ id: 'unused-asset', name: 'Unused.wav', status: 'unused', usageCount: 0 }),
        ]}
        onClose={vi.fn()}
        onRemoveUnusedAssets={onRemoveUnusedAssets}
        onRelinkMissingAsset={onRelinkMissingAsset}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Relink' }))
    expect(onRelinkMissingAsset).toHaveBeenCalledWith(missingAsset)

    fireEvent.click(screen.getByRole('button', { name: 'Remove Unused Assets' }))
    expect(onRemoveUnusedAssets).toHaveBeenCalledTimes(1)
  })

  it('announces loading and empty table states', () => {
    const { rerender } = render(
      <ProjectAssetManager
        assets={[]}
        isLoading
        onClose={vi.fn()}
        onRemoveUnusedAssets={vi.fn()}
      />
    )

    expect(screen.getByText('Loading assets...')).toHaveAttribute('role', 'status')

    rerender(
      <ProjectAssetManager assets={[]} onClose={vi.fn()} onRemoveUnusedAssets={vi.fn()} />
    )

    expect(screen.getByText('No project audio assets.')).toHaveAttribute('role', 'status')
  })
})
