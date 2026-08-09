#!/usr/bin/env node
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  Contract,
  Interface,
  JsonRpcProvider,
  ZeroAddress,
  getAddress,
  keccak256,
  parseEther
} = require("ethers");

const repositoryRoot = path.resolve(__dirname, "..");
const artifactsRoot = path.join(repositoryRoot, "artifacts", "browser");
const deploymentPath = path.join(repositoryRoot, "deployments", "sepolia-v16-deployment-2026-08-08.json");
const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
const browserManifest = JSON.parse(fs.readFileSync(path.join(artifactsRoot, "manifest.json"), "utf8"));
const rendererPlan = JSON.parse(fs.readFileSync(path.join(repositoryRoot, "artifacts", "onchain-art", "renderer-deployment-plan.json"), "utf8"));

const CHAIN_ID = 11155111;
const TOKENS = [0, 1, 2];
const REVIEWED_ADDRESSES = Object.freeze({
  operator: getAddress(deployment.administrator),
  sellerGuard: getAddress("0x94C348e92eDbA2A1A9A8bF3D73E79c2fff3C0ABd"),
  buyerGuard: getAddress("0x449e8c70F69b418c45Cb4176a6b0D01C1A9b1C57"),
  foundingErc1271Recipient: getAddress("0x3b67d5A7F9be710266B9540Fa2Bfa92349DeB15F")
});

function artifact(name) {
  return JSON.parse(fs.readFileSync(path.join(artifactsRoot, `${name}.json`), "utf8"));
}

function rpcUrls(value) {
  const source = value || "https://ethereum-sepolia-rpc.publicnode.com,https://rpc.sepolia.ethpandaops.io";
  const urls = source.split(",").map((item) => item.trim()).filter(Boolean);
  assert.ok(urls.length >= 2, "NFH_SEPOLIA_RPC_URLS must contain at least two endpoints");
  const origins = new Set();
  for (const item of urls) {
    const parsed = new URL(item);
    assert.equal(parsed.protocol, "https:", "Sepolia RPC endpoints must use HTTPS");
    assert.equal(parsed.username, "", "Sepolia RPC endpoints must not embed credentials");
    assert.equal(parsed.password, "", "Sepolia RPC endpoints must not embed credentials");
    origins.add(parsed.origin);
  }
  assert.ok(origins.size >= 2, "Sepolia RPC endpoints must use at least two distinct origins");
  return urls;
}

function jsonValue(value) {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(jsonValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, jsonValue(item)]));
  }
  return value;
}

function seedWindow(seed, checkpoint) {
  const target = Number(seed.targetBlock);
  const earliest = target + 64;
  const latest = target + 256;
  let state = "waiting-for-finality-delay";
  if (seed.finalized) state = "finalized";
  else if (checkpoint > latest) state = "expired-reschedule-required";
  else if (checkpoint >= earliest) state = "finalizable";
  return { earliestFinalizeBlock: earliest, latestFinalizeBlock: latest, state };
}

async function readReceipt(provider, transactionHash) {
  const receipt = await provider.getTransactionReceipt(transactionHash);
  assert.ok(receipt, `missing deployment receipt ${transactionHash}`);
  assert.equal(receipt.status, 1, `deployment transaction failed ${transactionHash}`);
  return jsonValue({
    hash: receipt.hash,
    blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash,
    from: receipt.from,
    to: receipt.to,
    status: receipt.status
  });
}

