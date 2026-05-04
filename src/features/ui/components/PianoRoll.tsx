import { useState, useCallback, useRef } from 'react';

type Note = {
  id: string;
  pitch: number;
  start: number;
  duration: number;
};

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const getPitchName = (midiNote: number): string => {
  const octave = Math.floor(midiNote / 12) - 1;
  const noteIndex = midiNote % 12;
  return `${PITCH_NAMES[noteIndex]}${octave}`;
};

const PITCH_COUNT = 24;
const MIN_PITCH = 60; // C4
const BEAT_WIDTH = 60;
const PITCH_HEIGHT = 20;
const TOTAL_BEATS = 32;

const PianoRoll = () => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const getGridPosition = (e: React.MouseEvent): { pitch: number; beat: number } | null => {
    const container = containerRef.current;
    if (!container) return null;

    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left + container.scrollLeft;
    const y = e.clientY - rect.top + container.scrollTop;

    const beat = Math.floor(x / BEAT_WIDTH);
    const pitchIndex = Math.floor(y / PITCH_HEIGHT);
    const pitch = MIN_PITCH + (PITCH_COUNT - 1 - pitchIndex);

    if (beat < 0 || beat >= TOTAL_BEATS || pitchIndex < 0 || pitchIndex >= PITCH_COUNT) {
      return null;
    }

    return { pitch, beat };
  };

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    const pos = getGridPosition(e);
    if (!pos) return;

    const newNote: Note = {
      id: crypto.randomUUID(),
      pitch: pos.pitch,
      start: pos.beat,
      duration: 1,
    };

    setNotes(prev => [...prev, newNote]);
    setIsDrawing(true);
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDrawing) return;

    const pos = getGridPosition(e);
    if (!pos) return;

    setNotes(prev => {
      const lastNote = prev[prev.length - 1];
      if (!lastNote) return prev;

      const newDuration = Math.max(1, pos.beat - lastNote.start + 1);
      return [...prev.slice(0, -1), { ...lastNote, duration: newDuration }];
    });
  }, [isDrawing]);

  const handleMouseUp = useCallback(() => {
    setIsDrawing(false);
  }, []);

  const handleDeleteNote = useCallback((noteId: string) => {
    setNotes(prev => prev.filter(n => n.id !== noteId));
  }, []);

  return (
    <div className="piano-roll">
      <div className="piano-roll__header">
        <span className="piano-roll__title">Piano Roll</span>
        <span className="piano-roll__info">{notes.length} notes</span>
      </div>

      <div className="piano-roll__container" ref={containerRef}>
        <div className="piano-roll__grid" style={{ width: TOTAL_BEATS * BEAT_WIDTH }} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp}>
          {Array.from({ length: PITCH_COUNT }, (_, i) => {
            const pitch = MIN_PITCH + (PITCH_COUNT - 1 - i);
            const isBlack = PITCH_NAMES[pitch % 12].includes('#');
            return (
              <div
                key={pitch}
                className={`piano-roll__pitch-row${isBlack ? ' piano-roll__pitch-row--black' : ''}`}
                style={{ top: i * PITCH_HEIGHT, height: PITCH_HEIGHT }}
              >
                <div className="piano-roll__pitch-label">
                  {getPitchName(pitch)}
                </div>
              </div>
            );
          })}

          {Array.from({ length: TOTAL_BEATS }, (_, i) => (
            <div
              key={`beat-${i}`}
              className="piano-roll__beat-line"
              style={{ left: i * BEAT_WIDTH }}
            />
          ))}

          {notes.map(note => {
            const pitchIndex = PITCH_COUNT - 1 - (note.pitch - MIN_PITCH);
            return (
              <div
                key={note.id}
                className="piano-roll__note"
                style={{
                  left: note.start * BEAT_WIDTH,
                  top: pitchIndex * PITCH_HEIGHT,
                  width: note.duration * BEAT_WIDTH,
                  height: PITCH_HEIGHT,
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                }}
                onDoubleClick={() => handleDeleteNote(note.id)}
                title="Double-click to delete"
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default PianoRoll;
