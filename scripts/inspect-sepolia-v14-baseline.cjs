const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Contract, JsonRpcProvider, ZeroAddress, keccak256, parseEther } = require("ethers");

const solidityRoot = path.resolve(__dirname, "..");
const projectRoot = path.resolve(solidityRoot, "../..");
const consoleRoot = path.join(projectRoot, "03-PRODUCTION", "local-sepolia-console");
const canary = JSON.parse(fs.readFileSync(path.join(consoleRoot, "current-canary.json"), "utf8"));
const marketConfig = JSON.parse(fs.readFileSync(path.join(projectRoot, "06-MCP", "server", "market.json"), "utf8"));
const originConfig = JSON.parse(fs.readFileSync(path.join(projectRoot, "09-ORIGIN-STREAM", "config", "sepolia.json"), "utf8"));
const market = marketConfig.internalMarketplace;

function artifact(name) {
  return JSON.parse(fs.readFileSync(path.join(consoleRoot, "artifacts", `${name}.json`), "utf8"));
}

function rpcUrls(value) {
  const source = value || "https://ethereum-sepolia-rpc.publicnode.com,https://rpc.sepolia.ethpandaops.io";
  const urls = source.split(",").map((item) => item.trim()).filter(Boolean);
  assert.ok(urls.length >= 2, "NFH_SEPOLIA_RPC_URLS must contain at least two endpoints");
  const origins = new Set();
  for (const item of urls) {
    const parsed = new URL(item);
    assert.equal(parsed.protocol, "https:", "Sepolia RPC endpoints must use HTTPS");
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

async function readSnapshot(provider, blockTag) {
  const token = new Contract(canary.token, artifact("NFHToken").abi, provider);
  const minter = new Contract(canary.minter, artifact("NFHClaimMinter").abi, provider);
  const state = new Contract(canary.state, artifact("NFHAgentState").abi, provider);
  const marketplace = new Contract(canary.marketplace, artifact("NFHMarketplace").abi, provider);
  const at = { blockTag };
  const [
    tokenOwner,
    tokenZeroOwner,
    totalSupply,
    transferCount,
    transferValidator,
    protocolRolesFrozen,
    rendererFrozen,
    collectionMetadataFrozen,
    transferValidatorFrozen,
    royalty,
    tokenApproval,
    marketApproval,
    minterOwner,
    minterToken,
    totalClaims,
    totalDecisions,
    stateToken,
    marketplaceOwner,
    marketplaceToken,
    marketplaceWeth,
    listing,
    buyerOffer
  ] = await Promise.all([
    token.owner(at),
    token.ownerOf(0, at),
    token.totalSupply(at),
    token.transferCount(0, at),
    token.getTransferValidator(at),
    token.protocolRolesFrozen(at),
    token.rendererFrozen(at),
    token.collectionMetadataFrozen(at),
    token.transferValidatorFrozen(at),
    token.royaltyInfo(0, parseEther("1"), at),
    token.getApproved(0, at),
    token.isApprovedForAll(market.tokenOwner, canary.marketplace, at),
    minter.owner(at),
    minter.token(at),
    minter.totalClaims(at),
    minter.totalDecisions(at),
    state.token(at),
    marketplace.owner(at),
    marketplace.token(at),
    marketplace.weth(at),
    marketplace.listings(0, at),
    marketplace.offers(0, market.buyerAgent, at)
  ]);

  const addresses = {
    token: canary.token,
    minter: canary.minter,
    state: canary.state,
    marketplace: canary.marketplace,
    weth: market.wethContract
  };
  const codeHashes = {};
  for (const [name, address] of Object.entries(addresses)) {
    const code = await provider.getCode(address, blockTag);
    assert.notEqual(code, "0x", `${name} has no runtime code`);
    codeHashes[name] = keccak256(code);
  }

  const bootstrap = await provider.getTransactionReceipt(market.bootstrapTransaction);
  assert.ok(bootstrap, "market bootstrap transaction is missing");

  return jsonValue({
    codeHashes,
    token: {
      owner: tokenOwner,
      tokenZeroOwner,
      totalSupply,
      transferCount,
      transferValidator,
      freezes: { protocolRolesFrozen, rendererFrozen, collectionMetadataFrozen, transferValidatorFrozen },
      royaltyReceiver: royalty[0],
      royaltyForOneEth: royalty[1],
      tokenApproval,
      marketApproval
    },
    minter: { owner: minterOwner, token: minterToken, totalClaims, totalDecisions },
    state: { token: stateToken },
    marketplace: {
      owner: marketplaceOwner,
      token: marketplaceToken,
      weth: marketplaceWeth,
      listing: { seller: listing[0], priceWei: listing[1], expiry: listing[2], active: listing[3] },
      buyerOffer: { priceWeth: buyerOffer[0], expiry: buyerOffer[1], active: buyerOffer[2] }
    },
    bootstrap: {
      hash: bootstrap.hash,
      status: bootstrap.status,
      blockNumber: bootstrap.blockNumber,
      blockHash: bootstrap.blockHash,
      from: bootstrap.from,
      to: bootstrap.to
    }
  });
}

async function main() {
  assert.equal(canary.artifactVersion, 14, "baseline must remain the historical artifact-v14 deployment");
  assert.equal(market.artifactVersion, 14, "market baseline must remain artifact v14");
  assert.equal(canary.marketplace.toLowerCase(), market.marketplaceContract.toLowerCase());
  assert.equal(canary.token.toLowerCase(), market.collectionContract.toLowerCase());

  const urls = rpcUrls(process.env.NFH_SEPOLIA_RPC_URLS);
  const providers = urls.map((url) => new JsonRpcProvider(url, 11155111, {
    staticNetwork: true,
    cacheTimeout: -1,
    batchMaxCount: 1
  }));
  try {
    const networks = await Promise.all(providers.map((provider) => provider.getNetwork()));
    for (const network of networks) assert.equal(network.chainId, 11155111n);
    const finalized = await Promise.all(providers.map((provider) => provider.getBlock("finalized")));
    const checkpoint = Math.min(...finalized.map((block) => block.number));
    const checkpointBlocks = await Promise.all(providers.map((provider) => provider.getBlock(checkpoint)));
    const checkpointHash = checkpointBlocks[0].hash;
    for (const block of checkpointBlocks) assert.equal(block.hash, checkpointHash, "RPC providers disagree at the common finalized checkpoint");

    const snapshots = await Promise.all(providers.map((provider) => readSnapshot(provider, checkpoint)));
    const canonical = JSON.stringify(snapshots[0]);
    for (const snapshot of snapshots.slice(1)) {
      assert.equal(JSON.stringify(snapshot), canonical, "RPC providers disagree on the pinned Sepolia contract snapshot");
    }
    const snapshot = snapshots[0];
    for (const name of ["token", "minter", "state"]) {
      assert.equal(snapshot.codeHashes[name].toLowerCase(), originConfig.runtimeCodeHashes[name].toLowerCase(), `${name} runtime hash changed`);
    }
    assert.equal(snapshot.minter.token.toLowerCase(), canary.token.toLowerCase());
    assert.equal(snapshot.state.token.toLowerCase(), canary.token.toLowerCase());
    assert.equal(snapshot.marketplace.token.toLowerCase(), canary.token.toLowerCase());
    assert.equal(snapshot.marketplace.weth.toLowerCase(), market.wethContract.toLowerCase());
    assert.equal(snapshot.bootstrap.status, 1, "bootstrap transfer failed");
    assert.equal(snapshot.bootstrap.to.toLowerCase(), canary.token.toLowerCase(), "bootstrap transfer targeted another contract");
    assert.ok(BigInt(snapshot.token.transferCount) >= 1n, "token #0 has no transfer history");
    assert.equal(snapshot.token.royaltyForOneEth, parseEther("0.1").toString(), "royalty is not 10%");
    assert.equal(snapshot.token.transferValidator, ZeroAddress, "historical baseline unexpectedly configured a transfer validator");

    const report = {
      schema: "notforhumans-sepolia-baseline-inspection/1",
      status: "verified-read-only-baseline",
      inspectedAt: new Date().toISOString(),
      chainId: 11155111,
      providers: urls.map((url) => new URL(url).origin),
      checkpoint: { number: checkpoint, hash: checkpointHash, tag: "common-finalized" },
      baseline: { artifactVersion: 14, protocolVersion: canary.protocolVersion },
      nextCandidate: { artifactVersion: 15, contractBuild: "v5.2-sepolia-security-remediation-v15-2026-08-08" },
      snapshot,
      interpretation: {
        tokenZeroOwner: snapshot.token.tokenZeroOwner,
        marketplaceSettledToConfiguredBuyer: snapshot.token.tokenZeroOwner.toLowerCase() === market.buyerAgent.toLowerCase(),
        activeListing: snapshot.marketplace.listing.active,
        activeConfiguredBuyerOffer: snapshot.marketplace.buyerOffer.active,
        automaticExecutionAuthorized: false
      }
    };
    const encoded = `${JSON.stringify(report, null, 2)}\n`;
    if (process.env.NFH_SEPOLIA_INSPECTION_OUTPUT) {
      fs.writeFileSync(path.resolve(process.env.NFH_SEPOLIA_INSPECTION_OUTPUT), encoded, { mode: 0o600 });
    }
    process.stdout.write(encoded);
  } finally {
    await Promise.all(providers.map((provider) => provider.destroy()));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
