import assert from "node:assert/strict";
import test from "node:test";
import {
  getCameraReadinessLabel,
  getCameraStatusLabel,
  getMoveNetReadinessLabel,
  getStageSetupRetryLabel,
  INITIAL_PLAY_STAGE_SESSION,
  isCameraMonitorVisible,
  isCueLaneVisible,
  musicVolumeToGain,
  type PlayStageSession,
  resolveCameraReadiness,
  resolveMoveNetReadiness,
  resolveMoveNetVariant,
  resolvePlayStageCameraMode,
  resolveStageAtmosphereMode,
  resolveStageLoadingMessage,
  resolveStageSetupRetryAction,
  resolveVolumeChange,
  transitionPlayStageSession,
} from "./play-stage-session";

test("Play Stage session starts in pre-play, runs countdown on play/resume, and cancels cleanly", () => {
  let session: PlayStageSession = INITIAL_PLAY_STAGE_SESSION;
  assert.equal(session.status, "pre-play");

  // Pausing while still in pre-play is a no-op so the Pause dialog does not open on load
  session = transitionPlayStageSession(session, "PAUSE_REQUEST");
  assert.equal(session.status, "pre-play");
  assert.equal(session.isSettingsOpen, false);

  // Opening Settings Modal in pre-play keeps status in pre-play without starting/pausing
  session = transitionPlayStageSession(session, "SETTINGS_OPEN");
  assert.deepEqual(session, {
    status: "pre-play",
    countdownReturnTo: "pre-play",
    isSettingsOpen: true,
    resumeOnSettingsClose: false,
  });

  // Closing Settings Modal in pre-play keeps status in pre-play
  session = transitionPlayStageSession(session, "SETTINGS_CLOSE");
  assert.deepEqual(session, {
    status: "pre-play",
    countdownReturnTo: "pre-play",
    isSettingsOpen: false,
    resumeOnSettingsClose: false,
  });

  // Starting playback enters countdown with return target pre-play
  session = transitionPlayStageSession(session, "PLAY_REQUEST");
  assert.deepEqual(session, {
    status: "countdown",
    countdownReturnTo: "pre-play",
    isSettingsOpen: false,
    resumeOnSettingsClose: false,
  });

  // Canceling countdown returns to pre-play
  session = transitionPlayStageSession(session, "COUNTDOWN_CANCEL");
  assert.equal(session.status, "pre-play");

  // Completing countdown enters playing state
  session = transitionPlayStageSession(session, "PLAY_REQUEST");
  session = transitionPlayStageSession(session, "COUNTDOWN_COMPLETE");
  assert.equal(session.status, "playing");

  // Opening Settings Modal while playing pauses playback and marks settings to resume on close
  session = transitionPlayStageSession(session, "SETTINGS_OPEN");
  assert.deepEqual(session, {
    status: "paused",
    countdownReturnTo: "pre-play",
    isSettingsOpen: true,
    resumeOnSettingsClose: true,
  });

  // Closing Settings Modal after opening from playing resumes via countdown
  session = transitionPlayStageSession(session, "SETTINGS_CLOSE");
  assert.deepEqual(session, {
    status: "countdown",
    countdownReturnTo: "paused",
    isSettingsOpen: false,
    resumeOnSettingsClose: false,
  });

  // Canceling the post-settings resume countdown returns to paused
  session = transitionPlayStageSession(session, "COUNTDOWN_CANCEL");
  assert.equal(session.status, "paused");

  // Opening and closing Settings Modal from paused keeps status paused without auto-resuming
  session = transitionPlayStageSession(session, "SETTINGS_OPEN");
  assert.deepEqual(session, {
    status: "paused",
    countdownReturnTo: "pre-play",
    isSettingsOpen: true,
    resumeOnSettingsClose: false,
  });
  session = transitionPlayStageSession(session, "SETTINGS_CLOSE");
  assert.deepEqual(session, {
    status: "paused",
    countdownReturnTo: "pre-play",
    isSettingsOpen: false,
    resumeOnSettingsClose: false,
  });

  // Resuming from paused enters countdown with return target paused
  session = transitionPlayStageSession(session, "RESUME_REQUEST");
  assert.deepEqual(session, {
    status: "countdown",
    countdownReturnTo: "paused",
    isSettingsOpen: false,
    resumeOnSettingsClose: false,
  });

  // Canceling a resume countdown returns to paused
  session = transitionPlayStageSession(session, "COUNTDOWN_CANCEL");
  assert.equal(session.status, "paused");

  // Completing resume countdown returns to playing
  session = transitionPlayStageSession(session, "RESUME_REQUEST");
  session = transitionPlayStageSession(session, "COUNTDOWN_COMPLETE");
  assert.equal(session.status, "playing");
});

