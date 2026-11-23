# 04: KeyPoseEditor Lifecycle, Undo/Redo Controls, and Prop Cleanup

**What to build:** Full consolidation inside `KeyPoseEditor`. Hooks up "Save Changes", auto-commit on back navigation, adds Undo/Redo UI controls powered by the session, and deletes 11 redundant callback and state props from `KeyPoseEditor.tsx`.

**Blocked by:** 03: Canvas Interaction & Placement Session Integration

**Status:** closed

- [x] Instantiate `TakeEditorSession` per selected take inside `KeyPoseEditor`
- [x] "Save Changes" invokes `session.commit()` and updates `useRecordingStore`
- [x] Back button auto-saves if session is dirty and exits
- [x] Undo and Redo buttons connected to `session.undo()` / `session.redo()`
- [x] Delete 11 redundant callback and state props across KeyPoseEditor and child components
- [x] Full typecheck and tests pass
