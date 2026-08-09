#!/usr/bin/env node
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { concat, getBytes, hexlify, keccak256 } = require("ethers");

const repositoryRoot = path.resolve(__dirname, "..");
const browserManifest = JSON.parse(fs.readFileSync(
  path.join(repositoryRoot, "artifacts", "browser", "manifest.json"),
  "utf8"
));
const plan = JSON.parse(fs.readFileSync(
  path.join(repositoryRoot, "artifacts", "onchain-art", "renderer-deployment-plan.json"),
  "utf8"
));

function publicSourcePath(source) {
  const filename = path.basename(source);
  if (source.startsWith("03-PRODUCTION/art/")) {
    return path.join(repositoryRoot, "fixtures", filename);
  }
  if (source.startsWith("04-SMART-CONTRACT/artifacts/onchain-art/")) {
    return path.join(repositoryRoot, "fixtures", "onchain-art", filename);
  }
  throw new Error(`Unsupported public artifact source: ${source}`);
}

function verifyChunk(browserChunk, planChunk, label) {
  const source = fs.readFileSync(publicSourcePath(browserChunk.source));
  const payload = getBytes(browserChunk.payloadHex);
  const runtime = getBytes(hexlify(concat(["0x00", browserChunk.payloadHex])));
  assert.ok(payload.length <= 24_575, `${label} exceeds the EIP-170 data payload limit`);
  assert.deepEqual(Buffer.from(payload), source, `${label} browser payload differs from its source file`);
  assert.equal(browserChunk.payloadBytes, payload.length, `${label} payload byte count is stale`);
  assert.equal(browserChunk.payloadKeccak256, keccak256(payload), `${label} payload hash is stale`);
  assert.equal(browserChunk.expectedRuntimeBytes, runtime.length, `${label} runtime byte count is stale`);
  assert.equal(browserChunk.expectedRuntimeCodeHash, keccak256(runtime), `${label} runtime hash is stale`);
  assert.equal(browserChunk.dataOffset, 1, `${label} data offset must remain one STOP byte`);
  for (const key of ["source", "payloadBytes", "payloadKeccak256", "expectedRuntimeBytes", "expectedRuntimeCodeHash", "dataOffset"]) {
    assert.deepEqual(browserChunk[key], planChunk[key], `${label} differs from the renderer deployment plan at ${key}`);
  }
}

assert.equal(browserManifest.rendererPlanCommitment, plan.rendererManifestCommitment);
verifyChunk(browserManifest.rendererPlan.gunzip, plan.newImmutableChunks.gunzip, "gunzip chunk");
assert.equal(browserManifest.rendererPlan.art.length, plan.newImmutableChunks.art.length);
for (let index = 0; index < browserManifest.rendererPlan.art.length; index += 1) {
  verifyChunk(browserManifest.rendererPlan.art[index], plan.newImmutableChunks.art[index], `art chunk ${index}`);
}

const reconstructedArt = Buffer.concat(browserManifest.rendererPlan.art.map((chunk) => Buffer.from(getBytes(chunk.payloadHex))));
assert.equal(browserManifest.rendererPlan.artRuntime.bytes, reconstructedArt.length, "art runtime byte count is stale");
assert.equal(browserManifest.rendererPlan.artRuntime.keccak256, keccak256(reconstructedArt), "art runtime hash is stale");
assert.deepEqual(browserManifest.rendererPlan.artRuntime, plan.artRuntime, "browser and deployment-plan art runtime differ");

console.log(`Browser artifact integrity passed for ${browserManifest.rendererPlan.art.length} art chunks and the gunzip chunk.`);