test("Play Stage session handles restart, replay, scrubbing, completion, and reset", () => {
  // Scrubbing in pre-play keeps pre-play active
  assert.equal(
    transitionPlayStageSession(INITIAL_PLAY_STAGE_SESSION, "SCRUB").status,
    "pre-play",
  );

  // Scrubbing during playback keeps playing active
  assert.equal(
    transitionPlayStageSession(
      {
        status: "playing",
        countdownReturnTo: "pre-play",
        isSettingsOpen: false,
        resumeOnSettingsClose: false,
      },
      "SCRUB",
    ).status,
    "playing",
  );

  // Reaching Track Duration enters complete exclusively; pausing while complete is a no-op
  let session = transitionPlayStageSession(
    {
      status: "playing",
      countdownReturnTo: "pre-play",
      isSettingsOpen: false,
      resumeOnSettingsClose: false,
    },
    "TRACK_COMPLETE",
  );
  assert.equal(session.status, "complete");
  assert.equal(
    transitionPlayStageSession(session, "PAUSE_REQUEST").status,
    "complete",
  );

  // Scrubbing from complete returns to pre-play so the Player can start from the scrubbed point
  assert.equal(transitionPlayStageSession(session, "SCRUB").status, "pre-play");

  // Restarting from paused returns directly to pre-play so the Player clicks Play again
  const pausedRestart = transitionPlayStageSession(
    {
      status: "paused",
      countdownReturnTo: "pre-play",
      isSettingsOpen: false,
      resumeOnSettingsClose: false,
    },
    "RESTART_REQUEST",
  );
  assert.deepEqual(pausedRestart, {
    status: "pre-play",
    countdownReturnTo: "pre-play",
    isSettingsOpen: false,
    resumeOnSettingsClose: false,
  });

  // Replaying from complete returns directly to pre-play so the Player can click Play again
  const completeReplay = transitionPlayStageSession(
    {
      status: "complete",
      countdownReturnTo: "pre-play",
      isSettingsOpen: false,
      resumeOnSettingsClose: false,
    },
    "REPLAY_REQUEST",
  );
  assert.deepEqual(completeReplay, {
    status: "pre-play",
    countdownReturnTo: "pre-play",
    isSettingsOpen: false,
    resumeOnSettingsClose: false,
  });
  assert.equal(
    transitionPlayStageSession(
      {
        status: "paused",
        countdownReturnTo: "pre-play",
        isSettingsOpen: false,
        resumeOnSettingsClose: false,
      },
      "REPLAY_REQUEST",
    ).status,
    "paused",
  );

  // Restarting from complete returns directly to pre-play so the Player clicks Play again
  const completeRestart = transitionPlayStageSession(
    {
      status: "complete",
      countdownReturnTo: "pre-play",
      isSettingsOpen: false,
      resumeOnSettingsClose: false,
    },
    "RESTART_REQUEST",
  );
  assert.deepEqual(completeRestart, {
    status: "pre-play",
    countdownReturnTo: "pre-play",
    isSettingsOpen: false,
    resumeOnSettingsClose: false,
  });

  // Resetting returns to initial pre-play from any state
  session = transitionPlayStageSession(
    {
      status: "paused",
      countdownReturnTo: "pre-play",
      isSettingsOpen: true,
      resumeOnSettingsClose: false,
    },
    "RESET",
  );
  assert.deepEqual(session, INITIAL_PLAY_STAGE_SESSION);
});

