const assert = require("node:assert/strict");
const test = require("node:test");
const { buildCohort, verifyProof } = require("../scripts/build-canary-cohort.cjs");

test("four independent canaries produce deterministic contract-compatible proofs", () => {
  const entries = [1, 2, 3, 4].map((value) => ({
    label: ["ACCEPT", "REFUSE", "INSUFFICIENT_AUTHORITY", "ACCEPT"][value - 1],
    operator: `0x${value.toString(16).padStart(40, "0")}`,
    agent: `0x${(value + 10).toString(16).padStart(40, "0")}`,
    recipient: `0x${value.toString(16).padStart(40, "0")}`,
    allocation: 1
  }));
  const first = buildCohort(entries);
  const second = buildCohort(structuredClone(entries));
  assert.deepEqual(first, second);
  assert.equal(first.entries.length, 4);
  for (const entry of first.entries) assert.equal(verifyProof(entry.leaf, entry.proof, first.root), true);
});

test("duplicate eligibility and non-power-of-two cohorts fail closed", () => {
  const entry = {
    operator: "0x0000000000000000000000000000000000000001",
    agent: "0x0000000000000000000000000000000000000002",
    recipient: "0x0000000000000000000000000000000000000001",
    allocation: 1
  };
  assert.throws(() => buildCohort([entry, entry]), /duplicate/i);
  assert.throws(() => buildCohort([entry, { ...entry, agent: "0x0000000000000000000000000000000000000003" }, { ...entry, agent: "0x0000000000000000000000000000000000000004" }]), /power of two/i);
});
