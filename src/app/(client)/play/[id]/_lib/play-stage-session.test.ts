import assert from "node:assert/strict";
import test from "node:test";
import {
  INITIAL_PLAY_STAGE_STATUS,
  musicVolumeToGain,
  resolveVolumeChange,
  transitionPlayStageSession,
} from "./play-stage-session";

test("Play Stage session starts in pre-play, transitions to playing, and opens paused only from playing", () => {
  let status = INITIAL_PLAY_STAGE_STATUS;
  assert.equal(status, "pre-play");

  // Pausing while still in pre-play is a no-op so the Pause dialog does not open on load
  assert.equal(transitionPlayStageSession(status, "PAUSE_REQUEST"), "pre-play");

  // Starting playback activates playing state
  status = transitionPlayStageSession(status, "PLAY_START");
  assert.equal(status, "playing");

  // Pausing mid-Track opens paused state, and resuming returns to playing
  status = transitionPlayStageSession(status, "PAUSE_REQUEST");
  assert.equal(status, "paused");

  status = transitionPlayStageSession(status, "RESUME_REQUEST");
  assert.equal(status, "playing");
});

test("Play Stage session handles scrubbing, restart, track completion, and reset without unintended pause dialogs", () => {
  // Scrubbing in pre-play keeps pre-play active (no Pause dialog)
  assert.equal(transitionPlayStageSession("pre-play", "SCRUB"), "pre-play");

  // Scrubbing during playback keeps playing active (no Pause dialog)
  assert.equal(transitionPlayStageSession("playing", "SCRUB"), "playing");

  // Reaching Track Duration enters complete exclusively; pausing while complete is a no-op
  let status = transitionPlayStageSession("playing", "TRACK_COMPLETE");
  assert.equal(status, "complete");
  assert.equal(transitionPlayStageSession(status, "PAUSE_REQUEST"), "complete");

  // Scrubbing from complete returns to pre-play so the Player can start from the scrubbed point
  assert.equal(transitionPlayStageSession("complete", "SCRUB"), "pre-play");

  // Restarting from paused or complete immediately starts playing
  assert.equal(
    transitionPlayStageSession("paused", "RESTART_REQUEST"),
    "playing",
  );
  assert.equal(
    transitionPlayStageSession("complete", "RESTART_REQUEST"),
    "playing",
  );

  // Resetting returns to pre-play from any state
  status = transitionPlayStageSession("paused", "RESET");
  assert.equal(status, "pre-play");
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
