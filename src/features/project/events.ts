import type { MixerInsertParams, MixerSendMode } from '../mixer/types'
import type {
  AutomationPoint,
  AutomationTarget,
  Clip,
  MidiNote,
  TimePosition,
} from '../timeline/types'

export type ProjectOperationScope = 'clip' | 'midi-note' | 'mixer' | 'automation'

export interface ProjectOperationBase {
  id: string
  scope: ProjectOperationScope
  createdAt: number
  actorId?: string
}

export type ClipOperation =
  | (ProjectOperationBase & {
      scope: 'clip'
      type: 'clip.create'
      trackId: string
      clip: Clip
    })
  | (ProjectOperationBase & {
      scope: 'clip'
      type: 'clip.update'
      trackId: string
      clipId: string
      patch: Partial<Clip>
    })
  | (ProjectOperationBase & {
      scope: 'clip'
      type: 'clip.delete'
      trackId: string
      clipId: string
    })
  | (ProjectOperationBase & {
      scope: 'clip'
      type: 'clip.move'
      clipId: string
      sourceTrackId: string
      targetTrackId: string
      startTime: TimePosition
    })

export type MidiNoteOperation =
  | (ProjectOperationBase & {
      scope: 'midi-note'
      type: 'midi-note.create'
      clipId: string
      note: MidiNote
    })
  | (ProjectOperationBase & {
      scope: 'midi-note'
      type: 'midi-note.update'
      clipId: string
      noteId: string
      patch: Partial<MidiNote>
    })
  | (ProjectOperationBase & {
      scope: 'midi-note'
      type: 'midi-note.delete'
      clipId: string
      noteId: string
    })

export type MixerOperation =
  | (ProjectOperationBase & {
      scope: 'mixer'
      type: 'mixer.channel-volume.set'
      channelId: string
      volumeDb: number
    })
  | (ProjectOperationBase & {
      scope: 'mixer'
      type: 'mixer.channel-output.set'
      channelId: string
      destinationChannelId: string
    })
  | (ProjectOperationBase & {
      scope: 'mixer'
      type: 'mixer.send-level.set'
      channelId: string
      sendId: string
      level: number
    })
  | (ProjectOperationBase & {
      scope: 'mixer'
      type: 'mixer.send-mode.set'
      channelId: string
      sendId: string
      mode: MixerSendMode
    })
  | (ProjectOperationBase & {
      scope: 'mixer'
      type: 'mixer.insert-params.set'
      channelId: string
      insertId: string
      params: MixerInsertParams
    })

export type AutomationOperation =
  | (ProjectOperationBase & {
      scope: 'automation'
      type: 'automation.point.set'
      target: AutomationTarget
      point: AutomationPoint
    })
  | (ProjectOperationBase & {
      scope: 'automation'
      type: 'automation.point.delete'
      target: AutomationTarget
      pointId: string
    })
  | (ProjectOperationBase & {
      scope: 'automation'
      type: 'automation.lane-collapse.set'
      target: AutomationTarget
      collapsed: boolean
    })

export type ProjectOperation =
  | ClipOperation
  | MidiNoteOperation
  | MixerOperation
  | AutomationOperation

export interface ProjectOperationLog {
  baseRevision: number
  operations: ProjectOperation[]
}

export const createEmptyProjectOperationLog = (): ProjectOperationLog => ({
  baseRevision: 0,
  operations: [],
})
