import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ProjectComplexityStatus } from './ProjectComplexityStatus'
import type { ProjectComplexityReport } from '../../project/complexity'

const createReport = (patch: Partial<ProjectComplexityReport> = {}): ProjectComplexityReport => ({
  score: 132,
  tier: 'large',
  label: 'Large Project',
  counts: {
    audioTracks: 0,
    midiTracks: 0,
    drumTracks: 0,
    busTracks: 0,
    audioClips: 0,
    midiClips: 0,
    inserts: 0,
    sends: 0,
    buses: 0,
    automationLanes: 0,
    automationPoints: 0,
    samplerTracks: 0,
    drumKitTracks: 0,
    synthTracks: 0,
  },
  message: 'Large project detected. Consider freezing completed tracks.',
  recommendations: ['Freeze Track', 'Bounce In Place', 'Export Stems'],
  futureHook: {
    performanceMode: false,
    meterReduction: false,
    lowerUiUpdateFrequency: false,
  },
  ...patch,
})

describe('ProjectComplexityStatus', () => {
  it('does not render quiet tiers', () => {
    const { container } = render(
      <ProjectComplexityStatus report={createReport({ message: null })} />
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('displays large project recommendations', () => {
    render(<ProjectComplexityStatus report={createReport()} />)

    expect(screen.getByLabelText('Project complexity')).toHaveTextContent('Large Project')
    expect(
      screen.getByText('Large project detected. Consider freezing completed tracks.')
    ).toBeInTheDocument()
    expect(screen.getByText('Freeze Track')).toBeInTheDocument()
    expect(screen.getByText('Bounce In Place')).toBeInTheDocument()
    expect(screen.getByText('Export Stems')).toBeInTheDocument()
  })
})
