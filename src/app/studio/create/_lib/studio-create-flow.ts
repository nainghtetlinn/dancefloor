import type { Keypoints } from "@/stores/useMoveNetStore";

export type StudioCreateStep = "upload" | "editor" | "preview";

export interface StudioStepMeta {
  id: StudioCreateStep;
  stepNumber: 1 | 2 | 3;
  label: string;
}

export const STUDIO_CREATE_STEPS: readonly StudioStepMeta[] = [
  { id: "upload", stepNumber: 1, label: "Upload Video" },
  { id: "editor", stepNumber: 2, label: "Select & Edit Key Poses" },
  { id: "preview", stepNumber: 3, label: "Preview & Publish" },
] as const;

export interface StudioStepPrerequisiteInput {
  hasVideo: boolean;
  keyPoses: readonly { keypoints: Keypoints | null }[];
}

function hasAllKeyPosesDetected(
  keyPoses: readonly { keypoints: Keypoints | null }[],
): boolean {
  return (
    keyPoses.length > 0 && keyPoses.every((pose) => pose.keypoints !== null)
  );
}

/**
 * Checks whether the Admin can enter `targetStep` given the current local video
 * and curated Key Poses state.
 */
export function canEnterStudioStep({
  targetStep,
  hasVideo,
  keyPoses,
}: StudioStepPrerequisiteInput & { targetStep: StudioCreateStep }): boolean {
  if (targetStep === "upload") return true;
  if (!hasVideo) return false;
  if (targetStep === "editor") return true;
  return hasAllKeyPosesDetected(keyPoses);
}

/**
 * Resolves the active authoring step, falling back to the nearest satisfied
 * prerequisite step if the local video or detected Key Poses were cleared.
 */
export function resolveActiveStudioStep({
  requestedStep,
  hasVideo,
  keyPoses,
}: StudioStepPrerequisiteInput & {
  requestedStep: StudioCreateStep;
}): StudioCreateStep {
  if (canEnterStudioStep({ targetStep: requestedStep, hasVideo, keyPoses })) {
    return requestedStep;
  }
  return hasVideo ? "editor" : "upload";
}
