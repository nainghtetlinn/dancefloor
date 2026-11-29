import { drawPose } from "@/hooks/use-draw";
import {
  type ChoreographyExport,
  computeKeyPoseCueTransform,
  getActiveKeyPoseCues,
  interpolateFrameAtTime,
  KEY_POSE_EXIT_SEC,
  KEY_POSE_LEAD_IN_SEC,
  type PlayStageLayout,
} from "@/lib/choreography";
import {
  POSE_JUDGMENT_POPUP_DURATION_SEC,
  type PoseJudgmentPopup,
} from "./play-stage-scoring";
import type { PoseJudgment } from "./pose-comparison";

export interface PoseJudgmentPopupTransform {
  centerX: number;
  centerY: number;
  scale: number;
  alpha: number;
  label: string;
  judgment: PoseJudgment;
}

/**
 * Computes the centered rising scale-and-fade transform for a Pose Judgment pop-up
 * near the Cue Lane hit-zone, or returns `null` if the pop-up is outside its active duration.
 */
export function computePoseJudgmentPopupTransform(
  popup: PoseJudgmentPopup,
  currentTime: number,
  layout: PlayStageLayout,
  stackIndex = 0,
): PoseJudgmentPopupTransform | null {
  const elapsed = currentTime - popup.emittedAtTime;
  if (elapsed < 0 || elapsed >= POSE_JUDGMENT_POPUP_DURATION_SEC) {
    return null;
  }

  const progress = elapsed / POSE_JUDGMENT_POPUP_DURATION_SEC;

  // Pop-in scale (0..0.18), then gentle expansion on exit
  const enterT = Math.min(1, progress / 0.18);
  const easeEnter = 1 - (1 - enterT) ** 3;
  const exitT = Math.max(0, (progress - 0.45) / 0.55);
  const easeExit = 1 - (1 - exitT) ** 2;

  const scale =
    progress < 0.18 ? 0.82 + 0.24 * easeEnter : 1.06 + 0.12 * easeExit;
  const alpha = progress < 0.45 ? easeEnter : Math.max(0, 1 - exitT ** 1.4);

  const risePx = 28 * (1 - (1 - progress) ** 2);
  const stackOffsetPx = stackIndex * 26;
  const baseY = Math.max(28, layout.hitZoneCenterY - layout.hitZoneRadius - 10);

  return {
    centerX: layout.hitZoneCenterX,
    centerY: baseY - risePx - stackOffsetPx,
    scale,
    alpha,
    label: `${popup.judgment} · ${popup.score}`,
    judgment: popup.judgment,
  };
}

const POSE_THRESHOLD = 0.5;

const JUDGMENT_COLORS: Record<
  PoseJudgment,
  { border: string; text: string; glow: string }
> = {
  "Perfect!": {
    border: "rgba(34, 211, 238, 0.85)",
    text: "#67e8f9",
    glow: "rgba(34, 211, 238, 0.55)",
  },
  "Nice!": {
    border: "rgba(240, 171, 252, 0.85)",
    text: "#f5d0fe",
    glow: "rgba(217, 70, 239, 0.5)",
  },
  "Good!": {
    border: "rgba(74, 222, 128, 0.85)",
    text: "#86efac",
    glow: "rgba(74, 222, 128, 0.45)",
  },
  "Okay!": {
    border: "rgba(251, 191, 36, 0.85)",
    text: "#fde68a",
    glow: "rgba(251, 191, 36, 0.4)",
  },
  "Miss!": {
    border: "rgba(251, 113, 133, 0.85)",
    text: "#fda4af",
    glow: "rgba(251, 113, 133, 0.4)",
  },
};

/**
 * Renders a transparent Play Stage frame with stage lighting, interpolated choreography,
 * active Key Pose Cues, and centered Pose Judgment pop-ups at `time`.
 */
