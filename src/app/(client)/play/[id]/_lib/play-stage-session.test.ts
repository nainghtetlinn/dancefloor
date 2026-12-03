import assert from "node:assert/strict";
import test from "node:test";
import {
  getCameraStatusLabel,
  INITIAL_PLAY_STAGE_SESSION,
  isCameraMonitorVisible,
  isCueLaneVisible,
  musicVolumeToGain,
  type PlayStageSession,
  resolveMoveNetVariant,
  resolvePlayStageCameraMode,
  resolveStageAtmosphereMode,
  resolveStageLoadingMessage,
  resolveVolumeChange,
  transitionPlayStageSession,
} from "./play-stage-session";

test("Play Stage session starts in pre-play, runs countdown on play/resume, and cancels cleanly", () => {
  let session: PlayStageSession = INITIAL_PLAY_STAGE_SESSION;
  assert.equal(session.status, "pre-play");

  // Pausing while still in pre-play is a no-op so the Pause dialog does not open on load
  session = transitionPlayStageSession(session, "PAUSE_REQUEST");
  assert.equal(session.status, "pre-play");

  // Explicitly opening the menu in pre-play enters pre-play-menu without starting/pausing
  session = transitionPlayStageSession(session, "MENU_OPEN");
  assert.equal(session.status, "pre-play-menu");

  // Resume, restart, pause, and play requests do not start playback while pre-play menu is open
  assert.equal(
    transitionPlayStageSession(session, "RESUME_REQUEST").status,
    "pre-play-menu",
  );
  assert.equal(
    transitionPlayStageSession(session, "RESTART_REQUEST").status,
    "pre-play-menu",
  );
  assert.equal(
    transitionPlayStageSession(session, "PLAY_REQUEST").status,
    "pre-play-menu",
  );

  // Closing the pre-play menu returns to pre-play
  session = transitionPlayStageSession(session, "MENU_CLOSE");
  assert.equal(session.status, "pre-play");

  // Starting playback enters countdown with return target pre-play
  session = transitionPlayStageSession(session, "PLAY_REQUEST");
  assert.deepEqual(session, {
    status: "countdown",
    countdownReturnTo: "pre-play",
  });

  // Canceling countdown returns to pre-play
  session = transitionPlayStageSession(session, "COUNTDOWN_CANCEL");
  assert.equal(session.status, "pre-play");

  // Completing countdown enters playing state
  session = transitionPlayStageSession(session, "PLAY_REQUEST");
  session = transitionPlayStageSession(session, "COUNTDOWN_COMPLETE");
  assert.equal(session.status, "playing");

  // Opening the menu while playing pauses the game
  session = transitionPlayStageSession(session, "MENU_OPEN");
  assert.equal(session.status, "paused");

  // MENU_CLOSE is a no-op when paused (resuming requires RESUME_REQUEST)
  assert.equal(
    transitionPlayStageSession(session, "MENU_CLOSE").status,
    "paused",
  );

  // Resuming from paused enters countdown with return target paused
  session = transitionPlayStageSession(session, "RESUME_REQUEST");
  assert.deepEqual(session, {
    status: "countdown",
    countdownReturnTo: "paused",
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
      { status: "playing", countdownReturnTo: "pre-play" },
      "SCRUB",
    ).status,
    "playing",
  );

  // Reaching Track Duration enters complete exclusively; pausing while complete is a no-op
  let session = transitionPlayStageSession(
    { status: "playing", countdownReturnTo: "pre-play" },
    "TRACK_COMPLETE",
  );
  assert.equal(session.status, "complete");
  assert.equal(
    transitionPlayStageSession(session, "PAUSE_REQUEST").status,
    "complete",
  );

  // Scrubbing from complete returns to pre-play so the Player can start from the scrubbed point
  assert.equal(transitionPlayStageSession(session, "SCRUB").status, "pre-play");

  // Restarting from paused enters countdown and cancels back to pre-play (Play button)
  const pausedRestart = transitionPlayStageSession(
    { status: "paused", countdownReturnTo: "pre-play" },
    "RESTART_REQUEST",
  );
  assert.deepEqual(pausedRestart, {
    status: "countdown",
    countdownReturnTo: "pre-play",
  });
  assert.equal(
    transitionPlayStageSession(pausedRestart, "COUNTDOWN_CANCEL").status,
    "pre-play",
  );

  // Replaying from complete returns directly to pre-play so the Player can click Play again
  const completeReplay = transitionPlayStageSession(
    { status: "complete", countdownReturnTo: "pre-play" },
    "REPLAY_REQUEST",
  );
  assert.deepEqual(completeReplay, {
    status: "pre-play",
    countdownReturnTo: "pre-play",
  });
  assert.equal(
    transitionPlayStageSession(
      { status: "paused", countdownReturnTo: "pre-play" },
      "REPLAY_REQUEST",
    ).status,
    "paused",
  );

  // Restarting from complete still enters countdown and cancels back to pre-play
  const completeRestart = transitionPlayStageSession(
    { status: "complete", countdownReturnTo: "pre-play" },
    "RESTART_REQUEST",
  );
  assert.deepEqual(completeRestart, {
    status: "countdown",
    countdownReturnTo: "pre-play",
  });
  assert.equal(
    transitionPlayStageSession(completeRestart, "COUNTDOWN_CANCEL").status,
    "pre-play",
  );

  // Resetting returns to initial pre-play from any state
  session = transitionPlayStageSession(
    { status: "paused", countdownReturnTo: "pre-play" },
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
  assert.equal(resolveStageAtmosphereMode("pre-play-menu"), "idle");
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
});

test("isCueLaneVisible shows Cue Lane during countdown, playing, and paused (including Practice Mode) and hides it otherwise", () => {
  assert.equal(isCueLaneVisible("countdown"), true);
  assert.equal(isCueLaneVisible("playing"), true);
  assert.equal(isCueLaneVisible("paused"), true);

  assert.equal(isCueLaneVisible("pre-play"), false);
  assert.equal(isCueLaneVisible("pre-play-menu"), false);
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
