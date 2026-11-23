# 03: Canvas Interaction & Placement Session Integration

**What to build:** Connect `EditorCanvas` to the session engine. Dragging keypoints, clicking to place missing keypoints (with neighbor bone guides), and keyboard shortcuts (Delete/Backspace) trigger semantic commands on the session, eliminating manual array slicing and pointer-up reconciliation in the canvas view.

**Blocked by:** 02: React Adapter Hook & Skeleton Inspector Integration

**Status:** closed

- [x] Wire `EditorCanvas` to session commands: `moveKeypoint`, `placeMissingKeypoint`, `removeKeypoint`
- [x] Missing keypoint placement mode automatically resets active selection and clamps confidence to 1.0
- [x] Keyboard shortcut listener (Delete/Backspace) triggers `removeKeypoint` on active keypoint
- [x] Typechecking and linter pass cleanly
