# 03: EditorCanvas Integration & Redundant Constants Cleanup

**What to build:** Connects `EditorCanvas.tsx` to the frame compositor and viewport coordinate math, reducing `EditorCanvas.tsx` to a clean pointer event shell. Deletes duplicated bone edges and inline projection math, verified with end-to-end typechecks, tests, and linter runs.

**Blocked by:** 02: Layered Canvas Frame Compositor

**Status:** closed

- [x] Update `EditorCanvas.tsx` to use `renderEditorFrame` and `toNormalizedCoords` / `hitTestKeypoint`
- [x] Update `PoseThumbnail.tsx` to use canonical topology
- [x] Remove duplicate bone arrays from `constants.ts` (re-export canonical topology where needed)
- [x] Verify full test suite, tsc, and biome linter cleanly
