# Project State Architecture

This note audits the current WaveForge project file shape and records the boundaries added for future cloud sync and collaborative editing. It does not introduce networking.

## Current Serialization Format

Project files are exported as deterministic JSON through `serializeProjectToJson`. The persisted root object contains:

- `id`, `name`, `createdAt`, and `updatedAt`
- `metadata`, including `schemaVersion`, `revision`, and optional migration/operation markers
- `timeline`, including tracks, clips, MIDI notes, loop settings, tempo, and the current transport position
- `mixerState`, including track channels, buses, sends, outputs, and insert state
- `operationLog`, a stable append-only operation container reserved for sync/collaboration workflows

JSON exports do not include audio blob payloads. Audio asset references are preserved and marked missing when a plain JSON file is imported without the IndexedDB audio records.

## Persistent vs Ephemeral State

Persistent project state is represented by `PersistentProjectState`:

- timeline arrangement and MIDI data
- mixer routing and channel state
- project operation log

Ephemeral UI state is represented separately by `EphemeralProjectUiState`:

- selection
- active editor tab
- snap and automation visibility preferences

Existing React component state still owns the live UI values. The exported type gives future reducers/sync layers a clear boundary so transient UI concerns do not leak into project documents.

## Operation Model

`ProjectOperation` defines the stable event vocabulary for future sync:

- clip create, update, delete, and move
- MIDI note create, update, and delete
- mixer volume, output routing, send level/mode, and insert parameter changes
- automation point set/delete and lane collapse changes

The app does not yet replay or transmit these operations. For now they are schema groundwork with deterministic serialization and migration support.

## Versioning And Migrations

`PROJECT_SCHEMA_VERSION` is the project-document schema version. `migrateProject` upgrades legacy project objects by:

- normalizing old audio/MIDI clip shape
- reconciling mixer state against current tracks
- adding metadata when absent
- adding an empty operation log when absent
- recording `migratedFromVersion` for older documents

IndexedDB `DATABASE_VERSION` remains separate from the project schema version.