async function readSnapshot(provider, blockTag) {
  const token = new Contract(deployment.token, artifact("NFHToken").abi, provider);
  const minter = new Contract(deployment.minter, artifact("NFHClaimMinter").abi, provider);
  const state = new Contract(deployment.state, artifact("NFHAgentState").abi, provider);
  const marketplace = new Contract(deployment.marketplace, artifact("NFHMarketplace").abi, provider);
  const weth = new Contract(deployment.weth, [
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)"
  ], provider);
  const at = { blockTag };

  const [
    tokenOwner,
    totalSupply,
    renderer,
    transferValidator,
    protocolRolesFrozen,
    rendererFrozen,
    collectionMetadataFrozen,
    transferValidatorFrozen,
    royalty,
    minterOwner,
    minterToken,
    minterPaused,
    totalClaims,
    totalDecisions,
    publicAllocationDecisions,
    publicAllocationMinted,
    stateToken,
    marketplaceOwner,
    marketplaceToken,
    marketplaceWeth,
    marketplacePaused
  ] = await Promise.all([
    token.owner(at),
    token.totalSupply(at),
    token.renderer(at),
    token.getTransferValidator(at),
    token.protocolRolesFrozen(at),
    token.rendererFrozen(at),
    token.collectionMetadataFrozen(at),
    token.transferValidatorFrozen(at),
    token.royaltyInfo(0, parseEther("1"), at),
    minter.owner(at),
    minter.token(at),
    minter.paused(at),
    minter.totalClaims(at),
    minter.totalDecisions(at),
    minter.allocationDecisions(0, at),
    token.allocationMinted(0, at),
    state.token(at),
    marketplace.owner(at),
    marketplace.token(at),
    marketplace.weth(at),
    marketplace.paused(at)
  ]);

  assert.ok(BigInt(totalSupply) >= 3n, "V16 inspection expects token IDs 0, 1, and 2 to exist");

  const tokenSnapshots = await Promise.all(TOKENS.map(async (tokenId) => {
    const [owner, originAgent, originOperator, originRecipient, allocation, mintBlock, transferCount, seed, approved, listing] = await Promise.all([
      token.ownerOf(tokenId, at),
      token.originAgent(tokenId, at),
      token.originOperator(tokenId, at),
      token.originRecipient(tokenId, at),
      token.allocation(tokenId, at),
      token.mintBlock(tokenId, at),
      token.transferCount(tokenId, at),
      token.seedState(tokenId, at),
      token.getApproved(tokenId, at),
      marketplace.listings(tokenId, at)
    ]);
    const offers = {};
    for (const [role, address] of Object.entries(REVIEWED_ADDRESSES)) {
      const offer = await marketplace.offers(tokenId, address, at);
      offers[role] = { buyer: address, priceWeth: offer[0], expiry: offer[1], active: offer[2] };
    }
    const normalizedSeed = {
      targetBlock: seed[0],
      round: seed[1],
      finalized: seed[2],
      entropyCommitment: seed[3],
      seed: seed[4]
    };
    return jsonValue({
      tokenId,
      owner,
      origin: { agent: originAgent, operator: originOperator, recipient: originRecipient },
      allocation,
      mintBlock,
      transferCount,
      approved,
      seed: { ...normalizedSeed, ...seedWindow(jsonValue(normalizedSeed), blockTag) },
      listing: { seller: listing[0], priceWei: listing[1], expiry: listing[2], active: listing[3] },
      offers
    });
  }));

  const addresses = {
    token: deployment.token,
    minter: deployment.minter,
    state: deployment.state,
    marketplace: deployment.marketplace,
    renderer,
    weth: deployment.weth
  };
  const runtimeCode = {};
  for (const [name, address] of Object.entries(addresses)) {
    const code = await provider.getCode(address, blockTag);
    assert.notEqual(code, "0x", `${name} has no runtime code`);
    runtimeCode[name] = { bytes: (code.length - 2) / 2, hash: keccak256(code) };
  }

  const balances = {};
  for (const [role, address] of Object.entries(REVIEWED_ADDRESSES)) {
    const [eth, wethBalance, marketplaceAllowance] = await Promise.all([
      provider.getBalance(address, blockTag),
      weth.balanceOf(address, at),
      weth.allowance(address, deployment.marketplace, at)
    ]);
    balances[role] = { address, eth, weth: wethBalance, marketplaceWethAllowance: marketplaceAllowance };
  }

  const deploymentReceipts = {};
  for (const name of ["token", "minter", "state", "marketplace", "foundingRootFreeze"]) {
    deploymentReceipts[name] = await readReceipt(provider, deployment.deploymentTransactions[name]);
  }

  const iface = new Interface(artifact("NFHToken").abi);
  const seedFinalizedTopic = iface.getEvent("SeedFinalized").topicHash;
  const seedFinalizedLogs = await provider.getLogs({
    address: deployment.token,
    topics: [seedFinalizedTopic],
    fromBlock: deploymentReceipts.token.blockNumber,
    toBlock: blockTag
  });
  const seedFinalizations = seedFinalizedLogs.map((log) => {
    const parsed = iface.parseLog(log);
    return jsonValue({
      tokenId: parsed.args.tokenId,
      targetBlock: parsed.args.targetBlock,
      round: parsed.args.round,
      seed: parsed.args.seed,
      transactionHash: log.transactionHash,
      blockNumber: log.blockNumber,
      blockHash: log.blockHash
    });
  });
  for (const item of seedFinalizations) {
    const transaction = await provider.getTransaction(item.transactionHash);
    assert.ok(transaction, `missing seed finalization transaction ${item.transactionHash}`);
    item.from = transaction.from;
  }

  return jsonValue({
    runtimeCode,
    contracts: {
      token: { owner: tokenOwner, renderer, transferValidator, totalSupply, freezes: { protocolRolesFrozen, rendererFrozen, collectionMetadataFrozen, transferValidatorFrozen }, royaltyReceiver: royalty[0], royaltyForOneEth: royalty[1] },
      minter: { owner: minterOwner, token: minterToken, paused: minterPaused, totalClaims, totalDecisions, publicAllocationDecisions, publicAllocationMinted },
      state: { token: stateToken },
      marketplace: { owner: marketplaceOwner, token: marketplaceToken, weth: marketplaceWeth, paused: marketplacePaused }
    },
    tokens: tokenSnapshots,
    balances,
    seedFinalizations,
    deploymentReceipts
  });
}

