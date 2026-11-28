// Run with: bun test lib/amount.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDecimalAmount, parseWholeAmount } from "./amount";

test("whole amounts read a dot as thousands separator", () => {
  assert.equal(parseWholeAmount("12.000"), 12000);
  assert.equal(parseWholeAmount("3.500"), 3500);
  assert.equal(parseWholeAmount("1.250.000"), 1250000);
  assert.equal(parseWholeAmount("12000"), 12000);
});

test("whole amounts ignore currency signs, spaces and cents", () => {
  assert.equal(parseWholeAmount("$ 4.500"), 4500);
  assert.equal(parseWholeAmount("$1.500,00"), 1500);
});

test("whole amounts drop a pasted dot decimal instead of multiplying it", () => {
  assert.equal(parseWholeAmount("3500.50"), 3500);
  assert.equal(parseWholeAmount("12.5"), 12);
});

test("whole amounts return undefined when nothing was typed", () => {
  assert.equal(parseWholeAmount(""), undefined);
  assert.equal(parseWholeAmount("$"), undefined);
});

test("decimal amounts read a comma as decimal separator", () => {
  assert.equal(parseDecimalAmount("2,5"), 2.5);
  assert.equal(parseDecimalAmount("1.234,5"), 1234.5);
});

test("decimal amounts read dot groups of three as thousands", () => {
  assert.equal(parseDecimalAmount("15.000"), 15000);
  assert.equal(parseDecimalAmount("1.250.000"), 1250000);
});

test("decimal amounts with a leading zero are fractions, not thousands", () => {
  assert.equal(parseDecimalAmount("0.250"), 0.25);
  assert.equal(parseDecimalAmount("0.500"), 0.5);
});

test("decimal amounts keep a plain dot decimal", () => {
  assert.equal(parseDecimalAmount("2.5"), 2.5);
  assert.equal(parseDecimalAmount("10"), 10);
});

test("decimal amounts return NaN for empty or invalid input", () => {
  assert.ok(Number.isNaN(parseDecimalAmount("")));
  assert.ok(Number.isNaN(parseDecimalAmount("abc")));
});
