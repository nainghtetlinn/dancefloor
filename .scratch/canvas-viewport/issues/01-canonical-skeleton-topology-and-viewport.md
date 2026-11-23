# 01: Canonical Skeleton Topology & Coordinate Viewport with Unit Tests

**What to build:** A single source of truth for MoveNet 17-keypoint skeleton topology (`BONE_CONNECTIONS`, adjacency map, COCO names), and a pure coordinate transformation & hit-testing module (`projectPoint`, `toNormalizedCoords`, `hitTestKeypoint`). Verified with unit tests covering camera mirroring, scaling, and proximity detection.

**Blocked by:** None (can start immediately)

**Status:** closed

- [x] Create `skeleton-topology.ts` defining canonical bone pairs, adjacency lists, and COCO keypoint names
- [x] Create `canvas-viewport.ts` containing pure mathematical coordinate transformations (`projectPoint`, `toNormalizedCoords`)
- [x] Implement `hitTestKeypoint` with configurable hit radius, threshold checking, and mirror transformation
- [x] Unit test suite verifying corner projections, aspect-ratio scaling, mirroring, and hit test radiuses