export function renderPlayStageFrame(
  ctx: CanvasRenderingContext2D,
  layout: PlayStageLayout,
  choreography: ChoreographyExport | null,
  time: number,
  mirror: boolean,
  popups: readonly PoseJudgmentPopup[] = [],
): void {
  if (layout.width <= 0 || layout.height <= 0) return;

  const { mainStage, poseBox } = layout;

  // 1. Transparent canvas clear + translucent arcade spotlight/floor lighting
  ctx.clearRect(0, 0, layout.width, layout.height);

  drawMainStageLighting(ctx, layout);

  // 2. Interpolated choreography centered inside Main Stage (strictly clipped)
  if (choreography && choreography.frames.length > 0) {
    const virtualKeypoints = interpolateFrameAtTime(
      choreography.frames,
      time,
      POSE_THRESHOLD,
    );
    if (virtualKeypoints) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(
        mainStage.left,
        mainStage.top,
        mainStage.width,
        mainStage.height,
      );
      ctx.clip();
      ctx.translate(poseBox.left, poseBox.top);

      drawPose(ctx, virtualKeypoints, poseBox.width, poseBox.height, {
        threshold: POSE_THRESHOLD,
        mirror,
        point: { size: 10, color: "#ffffff", fillColor: "#d946ef" },
        segment: { width: 3.5, color: "#f8fafc" },
      });

      ctx.restore();
    }
  }

  // 3. Dedicated bottom-right Cue Lane & Hit-Zone target
  drawCueLane(ctx, layout, choreography?.keyPoses ?? [], time, mirror);

  // 4. Centered Pose Judgment fade pop-ups above the Cue Lane hit-zone
  if (popups.length > 0) {
    drawPoseJudgmentPopups(ctx, layout, popups, time);
  }
}

function drawMainStageLighting(
  ctx: CanvasRenderingContext2D,
  layout: PlayStageLayout,
): void {
  const { mainStage, poseBox } = layout;
  const centerX = layout.width * 0.5;
  const padDepth = Math.min(
    36,
    Math.max(14, Math.round(mainStage.height * 0.09)),
  );
  const frontY = mainStage.bottom - 6;
  const backY = Math.max(mainStage.top + 8, frontY - padDepth);
  const frontHalfW = Math.min(
    mainStage.width * 0.44,
    Math.max(poseBox.width * 0.48, layout.width * 0.2),
  );
  const backHalfW = frontHalfW * 0.66;

  ctx.save();
  ctx.beginPath();
  ctx.rect(mainStage.left, mainStage.top, mainStage.width, mainStage.height);
  ctx.clip();

  // Two angled side spotlight beams converging toward the squared stage floor
  const beamSrcTopY = mainStage.top + mainStage.height * 0.04;
  const beamSrcBottomY = mainStage.top + mainStage.height * 0.24;
  const beamSrcMidY = (beamSrcTopY + beamSrcBottomY) * 0.5;
  const sideBeams = [
    { edgeX: mainStage.left, dir: 1, rgb: "34, 211, 238" },
    { edgeX: mainStage.right, dir: -1, rgb: "217, 70, 239" },
  ] as const;

  for (const beam of sideBeams) {
    const beamGrad = ctx.createLinearGradient(
      beam.edgeX,
      beamSrcMidY,
      centerX + beam.dir * frontHalfW * 0.35,
      frontY,
    );
    beamGrad.addColorStop(0, `rgba(${beam.rgb}, 0.16)`);
    beamGrad.addColorStop(0.55, `rgba(${beam.rgb}, 0.06)`);
    beamGrad.addColorStop(1, `rgba(${beam.rgb}, 0)`);

    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(beam.edgeX, beamSrcTopY);
    ctx.lineTo(centerX + beam.dir * frontHalfW * 0.55, frontY);
    ctx.lineTo(centerX - beam.dir * frontHalfW * 0.95, frontY);
    ctx.lineTo(beam.edgeX, beamSrcBottomY);
    ctx.closePath();
    ctx.fill();
  }

  // Perspective squared floor pad glow under the choreography
  const padGrad = ctx.createLinearGradient(
    centerX - frontHalfW,
    backY,
    centerX + frontHalfW,
    frontY,
  );
  padGrad.addColorStop(0, "rgba(34, 211, 238, 0.16)");
  padGrad.addColorStop(0.5, "rgba(217, 70, 239, 0.18)");
  padGrad.addColorStop(1, "rgba(34, 211, 238, 0.14)");

  ctx.save();
  ctx.shadowColor = "rgba(217, 70, 239, 0.45)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = padGrad;
  tracePerspectiveSquare(ctx, centerX, backY, frontY, backHalfW, frontHalfW);
  ctx.fill();
  ctx.restore();

  // Crisp neon border around the squared floor pad
  const borderGrad = ctx.createLinearGradient(
    centerX - frontHalfW,
    frontY,
    centerX + frontHalfW,
    backY,
  );
  borderGrad.addColorStop(0, "rgba(34, 211, 238, 0.42)");
  borderGrad.addColorStop(0.5, "rgba(240, 171, 252, 0.36)");
  borderGrad.addColorStop(1, "rgba(34, 211, 238, 0.42)");

  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 1.5;
  tracePerspectiveSquare(ctx, centerX, backY, frontY, backHalfW, frontHalfW);
  ctx.stroke();

  // Subtle inner squared tile trim
  const innerPadY = (frontY - backY) * 0.16;
  ctx.strokeStyle = "rgba(34, 211, 238, 0.18)";
  ctx.lineWidth = 1;
  tracePerspectiveSquare(
    ctx,
    centerX,
    backY + innerPadY,
    frontY - innerPadY,
    backHalfW * 0.72,
    frontHalfW * 0.72,
  );
  ctx.stroke();

  ctx.restore();
}

