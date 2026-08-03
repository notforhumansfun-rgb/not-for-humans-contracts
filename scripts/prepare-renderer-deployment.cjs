const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { hexlify, keccak256, toUtf8Bytes } = require("ethers");

const solidityRoot = path.resolve(__dirname, "..");
const projectRoot = path.resolve(solidityRoot, "..", "..");
const lock = JSON.parse(
  fs.readFileSync(path.join(projectRoot, "04-SMART-CONTRACT", "onchain-dependency-lock.json"), "utf8")
);
const artifactRoot = path.join(projectRoot, "04-SMART-CONTRACT", "artifacts", "onchain-art");
const artManifest = JSON.parse(fs.readFileSync(path.join(artifactRoot, "manifest.json"), "utf8"));
const gunzipPath = path.join(projectRoot, "03-PRODUCTION", "art", "gunzipScripts-0.0.1.base64.txt");
const gunzip = Buffer.from(fs.readFileSync(gunzipPath, "utf8").trim());
const outputPath = path.join(artifactRoot, "renderer-deployment-plan.json");

function dataChunkPlan(name, source, payload) {
  assert.ok(payload.length <= 24_575, `${name} exceeds NFHDataChunk capacity`);
  return {
    name,
    source,
    payloadBytes: payload.length,
    payloadKeccak256: keccak256(payload),
    expectedRuntimeBytes: payload.length + 1,
    expectedRuntimeCodeHash: keccak256(hexlify(Buffer.concat([Buffer.from([0]), payload]))),
    dataOffset: 1,
    deployment: "required",
    pointer: null,
  };
}

function existingP5Plan(chainId) {
  const network = lock.networks[chainId];
  return {
    chainId: Number(chainId),
    network: network.name,
    registryUsedAtRuntime: false,
    dependency: lock.dependency,
    decompressedSourceBytes: lock.source.bytes,
    decompressedSourceKeccak256: lock.source.keccak256,
    compressedPayloadBytes: network.base64Bytes,
    compressedPayloadKeccak256: network.base64Keccak256,
    chunks: network.chunks.map((chunk) => ({
      pointer: chunk.address,
      codeHash: chunk.codeHash,
      codeSize: chunk.codeBytes,
      dataOffset: network.chunkDataOffset,
      deployment: "already-onchain-reference-only",
    })),
  };
}

const artChunks = artManifest.chunks.map((chunk) =>
  dataChunkPlan(
    `art-${chunk.index}`,
    `04-SMART-CONTRACT/artifacts/onchain-art/${chunk.file}`,
    fs.readFileSync(path.join(artifactRoot, chunk.file))
  )
);
const gunzipChunk = dataChunkPlan(
  "gunzipScripts-0.0.1",
  "03-PRODUCTION/art/gunzipScripts-0.0.1.base64.txt",
  gunzip
);

const plan = {
  schema: "nfh-renderer-deployment-plan/v1",
  status: "unsigned-local-candidate-not-authorized-for-deployment",
  renderer: "NFHOnchainRenderer",
  artRuntime: artManifest.runtime,
  rendererManifestCommitment: keccak256(
    toUtf8Bytes(`NFH_RENDERER_PLAN_V1:${artManifest.runtime.keccak256}:${lock.source.keccak256}`)
  ),
  existingDependencies: {
    ethereum: existingP5Plan("1"),
    sepolia: existingP5Plan("11155111"),
  },
  newImmutableChunks: {
    gunzip: gunzipChunk,
    art: artChunks,
  },
  newContracts: [
    "one NFHDataChunk for the vendored gunzip bootstrap",
    `${artChunks.length} NFHDataChunk contracts for the canonical NFH runtime`,
    "one NFHTraitOracle",
    "one NFHOnchainRenderer",
    "a fresh NFHToken, NFHClaimMinter, and NFHAgentState for the new protocol candidate",
  ],
  constructorRules: {
    p5Chunks: "use the selected target chain's existingDependencies chunks verbatim",
    p5PayloadHash: "use the selected target chain's compressedPayloadKeccak256",
    gunzipChunk: "replace only pointer after deploying the exact planned chunk; verify runtime size/hash",
    gunzipScriptHash: gunzipChunk.payloadKeccak256,
    artChunks: "replace only pointers after deploying every exact planned chunk; verify runtime size/hash and order",
    artRuntimeHash: artManifest.runtime.keccak256,
    traitOracle: "deploy verified NFHTraitOracle and verify its runtime code hash before renderer construction",
  },
  gates: [
    "No private key is stored in this plan",
    "No transaction is prepared, signed, or broadcast by this script",
    "Re-run p5 direct-bytecode verification immediately before deployment",
    "Compare every deployed runtime byte/hash and constructor argument before token wiring",
    "Do not freeze renderer, roles, collection metadata, or validator during the first canary transaction",
  ],
};

fs.writeFileSync(outputPath, `${JSON.stringify(plan, null, 2)}\n`);
console.log(`Prepared unsigned renderer deployment plan ${plan.rendererManifestCommitment}.`);
console.log(`References ${plan.existingDependencies.sepolia.chunks.length} existing Sepolia p5 chunks and requires ${artChunks.length + 1} new immutable data chunks.`);
console.log(`Wrote ${outputPath}.`);
