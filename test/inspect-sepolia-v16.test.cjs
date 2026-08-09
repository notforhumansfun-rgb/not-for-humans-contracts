const assert = require("node:assert/strict");
const test = require("node:test");

const {
  CHAIN_ID,
  REVIEWED_ADDRESSES,
  rpcUrls,
  seedWindow,
  validatePinnedCandidate
} = require("../scripts/inspect-sepolia-v16.cjs");

test("V16 inspector is pinned to the reviewed candidate", () => {
  assert.equal(CHAIN_ID, 11155111);
  assert.equal(REVIEWED_ADDRESSES.operator, "0x5BF80654E01a7BD7254DE5528811611aE23825f3");
  assert.equal(REVIEWED_ADDRESSES.buyerGuard, "0x449e8c70F69b418c45Cb4176a6b0D01C1A9b1C57");
  assert.doesNotThrow(validatePinnedCandidate);
});

test("RPC quorum rejects insecure, credentialed, and same-origin endpoints", () => {
  assert.throws(() => rpcUrls("http://one.example,https://two.example"), /HTTPS/);
  assert.throws(() => rpcUrls("https://user:secret@one.example,https://two.example"), /credentials/);
  assert.throws(() => rpcUrls("https://one.example/a,https://one.example/b"), /distinct origins/);
  assert.deepEqual(rpcUrls("https://one.example,https://two.example"), ["https://one.example", "https://two.example"]);
});

test("seed window classification has explicit safe boundaries", () => {
  const seed = { targetBlock: "100", finalized: false };
  assert.equal(seedWindow(seed, 163).state, "waiting-for-finality-delay");
  assert.equal(seedWindow(seed, 164).state, "finalizable");
  assert.equal(seedWindow(seed, 356).state, "finalizable");
  assert.equal(seedWindow(seed, 357).state, "expired-reschedule-required");
  assert.equal(seedWindow({ ...seed, finalized: true }, 999).state, "finalized");
});