function tracePerspectiveSquare(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  backY: number,
  frontY: number,
  backHalfW: number,
  frontHalfW: number,
): void {
  ctx.beginPath();
  ctx.moveTo(centerX - backHalfW, backY);
  ctx.lineTo(centerX + backHalfW, backY);
  ctx.lineTo(centerX + frontHalfW, frontY);
  ctx.lineTo(centerX - frontHalfW, frontY);
  ctx.closePath();
}

function drawCueLane(
  ctx: CanvasRenderingContext2D,
  layout: PlayStageLayout,
  keyPoses: ChoreographyExport["keyPoses"],
  currentTime: number,
  mirror: boolean,
): void {
  const { cueLane, mainStage } = layout;

  // Clean visual separation between Main Stage and Cue Lane
  ctx.save();
  const dividerGrad = ctx.createLinearGradient(0, 0, layout.width, 0);
  dividerGrad.addColorStop(0, "rgba(34, 211, 238, 0.04)");
  dividerGrad.addColorStop(0.5, "rgba(34, 211, 238, 0.35)");
  dividerGrad.addColorStop(1, "rgba(217, 70, 239, 0.08)");
  ctx.strokeStyle = dividerGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, mainStage.bottom + 0.5);
  ctx.lineTo(layout.width, mainStage.bottom + 0.5);
  ctx.stroke();
  ctx.restore();

  const cues = getActiveKeyPoseCues(
    keyPoses,
    currentTime,
    KEY_POSE_LEAD_IN_SEC,
    KEY_POSE_EXIT_SEC,
  );
  const transforms = cues.map((cue) => computeKeyPoseCueTransform(cue, layout));
  let maxHitPulse = 0;
  for (let i = 0; i < transforms.length; i++) {
    if (transforms[i].hitPulse > maxHitPulse) {
      maxHitPulse = transforms[i].hitPulse;
    }
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(cueLane.left, cueLane.top, cueLane.width, cueLane.height);
  ctx.clip();

  // Whisper-soft travel guide from right edge of hit-zone toward spawn edge
  const railStartX = layout.hitZoneCenterX + layout.hitZoneRadius + 8;
  const railEndX = cueLane.right - 16;
  if (railEndX > railStartX) {
    const railGrad = ctx.createLinearGradient(
      railStartX,
      layout.hitZoneCenterY,
      railEndX,
      layout.hitZoneCenterY,
    );
    railGrad.addColorStop(0, "rgba(34, 211, 238, 0.12)");
    railGrad.addColorStop(1, "rgba(34, 211, 238, 0)");
    ctx.strokeStyle = railGrad;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(railStartX, layout.hitZoneCenterY);
    ctx.lineTo(railEndX, layout.hitZoneCenterY);
    ctx.stroke();
  }

  // Subtle glowing hit-zone target ring (pulses when a Key Pose Cue hits its timestamp)
  const targetRadius = layout.hitZoneRadius * (1 + 0.1 * maxHitPulse);
  ctx.save();
  ctx.shadowColor = "#22d3ee";
  ctx.shadowBlur = 6 + 12 * maxHitPulse;
  ctx.strokeStyle =
    maxHitPulse > 0
      ? `rgba(34, 211, 238, ${0.28 + 0.32 * maxHitPulse})`
      : "rgba(34, 211, 238, 0.2)";
  ctx.lineWidth = 1.5 + maxHitPulse;
  ctx.beginPath();
  ctx.arc(
    layout.hitZoneCenterX,
    layout.hitZoneCenterY,
    targetRadius,
    0,
    Math.PI * 2,
  );
  ctx.stroke();

  if (maxHitPulse > 0) {
    ctx.strokeStyle = `rgba(240, 171, 252, ${0.32 * maxHitPulse})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(
      layout.hitZoneCenterX,
      layout.hitZoneCenterY,
      layout.hitZoneRadius * (1 + 0.28 * (1 - maxHitPulse)),
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  ctx.restore();

  // Active Key Pose Cues (farthest-first so the closest/exiting cue sits on top)
  for (let i = cues.length - 1; i >= 0; i--) {
    const cue = cues[i];
    const transform = transforms[i];

    ctx.save();
    ctx.globalAlpha = transform.alpha * 0.85;
    ctx.translate(transform.centerX, transform.centerY);
    ctx.scale(transform.scale, transform.scale);
    ctx.translate(-layout.cuePoseWidth * 0.5, -layout.cuePoseHeight * 0.5);

    drawPose(
      ctx,
      cue.pose.keypoints,
      layout.cuePoseWidth,
      layout.cuePoseHeight,
      {
        threshold: POSE_THRESHOLD,
        mirror,
        point: { size: 5, color: "#22d3ee", fillColor: "#ffffff" },
        segment: { width: 2.5, color: "#f0abfc" },
      },
    );

    ctx.restore();
  }

  ctx.restore();
}

function drawPoseJudgmentPopups(
  ctx: CanvasRenderingContext2D,
  layout: PlayStageLayout,
  popups: readonly PoseJudgmentPopup[],
  currentTime: number,
): void {
  // Draw oldest first so the newest pop-up sits at the lowest slot cleanly on top
  for (let i = 0; i < popups.length; i++) {
    const stackIndex = popups.length - 1 - i;
    const transform = computePoseJudgmentPopupTransform(
      popups[i],
      currentTime,
      layout,
      stackIndex,
    );
    if (!transform || transform.alpha <= 0.01) continue;

    const palette = JUDGMENT_COLORS[transform.judgment];

    ctx.save();
    ctx.globalAlpha = transform.alpha;
    ctx.translate(transform.centerX, transform.centerY);
    ctx.scale(transform.scale, transform.scale);

    ctx.font =
      '700 13px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const textWidth = ctx.measureText(transform.label).width;
    const pillWidth = Math.ceil(textWidth + 22);
    const pillHeight = 26;

    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 14;
    ctx.fillStyle = "rgba(17, 19, 41, 0.88)";
    ctx.fillRect(-pillWidth * 0.5, -pillHeight * 0.5, pillWidth, pillHeight);

    ctx.shadowBlur = 0;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(-pillWidth * 0.5, -pillHeight * 0.5, pillWidth, pillHeight);

    ctx.fillStyle = palette.text;
    ctx.fillText(transform.label, 0, 0.5);

    ctx.restore();
  }
}
