# 02: React Adapter Hook & Skeleton Inspector Integration

**What to build:** A React adapter hook (`useTakeEditorSession`) that subscribes to the `TakeEditorSession` engine, and refactoring `SkeletonInspector` to consume session commands directly. Clicking nodes or using remove mode in the schematic SVG inspector mutates the draft session directly, eliminating prop drilling between inspector and parent.

**Blocked by:** 01: Core Take Editor Session Engine with Headless Unit Tests

**Status:** closed

- [x] `useTakeEditorSession` adapter hook synchronizing session state with React rendering
- [x] Refactor `SkeletonInspectorProps` to remove redundant callbacks and bind directly to session
- [x] Keypoint click in inspector sets active index or removes keypoint depending on tool
- [x] Typechecking and linter pass cleanly
