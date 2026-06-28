import type { MixerState } from '../mixer/types'
import type { TimelineState } from '../timeline/types'
import type { ProjectOperationLog } from './events'

export const PROJECT_SCHEMA_VERSION = 2

export interface ProjectMetadata {
  schemaVersion: number
  revision: number
  author?: string
  notes?: string
  genre?: string
  createdDate?: string
  lastModified?: string
  bpm?: number
  timeSignature?: [number, number]
  lastOperationId?: string
  migratedFromVersion?: number
  sampledStringsReplaced?: boolean
}

export interface PersistentProjectState {
  timeline: TimelineState
  mixerState: MixerState
  operationLog: ProjectOperationLog
}

export interface EphemeralProjectUiState {
  selectedTrackId: string | null
  selectedClipId: string | null
  selectedClipIds: string[]
  activeTab: 'arrangement' | 'piano' | 'mixer'
  timelineSnapEnabled: boolean
  automationVisible: boolean
}

export const createProjectMetadata = (patch: Partial<ProjectMetadata> = {}): ProjectMetadata => ({
  schemaVersion: PROJECT_SCHEMA_VERSION,
  revision: 0,
  ...patch,
})
