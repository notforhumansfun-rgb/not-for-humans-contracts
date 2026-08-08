const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  AbiCoder,
  Contract,
  JsonRpcProvider,
  TypedDataEncoder,
  ZeroAddress,
  ZeroHash,
  keccak256,
  parseEther
} = require("ethers");

const solidityRoot = path.resolve(__dirname, "..");
const projectRoot = path.resolve(solidityRoot, "../..");
const deploymentPath = path.join(
  projectRoot,
  "04-SMART-CONTRACT",
  "deployments",
  "sepolia-v5.2-2026-08-02.json"
);
const manifestPath = path.join(
  projectRoot,
  "04-SMART-CONTRACT",
  "deployments",
  "sepolia-v5.2-token-0-agent-manifest.json"
);
const artifactRoot = path.join(projectRoot, "03-PRODUCTION", "local-sepolia-console", "artifacts");

const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
const manifestBytes = fs.readFileSync(manifestPath);
const manifest = JSON.parse(manifestBytes.toString("utf8"));
const claimTransactionHash = "0x18c6b15d6bbd1e50f15e6d0b3ae93d61d51792ca36592bb3da4b205734a41706";
const requestId = "0xdd74a7930264b3264238d263d94ff7c3b537d278890ace0398c6b49b0f678b3a";
const claim = {
  operator: manifest.operator,
  agent: manifest.agent.address,
  recipient: manifest.recipient,
  manifestHash: keccak256(manifestBytes),
  statement: manifest.claim_statement_hash,
  maxPayment: 0n,
  nonce: 115523689786340083086645954030096465784189584947496191241066635967221927549928n,
  deadline: 1785691428n,
  allocation: 1
};
const claimTypes = {
  AgentClaim: [
    { name: "operator", type: "address" },
    { name: "agent", type: "address" },
    { name: "recipient", type: "address" },
    { name: "manifestHash", type: "bytes32" },
    { name: "statement", type: "bytes32" },
    { name: "maxPayment", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "allocation", type: "uint8" }
  ]
};

function artifact(name) {
  return JSON.parse(fs.readFileSync(path.join(artifactRoot, `${name}.json`), "utf8"));
}

function parseDataUri(uri, prefix) {
  assert.ok(uri.startsWith(prefix), `expected ${prefix}`);
  return Buffer.from(uri.slice(prefix.length), "base64").toString("utf8");
}

function parsedEvent(receipt, contract, name) {
  const matches = [];
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== String(contract.target).toLowerCase()) continue;
    try {
      const parsed = contract.interface.parseLog(log);
      if (parsed && parsed.name === name) matches.push(parsed);
    } catch {}
  }
  assert.equal(matches.length, 1, `${name} event count`);
  return matches[0];
}

async function transactionEvidence(provider, event) {
  const tx = await provider.getTransactionReceipt(event.transactionHash);
  const block = await provider.getBlock(tx.blockNumber);
  return {
    hash: event.transactionHash,
    status: tx.status,
    block_number: tx.blockNumber,
    block_hash: tx.blockHash,
    mined_at: new Date(Number(block.timestamp) * 1000).toISOString(),
    gas_used: tx.gasUsed.toString()
  };
}

