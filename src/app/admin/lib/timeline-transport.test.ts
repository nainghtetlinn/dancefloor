import assert from "node:assert/strict";
import test from "node:test";
import { FakeClockTransport } from "./timeline-transport.ts";

test("FakeClockTransport initializes with zero time, duration, and paused state", () => {
  const clock = new FakeClockTransport(10.0);
  assert.strictEqual(clock.currentTime, 0);
  assert.strictEqual(clock.duration, 10.0);
  assert.strictEqual(clock.isPlaying, false);
});

test("seek updates currentTime and notifies onSeek with origin", () => {
  const clock = new FakeClockTransport(10.0);
  const seekEvents: Array<{ time: number; origin: string }> = [];
  const timeUpdates: number[] = [];

  clock.onSeek((time, origin) => {
    seekEvents.push({ time, origin });
  });
  clock.onTimeUpdate((time) => {
    timeUpdates.push(time);
  });

  // User drag seek
  clock.seek(3.5, "user");
  assert.strictEqual(clock.currentTime, 3.5);
  assert.deepStrictEqual(seekEvents, [{ time: 3.5, origin: "user" }]);
  assert.deepStrictEqual(timeUpdates, [3.5]);

  // Programmatic clock seek
  clock.seek(5.0, "clock");
  assert.strictEqual(clock.currentTime, 5.0);
  assert.strictEqual(seekEvents[1].origin, "clock");
});

test("advance increments time when playing and fires finish at duration end", () => {
  const clock = new FakeClockTransport(2.0);
  let finishFired = false;
  clock.onFinish(() => {
    finishFired = true;
  });

  // Not playing: advance does not move time
  clock.advance(0.5);
  assert.strictEqual(clock.currentTime, 0.0);

  // Start playback and advance
  clock.play();
  assert.strictEqual(clock.isPlaying, true);

  clock.advance(1.2);
  assert.strictEqual(clock.currentTime, 1.2);
  assert.strictEqual(finishFired, false);

  // Advance past duration: clamps and emits finish
  clock.advance(1.0);
  assert.strictEqual(clock.currentTime, 2.0);
  assert.strictEqual(clock.isPlaying, false);
  assert.strictEqual(finishFired, true);
});

test("unsubscribing listeners cleans up notifications cleanly", () => {
  const clock = new FakeClockTransport(5.0);
  let callCount = 0;
  const unsub = clock.onTimeUpdate(() => {
    callCount++;
  });

  clock.seek(1.0);
  assert.strictEqual(callCount, 1);

  unsub();
  clock.seek(2.0);
  assert.strictEqual(callCount, 1);
});
