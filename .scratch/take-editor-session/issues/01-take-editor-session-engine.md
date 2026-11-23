# 01: Core Take Editor Session Engine with Headless Unit Tests

**What to build:** A standalone, framework-agnostic `TakeEditorSession` class and state engine that manages the active frame draft, keypoint coordinate modifications, confidence score adjustments, undo/redo history stacks, active selection transitions, and dirty/commit lifecycle. Tested completely headless with zero React or DOM dependencies.

**Blocked by:** None (can start immediately)

**Status:** closed

- [x] Immutable frame cloning on initialization
- [x] Semantic commands: `moveKeypoint(index, y, x)`, `placeMissingKeypoint(index, y, x)`, `removeKeypoint(index)`
- [x] Active keypoint selection state transitions: `selectKeypoint(index | null)`
- [x] Tool mode selection: `setTool("drag" | "remove")`
- [x] Undo and redo history stack (`undo()`, `redo()`, `canUndo`, `canRedo`)
- [x] Dirty tracking and commit/revert boundary (`isDirty`, `commit()`, `revert()`)
- [x] Headless unit test suite passing with node test runner