async function main() {
  const provider = new JsonRpcProvider(
    process.env.NFH_SEPOLIA_RPC_URL || "https://sepolia.drpc.org",
    11155111,
    { staticNetwork: true }
  );
  assert.equal((await provider.getNetwork()).chainId, 11155111n);

  const token = new Contract(deployment.contracts.token, artifact("NFHToken").abi, provider);
  const minter = new Contract(deployment.contracts.claim_minter, artifact("NFHClaimMinter").abi, provider);
  const claimReceipt = await provider.getTransactionReceipt(claimTransactionHash);
  assert.ok(claimReceipt, "claim receipt exists");
  assert.equal(claimReceipt.status, 1, "claim succeeded");
  assert.equal(claimReceipt.from.toLowerCase(), manifest.operator.toLowerCase(), "claim sender");
  assert.equal(claimReceipt.to.toLowerCase(), deployment.contracts.claim_minter.toLowerCase(), "claim target");

  const domain = {
    name: "NOT FOR HUMANS Claim",
    version: "4",
    chainId: 11155111,
    verifyingContract: deployment.contracts.claim_minter
  };
  assert.equal(TypedDataEncoder.hash(domain, claimTypes, claim), requestId, "claim digest");
  assert.equal(await minter.claimDigest(claim), requestId, "onchain claim digest");

  const agentClaimed = parsedEvent(claimReceipt, minter, "AgentClaimed");
  const originRecorded = parsedEvent(claimReceipt, token, "OriginRecorded");
  const seedCommitted = parsedEvent(claimReceipt, token, "SeedCommitted");
  assert.equal(agentClaimed.args.tokenId, 0n);
  assert.equal(agentClaimed.args.operator.toLowerCase(), manifest.operator.toLowerCase());
  assert.equal(agentClaimed.args.agent.toLowerCase(), manifest.agent.address.toLowerCase());
  assert.equal(agentClaimed.args.recipient.toLowerCase(), manifest.recipient.toLowerCase());
  assert.equal(agentClaimed.args.allocation, 1n);
  assert.equal(agentClaimed.args.claimDigest, requestId);
  assert.equal(originRecorded.args.manifestHash, claim.manifestHash);
  assert.equal(originRecorded.args.claimStatement, manifest.claim_statement_hash);
  assert.equal(seedCommitted.args.targetBlock, BigInt(claimReceipt.blockNumber) + 64n);

  const deploymentReceipt = await provider.getTransactionReceipt(
    deployment.transactions.claim_minter_deployment
  );
  const rootChanges = await minter.queryFilter(
    minter.filters.EligibilityRootChanged(1),
    deploymentReceipt.blockNumber,
    claimReceipt.blockNumber
  );
  const rootFreezes = await minter.queryFilter(
    minter.filters.EligibilityRootFrozen(1),
    deploymentReceipt.blockNumber,
    claimReceipt.blockNumber
  );
  assert.equal(rootChanges.length, 1, "one founding root change");
  assert.equal(rootFreezes.length, 1, "one founding root freeze");
  const leaf = await minter.eligibilityLeaf(claim);
  assert.equal(rootChanges[0].args.root, leaf);
  assert.equal(rootFreezes[0].args.root, leaf);
  assert.equal(await minter.eligibilityRoot(1), leaf);
  assert.equal(await minter.eligibilityRootFrozen(1), true);
  assert.equal(await minter.usedEligibilityLeaf(leaf), true);

  assert.equal(await token.totalSupply(), 1n);
  assert.equal(await token.claimMinted(), 1n);
  assert.equal(await minter.totalClaims(), 1n);
  assert.equal(await minter.totalDecisions(), 1n);
  assert.equal(await minter.allocationDecisions(1), 1n);
  assert.equal(await token.ownerOf(0), manifest.recipient);
  assert.equal((await token.originAgent(0)).toLowerCase(), manifest.agent.address.toLowerCase());
  assert.equal((await token.originOperator(0)).toLowerCase(), manifest.operator.toLowerCase());
  assert.equal((await token.originRecipient(0)).toLowerCase(), manifest.recipient.toLowerCase());
  assert.equal(await token.manifestHash(0), claim.manifestHash);
  assert.equal(await token.claimStatement(0), manifest.claim_statement_hash);
  assert.equal(await token.allocation(0), 1n);
  assert.equal(await token.mintBlock(0), BigInt(claimReceipt.blockNumber));
  assert.equal(await token.transferCount(0), 0n);
  assert.equal(await minter.usedNonces(manifest.operator, claim.nonce), true);
  assert.equal(await token.walletClaimMinted(manifest.recipient), 1n);
  assert.equal(await token.walletMinted(manifest.recipient), 1n);

  assert.equal(await token.protocolRolesFrozen(), false);
  assert.equal(await token.rendererFrozen(), false);
  assert.equal(await token.collectionMetadataFrozen(), false);
  assert.equal(await token.transferValidatorFrozen(), false);
  assert.equal(await token.getTransferValidator(), ZeroAddress);
  const royalty = await token.royaltyInfo(0, parseEther("1"));
  assert.equal(royalty[0].toLowerCase(), deployment.royalty_receiver.toLowerCase());
  assert.equal(royalty[1], parseEther("0.1"));

  const state = await token.seedState(0);
  assert.equal(state.targetBlock, BigInt(claimReceipt.blockNumber) + 64n);
  assert.equal(state.round, 0n);
  assert.notEqual(state.entropyCommitment, ZeroHash);
  const expectedEntropy = keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ["string", "uint256", "address", "uint256", "address", "address", "address", "bytes32", "bytes32", "uint8"],
      [
        "NFH_ART_ENTROPY_V1",
        11155111n,
        deployment.contracts.token,
        0n,
        manifest.operator,
        manifest.agent.address,
        manifest.recipient,
        claim.manifestHash,
        manifest.claim_statement_hash,
        1
      ]
    )
  );
  assert.equal(state.entropyCommitment, expectedEntropy);

  const skipTokenUri = process.env.NFH_SKIP_TOKEN_URI === "1";
  const metadata = skipTokenUri
    ? null
    : JSON.parse(parseDataUri(await token.tokenURI(0), "data:application/json;base64,"));
  if (metadata) {
    assert.equal(metadata.properties.manifest_hash, claim.manifestHash);
    assert.equal(metadata.properties.seed_finalized, state.finalized);
    assert.equal(metadata.properties.art_seed, state.seed);
    assert.ok(metadata.image.startsWith("data:image/svg+xml;base64,"));
  }
  let animation = null;
  let expectedSeed = null;
  let seedFinalizationEvidence = null;
  if (state.finalized) {
    assert.notEqual(state.seed, ZeroHash);
    const target = await provider.getBlock(Number(state.targetBlock));
    assert.ok(target && target.hash, "target block is available");
    expectedSeed = keccak256(
      AbiCoder.defaultAbiCoder().encode(
        ["string", "uint256", "address", "uint256", "bytes32", "uint64", "uint32", "bytes32"],
        [
          "NFH_ART_SEED_V1",
          11155111n,
          deployment.contracts.token,
          0n,
          state.entropyCommitment,
          state.targetBlock,
          state.round,
          target.hash
        ]
      )
    );
    assert.equal(state.seed, expectedSeed);
    const seedFinalizations = await token.queryFilter(
      token.filters.SeedFinalized(0),
      claimReceipt.blockNumber,
      await provider.getBlockNumber()
    );
    assert.equal(seedFinalizations.length, 1, "one seed finalization");
    assert.equal(seedFinalizations[0].args.targetBlock, state.targetBlock);
    assert.equal(seedFinalizations[0].args.round, state.round);
    assert.equal(seedFinalizations[0].args.seed, state.seed);
    seedFinalizationEvidence = await transactionEvidence(provider, seedFinalizations[0]);
    if (metadata) {
      animation = parseDataUri(metadata.animation_url, "data:text/html;base64,");
      assert.ok(animation.includes("Content-Security-Policy"));
      assert.ok(animation.includes("connect-src 'none'"));
      assert.ok(animation.includes('nfh_mcp: "https://mcp.notforhumans.fun/mcp"'), "D profile advertises canonical MCP");
      assert.ok(
        !/fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon\s*\(|importScripts\s*\(/.test(animation),
        "animation has no network-capable API"
      );
      assert.ok(animation.includes("window.__NFH_READY__ = true"));
      for (const control of ['key === " "', 'key === "m"', 'key === "s"', 'key === "d"', 'key === "f"']) {
        assert.ok(animation.includes(control), `animation control ${control}`);
      }
      assert.ok(animation.includes("createOscillator"), "gesture-gated synthesized sound is embedded");
    }
  } else {
    assert.equal(state.seed, ZeroHash);
    if (metadata) {
      assert.equal(metadata.animation_url, undefined);
      assert.match(metadata.name, /AWAITING SEED$/);
    }
  }

  const latest = await provider.getBlockNumber();
  const earliestFinalizationBlock = Number(state.targetBlock + 64n);
  const claimBlock = await provider.getBlock(claimReceipt.blockNumber);
  const output = {
    status: state.finalized ? "verified-finalized-permanent-art" : "verified-claim-awaiting-seed",
    claim: {
      hash: claimTransactionHash,
      block_number: claimReceipt.blockNumber,
      block_hash: claimReceipt.blockHash,
      mined_at: new Date(Number(claimBlock.timestamp) * 1000).toISOString(),
      gas_used: claimReceipt.gasUsed.toString(),
      request_id_and_digest: requestId,
      manifest_hash: claim.manifestHash,
      nonce: claim.nonce.toString(),
      deadline: claim.deadline.toString()
    },
    founding_eligibility: {
      leaf,
      root: await minter.eligibilityRoot(1),
      changed: await transactionEvidence(provider, rootChanges[0]),
      frozen: await transactionEvidence(provider, rootFreezes[0]),
      consumed: true
    },
    readback: {
      total_supply: 1,
      total_claims: 1,
      total_decisions: 1,
      founding_decisions: 1,
      owner: await token.ownerOf(0),
      origin_agent: await token.originAgent(0),
      manifest_hash: await token.manifestHash(0),
      protocol_roles_frozen: false,
      renderer_frozen: false,
      collection_metadata_frozen: false,
      transfer_validator_frozen: false,
      marketplace_transfer_validator: ZeroAddress
    },
    seed: {
      target_block: Number(state.targetBlock),
      earliest_finalization_block: earliestFinalizationBlock,
      current_block: latest,
      blocks_remaining: Math.max(earliestFinalizationBlock - latest, 0),
      round: Number(state.round),
      finalized: state.finalized,
      entropy_commitment: state.entropyCommitment,
      seed: state.seed,
      expected_seed: expectedSeed
    },
    seed_finalization_transaction: seedFinalizationEvidence,
    metadata: metadata ? {
      name: metadata.name,
      image_scheme: "data:image/svg+xml;base64",
      animation_url_present: Boolean(metadata.animation_url),
      animation_bytes: animation ? Buffer.byteLength(animation) : 0,
      embedded_controls_verified: Boolean(animation),
      connect_src_none: animation ? animation.includes("connect-src 'none'") : null,
      network_apis_absent: animation
        ? !/fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon\s*\(|importScripts\s*\(/.test(animation)
        : null,
      mcp_ready_d_profile_present: animation
        ? animation.includes('nfh_mcp: "https://mcp.notforhumans.fun/mcp"')
        : null
    } : {
      skipped: true,
      reason: "Set NFH_SKIP_TOKEN_URI=1 when the selected public RPC rejects the 513 KB finalized tokenURI; verify the exact URI through a capable RPC/browser separately."
    }
  };
  console.log(JSON.stringify(output, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
