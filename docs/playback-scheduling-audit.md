# Playback Scheduling Audit

This note records the playback timing cleanup for large WaveForge projects.

## Findings

- Audio clips were synced at absolute clip start times, but non-zero playhead starts did not trim the source offset or remaining duration.
- Looping was coordinated from the UI animation frame by pausing, moving the transport, rebuilding schedules, and restarting playback. That path can drift because it depends on frame timing rather than the audio transport clock.
- Automation was applied during playhead UI polling. That kept values moving, but it tied audio parameter updates to frame cadence instead of Tone transport event timing.
- MIDI notes were already scheduled on Tone Transport, but schedule stats did not expose how much work large clips created.

## Changes

- Audio clip scheduling now computes playhead-aware `start`, `offset`, and `duration` values before calling `Player.sync().start(...)`.
- Looping is configured on Tone Transport with `loopStart`, `loopEnd`, and `loop`, while the UI loop wrap is only a display fallback for tests and browsers that expose stale `seconds` during a frame.
- Automation points are scheduled on Tone Transport and cleared with other playback events.
- Playback scheduling now records lightweight stats: audio clip count, MIDI note count, automation event count, skipped clips, load promises, and scheduling duration.

## Stress Coverage

- Many MIDI clips: 20 tracks x 10 clips x 8 notes.
- Many audio clips: 10 tracks x 20 clips.
- Many automation points: 500 track volume points.
