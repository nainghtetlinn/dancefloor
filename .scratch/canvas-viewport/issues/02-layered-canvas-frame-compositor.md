# 02: Layered Canvas Frame Compositor

**What to build:** A dedicated `renderEditorFrame(ctx, options)` compositor module encapsulating background fill, onion-skin previous pose, delta motion vectors, current skeleton bones, placement guide lines, selection halos, and remove tool indicators. Updates `use-draw.ts` to consume the canonical topology.

**Blocked by:** 01: Canonical Skeleton Topology & Coordinate Viewport with Unit Tests

**Status:** closed

- [x] Implement `renderEditorFrame` compositor in `editor-frame-compositor.ts`
- [x] Refactor `src/hooks/use-draw.ts` to use canonical `BONE_CONNECTIONS` from `skeleton-topology.ts`
- [x] Support composite layers: background, onion skin, movement vectors, placement guides, keypoint halos, remove markers
- [x] Verify drawing pipeline with headless test / typechecks