test("musicVolumeToGain and resolveVolumeChange clamp bounds and auto-unmute above zero", () => {
  assert.equal(musicVolumeToGain(0, false), 0);
  assert.equal(musicVolumeToGain(80, false), 0.8);
  assert.equal(musicVolumeToGain(80, true), 0);
  assert.equal(musicVolumeToGain(150, false), 1);
  assert.equal(musicVolumeToGain(-20, false), 0);
  assert.equal(musicVolumeToGain(Number.NaN, false), 0);

  // Raising slider above 0 while muted clears muted
  assert.deepEqual(resolveVolumeChange(45, true), {
    musicVolume: 45,
    muted: false,
  });

  // Setting slider to 0 keeps muted state unchanged
  assert.deepEqual(resolveVolumeChange(0, true), {
    musicVolume: 0,
    muted: true,
  });

  // Out-of-range inputs are clamped to 0..100
  assert.deepEqual(resolveVolumeChange(120, false), {
    musicVolume: 100,
    muted: false,
  });
  assert.deepEqual(resolveVolumeChange(-5, false), {
    musicVolume: 0,
    muted: false,
  });
});

test("resolveMoveNetVariant defaults unset model preference to lightning", () => {
  assert.equal(resolveMoveNetVariant(null), "lightning");
  assert.equal(resolveMoveNetVariant(undefined), "lightning");
  assert.equal(resolveMoveNetVariant("lightning"), "lightning");
  assert.equal(resolveMoveNetVariant("thunder"), "thunder");
});

test("resolvePlayStageCameraMode resolves preparing, Camera Ready, and Practice Mode fallback", () => {
  assert.equal(
    resolvePlayStageCameraMode({
      setupSettled: false,
      hasStream: false,
      isWebcamEnabled: false,
      isModelReady: false,
    }),
    "preparing",
  );

  // Ready only when setup settled and both webcam stream and MoveNet model are ready
  assert.equal(
    resolvePlayStageCameraMode({
      setupSettled: true,
      hasStream: true,
      isWebcamEnabled: true,
      isModelReady: true,
    }),
    "ready",
  );

  // Missing stream, disabled webcam, or failed MoveNet falls back to practice mode
  assert.equal(
    resolvePlayStageCameraMode({
      setupSettled: true,
      hasStream: false,
      isWebcamEnabled: false,
      isModelReady: true,
    }),
    "practice",
  );
  assert.equal(
    resolvePlayStageCameraMode({
      setupSettled: true,
      hasStream: true,
      isWebcamEnabled: true,
      isModelReady: false,
    }),
    "practice",
  );
  assert.equal(
    resolvePlayStageCameraMode({
      setupSettled: true,
      hasStream: true,
      isWebcamEnabled: false,
      isModelReady: true,
    }),
    "practice",
  );

  assert.equal(getCameraStatusLabel("ready"), "Camera Ready");
  assert.equal(getCameraStatusLabel("practice"), "Practice Mode — No Score");
});

test("resolveStageLoadingMessage prioritizes assets, then model, then camera permission", () => {
  assert.equal(
    resolveStageLoadingMessage({
      choreographyLoading: true,
      audioReady: false,
      modelSetupSettled: false,
      cameraSetupSettled: false,
    }),
    "Loading Track Assets...",
  );

  assert.equal(
    resolveStageLoadingMessage({
      choreographyLoading: false,
      audioReady: false,
      modelSetupSettled: false,
      cameraSetupSettled: false,
    }),
    "Loading Track Assets...",
  );

  assert.equal(
    resolveStageLoadingMessage({
      choreographyLoading: false,
      audioReady: true,
      modelSetupSettled: false,
      cameraSetupSettled: false,
    }),
    "Loading Pose Model...",
  );

  assert.equal(
    resolveStageLoadingMessage({
      choreographyLoading: false,
      audioReady: true,
      modelSetupSettled: true,
      cameraSetupSettled: false,
    }),
    "Requesting Camera Permission...",
  );

  assert.equal(
    resolveStageLoadingMessage({
      choreographyLoading: false,
      audioReady: true,
      modelSetupSettled: true,
      cameraSetupSettled: true,
    }),
    "Preparing Play Stage...",
  );
});

test("resolveStageAtmosphereMode maps all PlayStageStatus values to idle, playing, or paused", () => {
  assert.equal(resolveStageAtmosphereMode("pre-play"), "idle");
  assert.equal(resolveStageAtmosphereMode("countdown"), "idle");
  assert.equal(resolveStageAtmosphereMode("complete"), "idle");
  assert.equal(resolveStageAtmosphereMode("playing"), "playing");
  assert.equal(resolveStageAtmosphereMode("paused"), "paused");
});

