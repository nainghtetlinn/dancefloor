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

const POSE_THRESHOLD = 0.5;

/**
 * Renders a transparent Play Stage frame with stage lighting, interpolated choreography,
 * and active Key Pose Cues at `time`.
 */
export function renderPlayStageFrame(
  ctx: CanvasRenderingContext2D,
  layout: PlayStageLayout,
  choreography: ChoreographyExport | null,
  time: number,
  mirror: boolean,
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
}

function drawMainStageLighting(
  ctx: CanvasRenderingContext2D,
  layout: PlayStageLayout,
): void {
  const { mainStage, poseBox } = layout;
  const centerX = layout.width * 0.5;
  const floorY = mainStage.bottom - 14;
  const floorRadiusX = Math.max(poseBox.width * 0.56, layout.width * 0.28);
  const floorRadiusY = 26;

  ctx.save();
  ctx.beginPath();
  ctx.rect(mainStage.left, mainStage.top, mainStage.width, mainStage.height);
  ctx.clip();

  // Overhead arcade spotlight cone
  const spotGrad = ctx.createLinearGradient(
    centerX,
    mainStage.top,
    centerX,
    mainStage.bottom,
  );
  spotGrad.addColorStop(0, "rgba(34, 211, 238, 0.14)");
  spotGrad.addColorStop(0.55, "rgba(217, 70, 239, 0.06)");
  spotGrad.addColorStop(1, "rgba(9, 9, 13, 0)");
  ctx.fillStyle = spotGrad;
  ctx.beginPath();
  ctx.moveTo(centerX - poseBox.width * 0.24, mainStage.top);
  ctx.lineTo(centerX + poseBox.width * 0.24, mainStage.top);
  ctx.lineTo(centerX + floorRadiusX * 0.95, mainStage.bottom);
  ctx.lineTo(centerX - floorRadiusX * 0.95, mainStage.bottom);
  ctx.closePath();
  ctx.fill();

  // Neon stage floor glow under the choreography
  ctx.save();
  ctx.translate(centerX, floorY);
  ctx.scale(1, floorRadiusY / floorRadiusX);
  const floorGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, floorRadiusX);
  floorGrad.addColorStop(0, "rgba(217, 70, 239, 0.26)");
  floorGrad.addColorStop(0.55, "rgba(34, 211, 238, 0.14)");
  floorGrad.addColorStop(1, "rgba(9, 9, 13, 0)");
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.arc(0, 0, floorRadiusX, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle neon stage floor ring
  ctx.strokeStyle = "rgba(34, 211, 238, 0.22)";
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    floorY,
    floorRadiusX * 0.72,
    floorRadiusY * 0.56,
    0,
    0,
    Math.PI * 2,
  );
  ctx.stroke();

  ctx.restore();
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
