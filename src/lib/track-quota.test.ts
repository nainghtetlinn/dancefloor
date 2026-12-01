import assert from "node:assert/strict";
import test from "node:test";
import {
  CREATOR_TRACK_LIMIT,
  deriveTrackQuota,
  isAdminUser,
} from "./track-quota";

test("deriveTrackQuota enforces 3-Track limit for non-admin Creators", () => {
  assert.equal(CREATOR_TRACK_LIMIT, 3);
  assert.deepEqual(deriveTrackQuota(0, false), {
    count: 0,
    limit: 3,
    canCreate: true,
  });
  assert.deepEqual(deriveTrackQuota(2, false), {
    count: 2,
    limit: 3,
    canCreate: true,
  });
  assert.deepEqual(deriveTrackQuota(3, false), {
    count: 3,
    limit: 3,
    canCreate: false,
  });
  assert.deepEqual(deriveTrackQuota(4, false), {
    count: 4,
    limit: 3,
    canCreate: false,
  });
});

test("deriveTrackQuota exempts Admins from the Track limit", () => {
  assert.deepEqual(deriveTrackQuota(0, true), {
    count: 0,
    limit: null,
    canCreate: true,
  });
  assert.deepEqual(deriveTrackQuota(3, true), {
    count: 3,
    limit: null,
    canCreate: true,
  });
  assert.deepEqual(deriveTrackQuota(10, true), {
    count: 10,
    limit: null,
    canCreate: true,
  });
});

test("deriveTrackQuota normalizes negative or non-finite counts to 0", () => {
  assert.deepEqual(deriveTrackQuota(-2, false), {
    count: 0,
    limit: 3,
    canCreate: true,
  });
  assert.deepEqual(deriveTrackQuota(Number.NaN, true), {
    count: 0,
    limit: null,
    canCreate: true,
  });
});

test("isAdminUser returns true only when role is admin", () => {
  assert.equal(isAdminUser({ role: "admin" }), true);
  assert.equal(isAdminUser({ role: "user" }), false);
  assert.equal(isAdminUser({ role: null }), false);
  assert.equal(isAdminUser({}), false);
  assert.equal(isAdminUser(null), false);
});