test("isCameraMonitorVisible shows Camera Monitor only when an active webcam stream is enabled", () => {
  assert.equal(
    isCameraMonitorVisible({ hasStream: true, isWebcamEnabled: true }),
    true,
  );

  // Practice Mode or disabled webcam hides the Camera Monitor container
  assert.equal(
    isCameraMonitorVisible({ hasStream: false, isWebcamEnabled: false }),
    false,
  );
  assert.equal(
    isCameraMonitorVisible({ hasStream: true, isWebcamEnabled: false }),
    false,
  );
  assert.equal(
    isCameraMonitorVisible({ hasStream: false, isWebcamEnabled: true }),
    false,
  );

  // Active webcam stays visible even when MoveNet fails and cameraMode falls back to practice
  assert.equal(
    resolvePlayStageCameraMode({
      setupSettled: true,
      hasStream: true,
      isWebcamEnabled: true,
      isModelReady: false,
    }),
    "practice",
  );
  assert.equal(
    isCameraMonitorVisible({ hasStream: true, isWebcamEnabled: true }),
    true,
  );
});

test("Camera and MoveNet readiness helpers derive statuses and targeted retry actions", () => {
  assert.equal(
    resolveCameraReadiness({ hasStream: true, isWebcamEnabled: true }),
    "ready",
  );
  assert.equal(
    resolveCameraReadiness({ hasStream: false, isWebcamEnabled: false }),
    "unavailable",
  );
  assert.equal(
    resolveCameraReadiness({ hasStream: true, isWebcamEnabled: false }),
    "unavailable",
  );
  assert.equal(getCameraReadinessLabel("ready"), "Camera Ready");
  assert.equal(getCameraReadinessLabel("unavailable"), "Camera Unavailable");

  assert.equal(
    resolveMoveNetReadiness({ isModelLoading: true, isModelReady: false }),
    "loading",
  );
  assert.equal(
    resolveMoveNetReadiness({ isModelLoading: true, isModelReady: true }),
    "loading",
  );
  assert.equal(
    resolveMoveNetReadiness({ isModelLoading: false, isModelReady: true }),
    "ready",
  );
  assert.equal(
    resolveMoveNetReadiness({ isModelLoading: false, isModelReady: false }),
    "unavailable",
  );
  assert.equal(getMoveNetReadinessLabel("loading"), "Loading Model...");
  assert.equal(getMoveNetReadinessLabel("ready"), "MoveNet Ready");
  assert.equal(getMoveNetReadinessLabel("unavailable"), "MoveNet Unavailable");

  assert.equal(resolveStageSetupRetryAction("ready", "ready"), null);
  assert.equal(resolveStageSetupRetryAction("ready", "loading"), null);
  assert.equal(
    resolveStageSetupRetryAction("unavailable", "ready"),
    "enable-camera",
  );
  assert.equal(
    resolveStageSetupRetryAction("unavailable", "loading"),
    "enable-camera",
  );
  assert.equal(
    resolveStageSetupRetryAction("ready", "unavailable"),
    "retry-model",
  );
  assert.equal(
    resolveStageSetupRetryAction("unavailable", "unavailable"),
    "retry-setup",
  );

  assert.equal(getStageSetupRetryLabel("enable-camera"), "Enable Camera");
  assert.equal(getStageSetupRetryLabel("retry-model"), "Retry Model");
  assert.equal(getStageSetupRetryLabel("retry-setup"), "Retry Setup");
});

test("isCueLaneVisible shows Cue Lane during countdown, playing, and paused (including Practice Mode) and hides it otherwise", () => {
  assert.equal(isCueLaneVisible("countdown"), true);
  assert.equal(isCueLaneVisible("playing"), true);
  assert.equal(isCueLaneVisible("paused"), true);

  assert.equal(isCueLaneVisible("pre-play"), false);
  assert.equal(isCueLaneVisible("complete"), false);

  // Practice Mode fallback keeps Cue Lane visible while Camera Monitor stays hidden
  const practiceMode = resolvePlayStageCameraMode({
    setupSettled: true,
    hasStream: false,
    isWebcamEnabled: false,
    isModelReady: false,
  });
  assert.equal(practiceMode, "practice");
  assert.equal(isCueLaneVisible("playing"), true);
});
