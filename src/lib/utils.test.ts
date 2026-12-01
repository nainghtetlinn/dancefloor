import assert from "node:assert/strict";
import test from "node:test";
import { formatDuration } from "./utils";

test("formatDuration formats seconds as zero-padded mm:ss", () => {
  assert.equal(formatDuration(0), "00:00");
  assert.equal(formatDuration(5), "00:05");
  assert.equal(formatDuration(65), "01:05");
  assert.equal(formatDuration(204.9), "03:24");
  assert.equal(formatDuration(605), "10:05");
  assert.equal(formatDuration(-10), "00:00");
  assert.equal(formatDuration(Number.NaN), "00:00");
  assert.equal(formatDuration(Number.POSITIVE_INFINITY), "00:00");
});