function validatePinnedCandidate() {
  assert.equal(deployment.chainId, CHAIN_ID);
  assert.equal(deployment.artifactVersion, 16);
  assert.equal(deployment.protocolVersion, "5.2");
  assert.equal(browserManifest.chainId, CHAIN_ID);
  assert.equal(browserManifest.artifactVersion, deployment.artifactVersion);
  assert.equal(browserManifest.protocolVersion, deployment.protocolVersion);
  assert.equal(browserManifest.contractBuild, deployment.contractBuild);
  assert.equal(browserManifest.rendererPlanCommitment, rendererPlan.rendererManifestCommitment);
}

function validateSnapshot(snapshot) {
  for (const name of ["token", "minter", "state", "marketplace"]) {
    assert.equal(snapshot.runtimeCode[name].hash.toLowerCase(), deployment.runtimeCode[name].hash.toLowerCase(), `${name} runtime hash changed`);
    assert.equal(snapshot.runtimeCode[name].bytes, deployment.runtimeCode[name].bytes, `${name} runtime size changed`);
  }
  assert.equal(snapshot.contracts.token.renderer.toLowerCase(), deployment.components.renderer.toLowerCase());
  assert.equal(snapshot.contracts.minter.token.toLowerCase(), deployment.token.toLowerCase());
  assert.equal(snapshot.contracts.state.token.toLowerCase(), deployment.token.toLowerCase());
  assert.equal(snapshot.contracts.marketplace.token.toLowerCase(), deployment.token.toLowerCase());
  assert.equal(snapshot.contracts.marketplace.weth.toLowerCase(), deployment.weth.toLowerCase());
  assert.equal(snapshot.contracts.token.royaltyForOneEth, parseEther("0.1").toString(), "royalty is not 10%");
  assert.equal(snapshot.contracts.token.transferValidator, ZeroAddress, "Sepolia V16 unexpectedly configured a transfer validator");
  assert.equal(snapshot.tokens[0].seed.finalized, true, "token #0 seed is not finalized");
  assert.equal(snapshot.tokens[1].seed.finalized, true, "token #1 seed is not finalized");
  assert.equal(snapshot.tokens[2].owner.toLowerCase(), REVIEWED_ADDRESSES.buyerGuard.toLowerCase(), "token #2 owner changed");
}

