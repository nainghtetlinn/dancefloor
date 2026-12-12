import assert from "node:assert/strict";
import test from "node:test";
import { isAdminUser } from "./admin";

test("isAdminUser returns true only when role is admin", () => {
  assert.equal(isAdminUser({ role: "admin" }), true);
  assert.equal(isAdminUser({ role: "user" }), false);
  assert.equal(isAdminUser({ role: null }), false);
  assert.equal(isAdminUser({}), false);
  assert.equal(isAdminUser(null), false);
  assert.equal(isAdminUser(undefined), false);
});
