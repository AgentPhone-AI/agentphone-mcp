import assert from "node:assert/strict";
import test from "node:test";
import { requiresUsRegistration } from "../dist/destination.js";

test("US destinations need 10DLC registration", () => {
  assert.equal(requiresUsRegistration("+14155551234"), true);
  assert.equal(requiresUsRegistration("+12125550100"), true);
});

test("Canadian destinations do not (mirrors the backend send gate)", () => {
  assert.equal(requiresUsRegistration("+19058186592"), false); // Ontario
  assert.equal(requiresUsRegistration("+14165729683"), false); // Toronto
  assert.equal(requiresUsRegistration("+16136514207"), false); // Ottawa
  assert.equal(requiresUsRegistration("+16045551234"), false); // Vancouver
});

test("non-Canadian international destinations are not exempt (only CA-to-CA is supported)", () => {
  assert.equal(requiresUsRegistration("+447700900123"), true);
});

test("malformed +1 numbers fail closed", () => {
  assert.equal(requiresUsRegistration("+1416"), true);
  assert.equal(requiresUsRegistration("+1 416-572-9683"), true); // punctuation: not strict E.164
  assert.equal(requiresUsRegistration("+1416572968x"), true);
});
