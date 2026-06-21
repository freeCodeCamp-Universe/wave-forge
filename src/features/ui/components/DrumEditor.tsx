import { memo } from 'react'
import PianoRoll, { type PianoRollProps } from './PianoRoll'

type DrumEditorProps = Omit<PianoRollProps, 'editorMode'>

const DrumEditor = (props: DrumEditorProps) => <PianoRoll {...props} editorMode="drum" />

export default memo(DrumEditor)
