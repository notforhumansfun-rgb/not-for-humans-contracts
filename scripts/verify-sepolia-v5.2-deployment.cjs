const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  Contract,
  JsonRpcProvider,
  ZeroAddress,
  getBytes,
  id,
  keccak256,
  parseEther
} = require("ethers");

const solidityRoot = path.resolve(__dirname, "..");
const projectRoot = path.resolve(solidityRoot, "../..");
const siteArtifacts = path.join(projectRoot, "03-PRODUCTION", "local-sepolia-console", "artifacts");
const receipt = JSON.parse(fs.readFileSync(path.join(projectRoot, "04-SMART-CONTRACT", "deployments", "sepolia-v5.2-2026-08-02.json"), "utf8"));
const plan = JSON.parse(fs.readFileSync(path.join(projectRoot, "04-SMART-CONTRACT", "artifacts", "onchain-art", "renderer-deployment-plan.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(siteArtifacts, "manifest.json"), "utf8"));

function artifact(name) {
  return JSON.parse(fs.readFileSync(path.join(siteArtifacts, `${name}.json`), "utf8"));
}

function runtimeMatchesArtifact(runtimeCode, item) {
  const actual = getBytes(runtimeCode);
  const expected = getBytes(item.deployedBytecode);
  if (actual.length !== expected.length) return false;
  for (const references of Object.values(item.immutableReferences || {})) {
    for (const reference of references) {
      for (let index = 0; index < reference.length; index += 1) {
        actual[reference.start + index] = expected[reference.start + index];
      }
    }
  }
  return Buffer.from(actual).equals(Buffer.from(expected));
}

async function assertChunk(provider, address, expectedSize, expectedHash, label) {
  const code = await provider.getCode(address);
  assert.equal(getBytes(code).length, expectedSize, `${label} runtime size`);
  assert.equal(keccak256(code), expectedHash, `${label} runtime hash`);
}

async function main() {
  assert.equal(receipt.renderer_plan_commitment, plan.rendererManifestCommitment);
  assert.equal(manifest.rendererPlanCommitment, plan.rendererManifestCommitment);
  assert.equal(receipt.art_runtime.keccak256, plan.artRuntime.keccak256);

  const provider = new JsonRpcProvider(
    process.env.NFH_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com",
    11155111,
    { staticNetwork: true }
  );
  const network = await provider.getNetwork();
  assert.equal(network.chainId, 11155111n);

  const deploymentTargets = {
    gunzip_chunk_deployment: receipt.contracts.gunzip_chunk,
    trait_oracle_deployment: receipt.contracts.trait_oracle,
    renderer_deployment: receipt.contracts.renderer,
    token_deployment: receipt.contracts.token,
    claim_minter_deployment: receipt.contracts.claim_minter,
    agent_state_deployment: receipt.contracts.agent_state
  };
  for (let index = 0; index < plan.newImmutableChunks.art.length; index += 1) {
    deploymentTargets[`art_chunk_${index}_deployment`] = receipt.contracts[`art_chunk_${index}`];
  }
  for (const [name, address] of Object.entries(deploymentTargets)) {
    const mined = await provider.getTransactionReceipt(receipt.transactions[name]);
    assert.ok(mined, `${name} receipt exists`);
    assert.equal(mined.status, 1, `${name} succeeded`);
    assert.equal(mined.contractAddress.toLowerCase(), address.toLowerCase(), `${name} address`);
  }
  for (const name of ["minter_role_grant", "state_role_grant"]) {
    const mined = await provider.getTransactionReceipt(receipt.transactions[name]);
    assert.ok(mined, `${name} receipt exists`);
    assert.equal(mined.status, 1, `${name} succeeded`);
    assert.equal(mined.to.toLowerCase(), receipt.contracts.token.toLowerCase(), `${name} target`);
  }

  for (let index = 0; index < plan.existingDependencies.sepolia.chunks.length; index += 1) {
    const chunk = plan.existingDependencies.sepolia.chunks[index];
    await assertChunk(provider, chunk.pointer, chunk.codeSize, chunk.codeHash, `p5 chunk ${index}`);
  }
  await assertChunk(
    provider,
    receipt.contracts.gunzip_chunk,
    plan.newImmutableChunks.gunzip.expectedRuntimeBytes,
    plan.newImmutableChunks.gunzip.expectedRuntimeCodeHash,
    "gunzip chunk"
  );
  for (let index = 0; index < plan.newImmutableChunks.art.length; index += 1) {
    const chunk = plan.newImmutableChunks.art[index];
    await assertChunk(
      provider,
      receipt.contracts[`art_chunk_${index}`],
      chunk.expectedRuntimeBytes,
      chunk.expectedRuntimeCodeHash,
      `art chunk ${index}`
    );
  }

  const standardContracts = {
    NFHTraitOracle: receipt.contracts.trait_oracle,
    NFHOnchainRenderer: receipt.contracts.renderer,
    NFHToken: receipt.contracts.token,
    NFHClaimMinter: receipt.contracts.claim_minter,
    NFHAgentState: receipt.contracts.agent_state
  };
  for (const [name, address] of Object.entries(standardContracts)) {
    const code = await provider.getCode(address);
    assert.ok(runtimeMatchesArtifact(code, artifact(name)), `${name} exact runtime`);
  }

  const renderer = new Contract(receipt.contracts.renderer, artifact("NFHOnchainRenderer").abi, provider);
  assert.equal(await renderer.verifyIntegrity(), true);
  assert.equal(await renderer.p5ChunkCount(), BigInt(plan.existingDependencies.sepolia.chunks.length));
  assert.equal(await renderer.artChunkCount(), BigInt(plan.newImmutableChunks.art.length));
  assert.equal((await renderer.traitOracle()).toLowerCase(), receipt.contracts.trait_oracle.toLowerCase());
  assert.equal(await renderer.p5PayloadHash(), plan.existingDependencies.sepolia.compressedPayloadKeccak256);
  assert.equal(await renderer.gunzipScriptHash(), plan.newImmutableChunks.gunzip.payloadKeccak256);
  assert.equal(await renderer.artRuntimeHash(), plan.artRuntime.keccak256);
  for (let index = 0; index < plan.existingDependencies.sepolia.chunks.length; index += 1) {
    const actual = await renderer.p5Chunk(index);
    const expected = plan.existingDependencies.sepolia.chunks[index];
    assert.equal(actual.pointer.toLowerCase(), expected.pointer.toLowerCase());
    assert.equal(actual.codeHash, expected.codeHash);
    assert.equal(actual.codeSize, BigInt(expected.codeSize));
    assert.equal(actual.dataOffset, BigInt(expected.dataOffset));
  }
  const gunzip = await renderer.gunzipChunk();
  assert.equal(gunzip.pointer.toLowerCase(), receipt.contracts.gunzip_chunk.toLowerCase());
  for (let index = 0; index < plan.newImmutableChunks.art.length; index += 1) {
    const actual = await renderer.artChunk(index);
    const expected = plan.newImmutableChunks.art[index];
    assert.equal(actual.pointer.toLowerCase(), receipt.contracts[`art_chunk_${index}`].toLowerCase());
    assert.equal(actual.codeHash, expected.expectedRuntimeCodeHash);
    assert.equal(actual.codeSize, BigInt(expected.expectedRuntimeBytes));
    assert.equal(actual.dataOffset, BigInt(expected.dataOffset));
  }

  const token = new Contract(receipt.contracts.token, artifact("NFHToken").abi, provider);
  const minter = new Contract(receipt.contracts.claim_minter, artifact("NFHClaimMinter").abi, provider);
  const state = new Contract(receipt.contracts.agent_state, artifact("NFHAgentState").abi, provider);
  assert.equal((await token.owner()).toLowerCase(), receipt.operator.toLowerCase());
  assert.equal((await token.renderer()).toLowerCase(), receipt.contracts.renderer.toLowerCase());
  assert.equal((await minter.owner()).toLowerCase(), receipt.operator.toLowerCase());
  assert.equal((await minter.token()).toLowerCase(), receipt.contracts.token.toLowerCase());
  assert.equal((await state.token()).toLowerCase(), receipt.contracts.token.toLowerCase());
  assert.equal(await minter.requiredStatement(), receipt.statement_hash);
  assert.equal(receipt.statement_hash, id(manifest.claimStatement));

  assert.equal(await token.MAX_SUPPLY(), 10_000n);
  assert.equal(await token.CLAIM_SUPPLY(), 9_488n);
  assert.equal(await token.RESERVE_SUPPLY(), 512n);
  assert.equal(await token.RESERVE_ANNUAL_CAP(), 128n);
  assert.equal(await token.MAX_MINTS_PER_WALLET(), 5n);
  assert.equal(await token.activeWalletClaimLimit(), 1n);
  assert.equal(await token.totalSupply(), 0n);
  assert.equal(await token.claimMinted(), 0n);
  assert.equal(await token.reserveMinted(), 0n);
  assert.equal(await minter.totalClaims(), 0n);
  assert.equal(await minter.totalDecisions(), 0n);
  assert.equal(await minter.publicClaimsEnabled(), true);
  assert.equal(await minter.priceFor(0), 0n);
  assert.equal(await minter.priceFor(1), 0n);
  assert.equal(await minter.priceFor(2), 0n);

  const minterRole = await token.MINTER_ROLE();
  const stateRole = await token.STATE_ROLE();
  assert.equal(await token.hasRole(minterRole, receipt.contracts.claim_minter), true);
  assert.equal(await token.hasRole(stateRole, receipt.contracts.agent_state), true);
  assert.equal(await token.getRoleMemberCount(minterRole), 1n);
  assert.equal(await token.getRoleMemberCount(stateRole), 1n);
  assert.equal(await token.protocolRolesFrozen(), false);
  assert.equal(await token.rendererFrozen(), false);
  assert.equal(await token.collectionMetadataFrozen(), false);
  assert.equal(await token.transferValidatorFrozen(), false);
  assert.equal(await token.frozenMinter(), ZeroAddress);
  assert.equal(await token.frozenState(), ZeroAddress);
  assert.equal(await token.getTransferValidator(), ZeroAddress);

  const royalty = await token.royaltyInfo(0, parseEther("1"));
  assert.equal(royalty[0].toLowerCase(), receipt.royalty_receiver.toLowerCase());
  assert.equal(royalty[1], parseEther("0.1"));

  console.log(`Verified v5.2 Sepolia deployment ${receipt.contracts.token}.`);
  const dataChunkCount = 1 + plan.newImmutableChunks.art.length;
  const receiptCount = dataChunkCount + 5 + 2;
  console.log(`${receiptCount}/${receiptCount} receipts succeeded; ${plan.existingDependencies.sepolia.chunks.length} p5 chunks, ${dataChunkCount} new data chunks, and 5 compiled runtimes match; wiring, zero-state, 10% royalty, and all four unfrozen gates passed.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