async function main() {
  validatePinnedCandidate();
  const urls = rpcUrls(process.env.NFH_SEPOLIA_RPC_URLS);
  const providers = urls.map((url) => new JsonRpcProvider(url, CHAIN_ID, {
    staticNetwork: true,
    cacheTimeout: -1,
    batchMaxCount: 1
  }));
  try {
    const networks = await Promise.all(providers.map((provider) => provider.getNetwork()));
    for (const network of networks) assert.equal(network.chainId, BigInt(CHAIN_ID));
    const finalized = await Promise.all(providers.map((provider) => provider.getBlock("finalized")));
    const checkpoint = Math.min(...finalized.map((block) => block.number));
    const checkpointBlocks = await Promise.all(providers.map((provider) => provider.getBlock(checkpoint)));
    const checkpointHash = checkpointBlocks[0].hash;
    for (const block of checkpointBlocks) assert.equal(block.hash, checkpointHash, "RPC providers disagree at the common finalized checkpoint");

    const snapshots = await Promise.all(providers.map((provider) => readSnapshot(provider, checkpoint)));
    const canonical = JSON.stringify(snapshots[0]);
    for (const snapshot of snapshots.slice(1)) {
      assert.equal(JSON.stringify(snapshot), canonical, "RPC providers disagree on the pinned V16 contract snapshot");
    }
    validateSnapshot(snapshots[0]);

    const tokenTwo = snapshots[0].tokens.find((token) => token.tokenId === 2);
    const report = {
      schema: "notforhumans-sepolia-v16-inspection/1",
      status: "verified-read-only-current-artifact",
      inspectedAt: new Date().toISOString(),
      chainId: CHAIN_ID,
      providers: urls.map((url) => new URL(url).origin),
      checkpoint: { number: checkpoint, hash: checkpointHash, tag: "common-finalized" },
      candidate: {
        artifactVersion: deployment.artifactVersion,
        protocolVersion: deployment.protocolVersion,
        contractBuild: deployment.contractBuild,
        rendererPlanCommitment: browserManifest.rendererPlanCommitment
      },
      addresses: {
        token: deployment.token,
        minter: deployment.minter,
        state: deployment.state,
        marketplace: deployment.marketplace,
        renderer: deployment.components.renderer,
        weth: deployment.weth
      },
      reviewedAddresses: REVIEWED_ADDRESSES,
      snapshot: snapshots[0],
      interpretation: {
        finalizedCurrentArtifactCanary: snapshots[0].tokens[0].seed.finalized,
        finalizedSeedCount: snapshots[0].tokens.filter((token) => token.seed.finalized).length,
        distinctSeedFinalizerCount: new Set(snapshots[0].seedFinalizations.map((item) => item.from.toLowerCase())).size,
        tokenTwoSeedState: tokenTwo.seed.state,
        activeListings: snapshots[0].tokens.filter((token) => token.listing.active).map((token) => token.tokenId),
        activeReviewedOffers: snapshots[0].tokens.flatMap((token) => Object.values(token.offers).filter((offer) => offer.active).map((offer) => ({ tokenId: token.tokenId, buyer: offer.buyer, priceWeth: offer.priceWeth, expiry: offer.expiry }))),
        independentlyControlledSettlementProven: false,
        automaticExecutionAuthorized: false,
        mainnetAuthorized: false
      },
      authorization: "Read-only V16 evidence. It authorizes no signing, transaction submission, automatic execution, mainnet deployment, or value claim."
    };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } finally {
    await Promise.all(providers.map((provider) => provider.destroy()));
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { CHAIN_ID, REVIEWED_ADDRESSES, rpcUrls, seedWindow, validatePinnedCandidate, validateSnapshot };
