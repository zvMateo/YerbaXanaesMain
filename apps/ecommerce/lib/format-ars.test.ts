// Run with: bun test lib/format-ars.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatARS } from "./format-ars";

test("formats prices that the API sends as strings with thousands separators", () => {
  assert.equal(formatARS("4600"), "$4.600");
  assert.equal(formatARS("150000"), "$150.000");
});

test("formats numeric prices the same way", () => {
  assert.equal(formatARS(37800), "$37.800");
  assert.equal(formatARS(0), "$0");
});

test("shows cents only when the amount has them", () => {
  assert.equal(formatARS("4600.5"), "$4.600,50");
  assert.equal(formatARS("4600.00"), "$4.600");
});

test("never renders a misleading amount for missing or invalid input", () => {
  assert.equal(formatARS(null), "—");
  assert.equal(formatARS(undefined), "—");
  assert.equal(formatARS("abc"), "—");
});
