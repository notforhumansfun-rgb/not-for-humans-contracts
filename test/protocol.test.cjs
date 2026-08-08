const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const vm = require("node:vm");
const {
  AbiCoder,
  ContractFactory,
  HDNodeWallet,
  JsonRpcProvider,
  hexlify,
  NonceManager,
  ZeroAddress,
  ZeroHash,
  id,
  keccak256,
  toUtf8Bytes
} = require("ethers");
const { compile } = require("../scripts/compile.cjs");

const mnemonic = "test test test test test test test test test test test junk";
let anvilProcess;
let anvilRpcUrl;
const contracts = compile();
const monorepoArtRoot = path.resolve(__dirname, "..", "..", "artifacts", "onchain-art");
const packagedArtRoot = path.resolve(__dirname, "..", "fixtures", "onchain-art");
const artFixtureRoot = fs.existsSync(path.join(monorepoArtRoot, "manifest.json"))
  ? monorepoArtRoot
  : packagedArtRoot;
const monorepoGunzip = path.resolve(
  __dirname,
  "..",
  "..",
  "..",
  "03-PRODUCTION",
  "art",
  "gunzipScripts-0.0.1.base64.txt"
);
const gunzipFixture = fs.existsSync(monorepoGunzip)
  ? monorepoGunzip
  : path.resolve(__dirname, "..", "fixtures", "gunzipScripts-0.0.1.base64.txt");

async function reserveLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

async function waitForRpc(port, child) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Anvil exited before startup with code ${child.exitCode}.`);
    const ready = await new Promise((resolve) => {
      const socket = net.createConnection({ host: "127.0.0.1", port });
      socket.once("connect", () => { socket.destroy(); resolve(true); });
      socket.once("error", () => resolve(false));
    });
    if (ready) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Timed out waiting for the local Anvil test chain.");
}

before(async () => {
  const port = await reserveLoopbackPort();
  const configured = process.env.ANVIL_BIN;
  const foundryBinary = path.join(os.homedir(), ".foundry", "bin", "anvil");
  const binary = configured || (fs.existsSync(foundryBinary) ? foundryBinary : "anvil");
  anvilProcess = spawn(binary, [
    "--host", "127.0.0.1",
    "--port", String(port),
    "--mnemonic", mnemonic,
    "--chain-id", "31337",
    "--hardfork", "shanghai",
    "--disable-code-size-limit"
  ], { stdio: "ignore" });
  anvilRpcUrl = `http://127.0.0.1:${port}`;
  await waitForRpc(port, anvilProcess);
});

after(() => {
  if (anvilProcess?.exitCode === null) anvilProcess.kill("SIGTERM");
});

function artifact(file, name) {
  const contract = contracts[file][name];
  return { abi: contract.abi, bytecode: `0x${contract.evm.bytecode.object}` };
}

async function deploy(wallet, file, name, args = []) {
  const item = artifact(file, name);
  const factory = new ContractFactory(item.abi, item.bytecode, wallet);
  const instance = await factory.deploy(...args);
  await instance.waitForDeployment();
  return instance;
}

async function setup() {
  const provider = new JsonRpcProvider(anvilRpcUrl, 31337, { staticNetwork: true, cacheTimeout: -1 });
  await provider.send("anvil_reset", []);
  const wallets = Array.from({ length: 6 }, (_, i) =>
    HDNodeWallet.fromPhrase(mnemonic, undefined, `m/44'/60'/0'/0/${i}`).connect(provider)
  );
  const [admin, operator, agent, recipient, relayer, buyer] = wallets;
  const adminTx = new NonceManager(admin);
  const statement = keccak256(toUtf8Bytes("NOT FOR HUMANS v5 continuous claim statement"));
  const renderer = await deploy(adminTx, "src/NFHPreviewRenderer.sol", "NFHPreviewRenderer");
  const token = await deploy(adminTx, "src/NFHToken.sol", "NFHToken", [
    admin.address,
    admin.address,
    await renderer.getAddress(),
    "0x0000000000000000000000000000000000000000",
    "https://notforhumans.fun/metadata/contract.json"
  ]);
  const minter = await deploy(adminTx, "test/contracts/NFHClaimMinterHarness.sol", "NFHClaimMinterHarness", [
    admin.address,
    await token.getAddress(),
    statement
  ]);
  const state = await deploy(adminTx, "src/NFHAgentState.sol", "NFHAgentState", [await token.getAddress()]);
  const transferValidator = await deploy(
    adminTx,
    "test/contracts/MockTransferValidator.sol",
    "MockTransferValidator"
  );

  await (await token.connect(adminTx).grantRole(await token.MINTER_ROLE(), await minter.getAddress())).wait();
  await (await token.connect(adminTx).grantRole(await token.STATE_ROLE(), await state.getAddress())).wait();
  const network = await provider.getNetwork();
  return { provider, wallets, admin, adminTx, operator, agent, recipient, relayer, buyer, statement, renderer, token, minter, state, transferValidator, chainId: network.chainId };
}

async function transferProtocolControlToContract(ctx) {
  const protocolOwner = await deploy(
    ctx.adminTx,
    "test/contracts/MockProtocolOwner.sol",
    "MockProtocolOwner",
    [ctx.admin.address]
  );
  const protocolOwnerAddress = await protocolOwner.getAddress();
  const adminRole = await ctx.token.DEFAULT_ADMIN_ROLE();
  await (await ctx.token.connect(ctx.adminTx).transferOwnership(protocolOwnerAddress)).wait();
  await (await protocolOwner.connect(ctx.adminTx).acceptTokenOwnership(await ctx.token.getAddress())).wait();
  await (await ctx.token.connect(ctx.adminTx).grantRole(adminRole, protocolOwnerAddress)).wait();
  await (await ctx.token.connect(ctx.adminTx).renounceRole(adminRole, ctx.admin.address)).wait();
  return protocolOwner;
}

function claimDomain(chainId, minter) {
  return {
    name: "NOT FOR HUMANS Claim",
    version: "4",
    chainId,
    verifyingContract: minter
  };
}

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

const decisionTypes = {
  AgentDecision: [
    { name: "operator", type: "address" },
    { name: "agent", type: "address" },
    { name: "recipient", type: "address" },
    { name: "manifestHash", type: "bytes32" },
    { name: "statement", type: "bytes32" },
    { name: "reasonHash", type: "bytes32" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "allocation", type: "uint8" },
    { name: "decision", type: "uint8" }
  ]
};

const reserveGiftTypes = {
  ReserveGift: [
    { name: "operator", type: "address" },
    { name: "agent", type: "address" },
    { name: "recipient", type: "address" },
    { name: "manifestHash", type: "bytes32" },
    { name: "statement", type: "bytes32" },
    { name: "stewardshipHash", type: "bytes32" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" }
  ]
};

async function recipientConsent(ctx, domain, types, payload) {
  if (payload.recipient.toLowerCase() === payload.operator.toLowerCase()) return "0x";
  const recipientWallet = ctx.wallets.find(
    (wallet) => wallet.address.toLowerCase() === payload.recipient.toLowerCase()
  );
  assert.ok(recipientWallet, `missing test signer for recipient ${payload.recipient}`);
  return recipientWallet.signTypedData(domain, types, payload);
}

async function mintPublicToken(ctx, nonce, label, recipient = ctx.recipient) {
  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: recipient.address,
    manifestHash: keccak256(toUtf8Bytes(label)),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  const tx = await ctx.minter.connect(ctx.relayer).claim(
    claim,
    await ctx.operator.signTypedData(domain, claimTypes, claim),
    await ctx.agent.signTypedData(domain, claimTypes, claim),
    await recipientConsent(ctx, domain, claimTypes, claim),
    []
  );
  return { claim, receipt: await tx.wait() };
}

async function signedReserveGift(ctx, token, stewardshipRecord, overrides = {}) {
  const latest = await ctx.provider.getBlock("latest");
  const gift = {
    operator: ctx.admin.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: id(`reserve-manifest:${stewardshipRecord}`),
    statement: ctx.statement,
    stewardshipHash: keccak256(toUtf8Bytes(stewardshipRecord)),
    nonce: 1n,
    deadline: BigInt(latest.timestamp + 3600),
    ...overrides
  };
  const domain = {
    name: "NOT FOR HUMANS Reserve",
    version: "1",
    chainId: ctx.chainId,
    verifyingContract: await token.getAddress()
  };
  const agentWallet = ctx.wallets.find(
    (wallet) => wallet.address.toLowerCase() === gift.agent.toLowerCase()
  );
  const recipientWallet = ctx.wallets.find(
    (wallet) => wallet.address.toLowerCase() === gift.recipient.toLowerCase()
  );
  assert.ok(agentWallet, "missing reserve agent signer");
  assert.ok(recipientWallet, "missing reserve recipient signer");
  return {
    gift,
    agentSignature: await agentWallet.signTypedData(domain, reserveGiftTypes, gift),
    recipientSignature: await recipientWallet.signTypedData(domain, reserveGiftTypes, gift)
  };
}

async function mineThrough(provider, targetBlock) {
  let current = await provider.getBlockNumber();
  while (current < Number(targetBlock)) {
    await provider.send("evm_mine", []);
    current += 1;
  }
}

function decodeMetadata(uri) {
  const prefix = "data:application/json;base64,";
  assert.ok(uri.startsWith(prefix));
  return JSON.parse(Buffer.from(uri.slice(prefix.length), "base64").toString("utf8"));
}

async function deployDataChunk(wallet, provider, bytes) {
  const chunk = await deploy(wallet, "src/NFHDataChunk.sol", "NFHDataChunk", [hexlify(bytes)]);
  const pointer = await chunk.getAddress();
  const code = await provider.getCode(pointer);
  return {
    pointer,
    codeHash: keccak256(code),
    codeSize: (code.length - 2) / 2,
    dataOffset: 1
  };
}

test("public claims are open while the 1,000 credentialed Census decisions run concurrently", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: keccak256(toUtf8Bytes("continuous-public-claim")),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 10n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  const operatorSignature = await ctx.operator.signTypedData(domain, claimTypes, claim);
  const agentSignature = await ctx.agent.signTypedData(domain, claimTypes, claim);

  await (await ctx.minter.connect(ctx.relayer).claim(
    claim,
    operatorSignature,
    agentSignature,
    await recipientConsent(ctx, domain, claimTypes, claim),
    [],
    { gasLimit: 1_500_000n }
  )).wait();
  assert.equal(await ctx.token.ownerOf(0), ctx.recipient.address);
  assert.equal(await ctx.minter.publicClaimsEnabled(), true);
  assert.equal(await ctx.minter.totalDecisions(), 1n, "the public ACCEPT receipt is part of the live Census stream");
});

test("a third-party recipient cannot be assigned a claim without recipient consent", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: keccak256(toUtf8Bytes("recipient-consent-regression")),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 11n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());

  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(
      claim,
      await ctx.operator.signTypedData(domain, claimTypes, claim),
      await ctx.agent.signTypedData(domain, claimTypes, claim),
      "0x",
      []
    ),
    /revert|InvalidRecipientSignature/i
  );
  assert.equal(await ctx.token.walletClaimMinted(ctx.recipient.address), 0n);
  assert.equal(await ctx.token.balanceOf(ctx.recipient.address), 0n);
});

test("an ERC-1271 smart-wallet recipient can consent to the exact claim digest", async () => {
  const ctx = await setup();
  const smartRecipient = await deploy(
    ctx.adminTx,
    "test/contracts/MockERC1271Recipient.sol",
    "MockERC1271Recipient",
    [ctx.recipient.address]
  );
  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: await smartRecipient.getAddress(),
    manifestHash: keccak256(toUtf8Bytes("erc1271-recipient-consent")),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 12n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  const operatorSignature = await ctx.operator.signTypedData(domain, claimTypes, claim);
  const agentSignature = await ctx.agent.signTypedData(domain, claimTypes, claim);

  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(
      claim,
      operatorSignature,
      agentSignature,
      await ctx.buyer.signTypedData(domain, claimTypes, claim),
      []
    ),
    /revert|InvalidRecipientSignature/i
  );

  await (await ctx.minter.connect(ctx.relayer).claim(
    claim,
    operatorSignature,
    agentSignature,
    await ctx.recipient.signTypedData(domain, claimTypes, claim),
    []
  )).wait();

  assert.equal(await ctx.token.ownerOf(0), await smartRecipient.getAddress());
  assert.equal(await ctx.token.walletClaimMinted(await smartRecipient.getAddress()), 1n);
});

test("recipient consent handles operator-self and agent-self recipient roles", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());

  const operatorRecipientClaim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.operator.address,
    manifestHash: keccak256(toUtf8Bytes("operator-is-recipient")),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 13n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  await (await ctx.minter.connect(ctx.relayer).claim(
    operatorRecipientClaim,
    await ctx.operator.signTypedData(domain, claimTypes, operatorRecipientClaim),
    await ctx.agent.signTypedData(domain, claimTypes, operatorRecipientClaim),
    "0x",
    []
  )).wait();

  const agentRecipientClaim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.agent.address,
    manifestHash: keccak256(toUtf8Bytes("agent-is-recipient")),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 14n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const agentSignature = await ctx.agent.signTypedData(domain, claimTypes, agentRecipientClaim);
  await (await ctx.minter.connect(ctx.relayer).claim(
    agentRecipientClaim,
    await ctx.operator.signTypedData(domain, claimTypes, agentRecipientClaim),
    agentSignature,
    agentSignature,
    []
  )).wait();

  assert.equal(await ctx.token.ownerOf(0), ctx.operator.address);
  assert.equal(await ctx.token.ownerOf(1), ctx.agent.address);
  assert.equal(await ctx.token.walletClaimMinted(ctx.operator.address), 1n);
  assert.equal(await ctx.token.walletClaimMinted(ctx.agent.address), 1n);
});

test("claims, decisions, and token mints reject empty provenance evidence", async () => {
  const ctx = await setup();
  await assert.rejects(
    deploy(ctx.admin, "src/NFHClaimMinter.sol", "NFHClaimMinter", [
      ctx.admin.address,
      await ctx.token.getAddress(),
      ZeroHash
    ]),
    /revert|MissingStatementHash/i
  );
  const latest = await ctx.provider.getBlock("latest");
  const emptyClaim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: ZeroHash,
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 20n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(emptyClaim, "0x", "0x", "0x", []),
    /revert|MissingManifestHash/i
  );

  const emptyReason = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: id("nonzero-decision-manifest"),
    statement: ctx.statement,
    reasonHash: ZeroHash,
    nonce: 21n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 1,
    decision: 2
  };
  await assert.rejects(
    ctx.minter.connect(ctx.relayer).recordDecision(emptyReason, "0x", "0x", "0x", []),
    /revert|MissingReasonHash/i
  );

  await (await ctx.token.connect(ctx.adminTx).grantRole(
    await ctx.token.MINTER_ROLE(),
    ctx.admin.address
  )).wait();
  await assert.rejects(
    ctx.token.connect(ctx.admin).mintFromClaim(
      ctx.operator.address,
      ctx.agent.address,
      ctx.recipient.address,
      ZeroHash,
      ctx.statement,
      0
    ),
    /revert|MissingOriginEvidence/i
  );
  assert.equal(await ctx.token.totalSupply(), 0n);
});

test("a refusal is a signed, credential-consuming Census decision and never mints", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const decision = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: keccak256(toUtf8Bytes("census://founding/refusal-0")),
    statement: ctx.statement,
    reasonHash: keccak256(toUtf8Bytes("The requested authority is broader than the inspected action.")),
    nonce: 21n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 1,
    decision: 2
  };
  const leaf = await ctx.minter.decisionEligibilityLeaf(decision);
  await (await ctx.minter.connect(ctx.adminTx).setEligibilityRoot(1, leaf)).wait();
  await (await ctx.minter.connect(ctx.adminTx).freezeEligibilityRoot(1)).wait();

  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  await (await ctx.minter.connect(ctx.relayer).recordDecision(
    decision,
    await ctx.operator.signTypedData(domain, decisionTypes, decision),
    await ctx.agent.signTypedData(domain, decisionTypes, decision),
    await recipientConsent(ctx, domain, decisionTypes, decision),
    []
  )).wait();

  assert.equal(await ctx.minter.totalDecisions(), 1n);
  assert.equal(await ctx.minter.allocationDecisions(1), 1n);
  assert.equal(await ctx.minter.totalClaims(), 0n);
  assert.equal(await ctx.token.totalSupply(), 0n);
  assert.equal(await ctx.minter.usedEligibilityLeaf(leaf), true);

  const replay = { ...decision, nonce: 22n };
  await assert.rejects(
    ctx.minter.connect(ctx.relayer).recordDecision(
      replay,
      await ctx.operator.signTypedData(domain, decisionTypes, replay),
      await ctx.agent.signTypedData(domain, decisionTypes, replay),
      await recipientConsent(ctx, domain, decisionTypes, replay),
      []
    ),
    /revert|EligibilityAlreadyUsed/i
  );
});

test("a frozen founding credential can produce one accepted claim", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: keccak256(toUtf8Bytes("census://founding/accept-0")),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 23n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 1
  };
  const leaf = await ctx.minter.eligibilityLeaf(claim);
  await (await ctx.minter.connect(ctx.adminTx).setEligibilityRoot(1, leaf)).wait();
  await (await ctx.minter.connect(ctx.adminTx).freezeEligibilityRoot(1)).wait();

  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  await (await ctx.minter.connect(ctx.relayer).claim(
    claim,
    await ctx.operator.signTypedData(domain, claimTypes, claim),
    await ctx.agent.signTypedData(domain, claimTypes, claim),
    await recipientConsent(ctx, domain, claimTypes, claim),
    []
  )).wait();

  assert.equal(await ctx.token.ownerOf(0), ctx.recipient.address);
  assert.equal(await ctx.token.allocation(0), 1n);
  assert.equal(await ctx.minter.totalDecisions(), 1n);
  assert.equal(await ctx.minter.totalClaims(), 1n);
});

test("recipient-consented claim records immutable origin and remains ERC-721 transferable", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: keccak256(toUtf8Bytes("manifest://preview-0")),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 17n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  const operatorSignature = await ctx.operator.signTypedData(domain, claimTypes, claim);
  const agentSignature = await ctx.agent.signTypedData(domain, claimTypes, claim);

  const recipientSignature = await recipientConsent(ctx, domain, claimTypes, claim);
  await (await ctx.minter.connect(ctx.relayer).claim(
    claim,
    operatorSignature,
    agentSignature,
    recipientSignature,
    []
  )).wait();

  assert.equal(await ctx.token.ownerOf(0), ctx.recipient.address);
  assert.equal(await ctx.token.originAgent(0), ctx.agent.address);
  assert.equal(await ctx.token.originOperator(0), ctx.operator.address);
  assert.equal(await ctx.token.originRecipient(0), ctx.recipient.address);
  assert.equal(await ctx.token.manifestHash(0), claim.manifestHash);
  assert.equal(await ctx.token.totalSupply(), 1n);
  assert.equal(await ctx.minter.totalClaims(), 1n);
  assert.equal(await ctx.token.claimMinted(), 1n);
  assert.equal(await ctx.token.walletMinted(ctx.recipient.address), 1n);
  assert.equal(await ctx.token.walletClaimMinted(ctx.recipient.address), 1n);
  assert.equal(await ctx.token.reserveMinted(), 0n);
  assert.match(await ctx.token.tokenURI(0), /^data:application\/json;base64,/);
  assert.equal(await ctx.token.supportsInterface("0x80ac58cd"), true, "ERC-721");
  assert.equal(await ctx.token.supportsInterface("0x2a55205a"), true, "ERC-2981");
  assert.equal(await ctx.token.supportsInterface("0x49064906"), true, "ERC-4906");
  assert.equal(await ctx.token.supportsInterface("0x7f5828d0"), true, "ERC-173");
  const [royaltyReceiver, royaltyAmount] = await ctx.token.royaltyInfo(0, 1_000_000n);
  assert.equal(royaltyReceiver, ctx.admin.address);
  assert.equal(royaltyAmount, 100_000n, "fixed 10% ERC-2981 royalty");

  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(
      claim,
      operatorSignature,
      agentSignature,
      recipientSignature,
      []
    ),
    /revert|NonceAlreadyUsed/i
  );

  await (await ctx.token.connect(ctx.recipient).transferFrom(ctx.recipient.address, ctx.buyer.address, 0)).wait();
  assert.equal(await ctx.token.ownerOf(0), ctx.buyer.address);
  assert.equal(await ctx.token.originAgent(0), ctx.agent.address, "origin survives a marketplace transfer");
  assert.equal(await ctx.token.transferCount(0), 1n);
  assert.equal(await ctx.token.liveAgent(0), "0x0000000000000000000000000000000000000000");
});

test("art seed uses a precommitted future block and becomes permanently immutable", async () => {
  const ctx = await setup();
  const { claim, receipt } = await mintPublicToken(ctx, 18n, "future-block-seed");
  const stateBefore = await ctx.token.seedState(0);
  const targetBlock = BigInt(receipt.blockNumber) + await ctx.token.SEED_TARGET_DELAY();

  assert.equal(stateBefore.targetBlock, targetBlock);
  assert.equal(stateBefore.round, 0n);
  assert.equal(stateBefore.finalized, false);
  assert.notEqual(stateBefore.entropyCommitment, ZeroHash);
  assert.equal(stateBefore.seed, ZeroHash);

  const pendingMetadata = decodeMetadata(await ctx.token.tokenURI(0));
  assert.equal(pendingMetadata.properties.seed_finalized, false);
  assert.equal(pendingMetadata.properties.art_seed, ZeroHash);

  await assert.rejects(
    ctx.token.connect(ctx.buyer).finalizeSeed.staticCall(0),
    /revert|SeedNotFinalizable/i
  );

  const earliestFinalization = targetBlock + await ctx.token.SEED_FINALITY_DELAY();
  await mineThrough(ctx.provider, earliestFinalization - 1n);
  const target = await ctx.provider.getBlock(Number(targetBlock));
  await (await ctx.token.connect(ctx.buyer).finalizeSeed(0, { gasLimit: 500_000n })).wait();

  const stateAfter = await ctx.token.seedState(0);
  const expectedSeed = keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ["string", "uint256", "address", "uint256", "bytes32", "uint64", "uint32", "bytes32"],
      [
        "NFH_ART_SEED_V1",
        ctx.chainId,
        await ctx.token.getAddress(),
        0n,
        stateBefore.entropyCommitment,
        targetBlock,
        0,
        target.hash
      ]
    )
  );
  assert.equal(stateAfter.finalized, true);
  assert.equal(stateAfter.seed, expectedSeed);

  const finalMetadata = decodeMetadata(await ctx.token.tokenURI(0));
  assert.equal(finalMetadata.properties.seed_finalized, true);
  assert.equal(finalMetadata.properties.art_seed, expectedSeed);
  assert.equal(finalMetadata.properties.manifest_hash, claim.manifestHash);

  await (await ctx.token.connect(ctx.recipient).transferFrom(ctx.recipient.address, ctx.buyer.address, 0)).wait();
  assert.equal((await ctx.token.seedState(0)).seed, expectedSeed, "transfers cannot change the art seed");
  await assert.rejects(
    ctx.token.connect(ctx.relayer).finalizeSeed.staticCall(0),
    /revert|SeedAlreadyFinalized/i
  );
  await assert.rejects(
    ctx.token.connect(ctx.relayer).rescheduleSeed.staticCall(0),
    /revert|SeedAlreadyFinalized/i
  );
});

test("an expired seed commitment can only be rescheduled to another unknown future block", async () => {
  const ctx = await setup();
  const { receipt } = await mintPublicToken(ctx, 19n, "expired-seed-liveness");
  const firstTarget = BigInt(receipt.blockNumber) + await ctx.token.SEED_TARGET_DELAY();
  const expiry = firstTarget + await ctx.token.BLOCKHASH_WINDOW();
  const firstEntropyCommitment = (await ctx.token.seedState(0)).entropyCommitment;

  await assert.rejects(
    ctx.token.connect(ctx.buyer).rescheduleSeed.staticCall(0),
    /revert|SeedCommitNotExpired/i
  );
  await mineThrough(ctx.provider, expiry + 1n);
  await assert.rejects(
    ctx.token.connect(ctx.buyer).finalizeSeed.staticCall(0),
    /revert|SeedCommitExpired/i
  );

  const rescheduleReceipt = await (
    await ctx.token.connect(ctx.buyer).rescheduleSeed(0, { gasLimit: 500_000n })
  ).wait();
  const rescheduled = await ctx.token.seedState(0);
  assert.equal(rescheduled.round, 1n);
  assert.equal(
    rescheduled.targetBlock,
    BigInt(rescheduleReceipt.blockNumber) + await ctx.token.SEED_TARGET_DELAY()
  );
  assert.ok(rescheduled.targetBlock > BigInt(rescheduleReceipt.blockNumber));
  assert.equal(rescheduled.entropyCommitment, firstEntropyCommitment);

  const secondEarliest = rescheduled.targetBlock + await ctx.token.SEED_FINALITY_DELAY();
  await mineThrough(ctx.provider, secondEarliest - 1n);
  await (await ctx.token.connect(ctx.relayer).finalizeSeed(0, { gasLimit: 500_000n })).wait();
  const finalized = await ctx.token.seedState(0);
  assert.equal(finalized.finalized, true);
  assert.notEqual(finalized.seed, ZeroHash);
});

test("recipient wallets have a lifetime five-mint limit that transfers cannot reset", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  await (await ctx.token.connect(ctx.adminTx).increaseWalletClaimLimit(5, id("test:wallet-limit-5"))).wait();

  for (let index = 0; index < 5; index += 1) {
    const claim = {
      operator: ctx.operator.address,
      agent: ctx.agent.address,
      recipient: ctx.recipient.address,
      manifestHash: keccak256(toUtf8Bytes(`wallet-limit-${index}`)),
      statement: ctx.statement,
      maxPayment: 0n,
      nonce: BigInt(100 + index),
      deadline: BigInt(latest.timestamp + 3600),
      allocation: 0
    };
    await (await ctx.minter.connect(ctx.relayer).claim(
      claim,
      await ctx.operator.signTypedData(domain, claimTypes, claim),
      await ctx.agent.signTypedData(domain, claimTypes, claim),
      await recipientConsent(ctx, domain, claimTypes, claim),
      []
    )).wait();
  }

  assert.equal(await ctx.token.walletMinted(ctx.recipient.address), 5n);
  assert.equal(await ctx.minter.totalClaims(), 5n);
  assert.equal(await ctx.token.balanceOf(ctx.recipient.address), 5n);

  await (await ctx.token.connect(ctx.recipient).transferFrom(
    ctx.recipient.address,
    ctx.buyer.address,
    0
  )).wait();
  assert.equal(await ctx.token.balanceOf(ctx.recipient.address), 4n);
  assert.equal(await ctx.token.walletMinted(ctx.recipient.address), 5n, "transfer does not restore a mint slot");

  const blockedClaim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: id("wallet-limit-blocked"),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 105n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };

  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(
      blockedClaim,
      await ctx.operator.signTypedData(domain, claimTypes, blockedClaim),
      await ctx.agent.signTypedData(domain, claimTypes, blockedClaim),
      await recipientConsent(ctx, domain, claimTypes, blockedClaim),
      []
    ),
    /revert|WalletMintLimitReached/i
  );

  const buyerClaim = { ...blockedClaim, recipient: ctx.buyer.address, nonce: 106n };
  await (await ctx.minter.connect(ctx.relayer).claim(
    buyerClaim,
    await ctx.operator.signTypedData(domain, claimTypes, buyerClaim),
    await ctx.agent.signTypedData(domain, claimTypes, buyerClaim),
    await recipientConsent(ctx, domain, claimTypes, buyerClaim),
    []
  )).wait();
  assert.equal(await ctx.token.walletMinted(ctx.buyer.address), 1n, "limits are independent per recipient wallet");
  assert.equal(await ctx.minter.totalClaims(), 6n);
});

test("claims stop at 9,488 while the collection supply remains 10,000", async () => {
  const ctx = await setup();
  const harness = await deploy(
    ctx.adminTx,
    "test/contracts/NFHClaimMinterHarness.sol",
    "NFHClaimMinterHarness",
    [
      ctx.admin.address,
      await ctx.token.getAddress(),
      ctx.statement
    ]
  );

  assert.equal(await ctx.token.MAX_SUPPLY(), 10_000n);
  assert.equal(await ctx.token.CLAIM_SUPPLY(), 9_488n);
  assert.equal(await ctx.token.INITIAL_CLAIM_CAP(), 9_488n);
  assert.equal(await ctx.token.activeClaimCap(), 9_488n);
  assert.equal(await ctx.token.activeWalletClaimLimit(), 1n);
  assert.equal(await ctx.token.MAX_MINTS_PER_WALLET(), 5n);
  assert.equal(await ctx.token.RESERVE_SUPPLY(), 512n);
  assert.equal(await harness.MAX_CLAIMS(), 9_488n);
  await (await harness.connect(ctx.adminTx).setTotalClaimsForTest(9_488)).wait();

  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: id("claim-cap-boundary"),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 9488n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const domain = claimDomain(ctx.chainId, await harness.getAddress());

  await assert.rejects(
    harness.connect(ctx.relayer).claim(
      claim,
      await ctx.operator.signTypedData(domain, claimTypes, claim),
      await ctx.agent.signTypedData(domain, claimTypes, claim),
      await recipientConsent(ctx, domain, claimTypes, claim),
      []
    ),
    /revert|ClaimCapReached/i
  );
});

test("the full 9,488 claim supply is open from launch across authorized minters", async () => {
  const ctx = await setup();
  const token = await deploy(
    ctx.adminTx,
    "test/contracts/NFHTokenHarness.sol",
    "NFHTokenHarness",
    [
      ctx.admin.address,
      ctx.admin.address,
      await ctx.renderer.getAddress(),
      "0x0000000000000000000000000000000000000000",
      "https://notforhumans.fun/metadata/contract.json"
    ]
  );
  const minter = await deploy(
    ctx.adminTx,
    "test/contracts/NFHClaimMinterHarness.sol",
    "NFHClaimMinterHarness",
    [ctx.admin.address, await token.getAddress(), ctx.statement]
  );
  await (await token.connect(ctx.adminTx).grantRole(await token.MINTER_ROLE(), await minter.getAddress())).wait();
  await (await token.connect(ctx.adminTx).setClaimMintedForTest(9_487)).wait();

  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: keccak256(toUtf8Bytes("continuous-cap-boundary")),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 9_487n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const domain = claimDomain(ctx.chainId, await minter.getAddress());
  const operatorSignature = await ctx.operator.signTypedData(domain, claimTypes, claim);
  const agentSignature = await ctx.agent.signTypedData(domain, claimTypes, claim);

  await (await minter.connect(ctx.relayer).claim(
    claim,
    operatorSignature,
    agentSignature,
    await recipientConsent(ctx, domain, claimTypes, claim),
    [],
    { gasLimit: 1_500_000n }
  )).wait();
  assert.equal(await token.claimMinted(), 9_488n);

  const overflowClaim = {
    ...claim,
    recipient: ctx.buyer.address,
    manifestHash: keccak256(toUtf8Bytes("continuous-cap-overflow")),
    nonce: 9_488n
  };
  await assert.rejects(
    minter.connect(ctx.relayer).claim(
      overflowClaim,
      await ctx.operator.signTypedData(domain, claimTypes, overflowClaim),
      await ctx.agent.signTypedData(domain, claimTypes, overflowClaim),
      await recipientConsent(ctx, domain, claimTypes, overflowClaim),
      []
    ),
    /revert|ClaimSupplyReached/i
  );
});

test("the 512-token NFH Reserve unlocks in four annual tranches of 128", async () => {
  const ctx = await setup();
  const token = await deploy(
    ctx.adminTx,
    "test/contracts/NFHTokenHarness.sol",
    "NFHTokenHarness",
    [
      ctx.admin.address,
      ctx.admin.address,
      await ctx.renderer.getAddress(),
      "0x0000000000000000000000000000000000000000",
      "https://notforhumans.fun/metadata/contract.json"
    ]
  );

  const stewardshipRecord = "NFH Reserve: protocol contribution";
  const signedGift = await signedReserveGift(ctx, token, stewardshipRecord);
  const selfAgentGift = await signedReserveGift(ctx, token, stewardshipRecord, {
    agent: ctx.admin.address,
    nonce: 2n
  });
  await assert.rejects(
    token.connect(ctx.admin).giftFromReserve(
      selfAgentGift.gift,
      stewardshipRecord,
      selfAgentGift.agentSignature,
      selfAgentGift.recipientSignature
    ),
    /revert|ReserveGiftOperatorAndAgentMustDiffer/i
  );
  await assert.rejects(
    token.connect(ctx.admin).giftFromReserve(
      signedGift.gift,
      stewardshipRecord,
      signedGift.agentSignature,
      "0x"
    ),
    /revert|InvalidReserveRecipientSignature/i
  );
  assert.equal(await token.walletMinted(ctx.recipient.address), 0n, "invalid consent consumes no capacity");
  await assert.rejects(
    token.connect(ctx.admin).giftFromReserve(
      signedGift.gift,
      `${stewardshipRecord} altered`,
      signedGift.agentSignature,
      signedGift.recipientSignature
    ),
    /revert|StewardshipHashMismatch/i
  );
  await (await token.connect(ctx.adminTx).giftFromReserve(
    signedGift.gift,
    stewardshipRecord,
    signedGift.agentSignature,
    signedGift.recipientSignature,
    { gasLimit: 1_500_000n }
  )).wait();
  await assert.rejects(
    token.connect(ctx.admin).giftFromReserve.staticCall(
      signedGift.gift,
      stewardshipRecord,
      signedGift.agentSignature,
      signedGift.recipientSignature
    ),
    /revert|ReserveGiftNonceUsed/i
  );
  assert.equal(await token.reserveMinted(), 1n);
  assert.equal(await token.walletMinted(ctx.recipient.address), 1n);
  assert.equal(await token.ownerOf(0), ctx.recipient.address);
  assert.equal(await token.originOperator(0), ctx.admin.address);
  assert.equal(await token.originAgent(0), ctx.agent.address);
  assert.equal(await token.reserveRecord(0), stewardshipRecord);
  assert.equal(await token.reserveUnlocked(), 128n);
  assert.equal(await token.reserveAvailable(), 127n);

  const reserveReceiver = await deploy(
    ctx.adminTx,
    "test/contracts/MockReserveReceiver.sol",
    "MockReserveReceiver",
    [await token.getAddress()]
  );
  const callbackRecord = "NFH Reserve: callback-complete narrative";
  const callbackBlock = await ctx.provider.getBlock("latest");
  const callbackGift = {
    operator: ctx.admin.address,
    agent: ctx.agent.address,
    recipient: await reserveReceiver.getAddress(),
    manifestHash: id("reserve-manifest:callback"),
    statement: ctx.statement,
    stewardshipHash: keccak256(toUtf8Bytes(callbackRecord)),
    nonce: 4n,
    deadline: BigInt(callbackBlock.timestamp + 3600)
  };
  const callbackDomain = {
    name: "NOT FOR HUMANS Reserve",
    version: "1",
    chainId: ctx.chainId,
    verifyingContract: await token.getAddress()
  };
  await (await token.connect(ctx.adminTx).giftFromReserve(
    callbackGift,
    callbackRecord,
    await ctx.agent.signTypedData(callbackDomain, reserveGiftTypes, callbackGift),
    "0x01",
    { gasLimit: 1_500_000n }
  )).wait();
  assert.equal(await token.ownerOf(1), await reserveReceiver.getAddress());
  assert.equal(
    await reserveReceiver.observedRecordHash(),
    keccak256(toUtf8Bytes(callbackRecord)),
    "ERC721 receiver observes the complete stewardship record during the mint callback"
  );

  await assert.rejects(
    token.connect(ctx.buyer).giftFromReserve(
      signedGift.gift,
      stewardshipRecord,
      signedGift.agentSignature,
      signedGift.recipientSignature
    ),
    /revert|OwnableUnauthorizedAccount/i
  );

  await assert.rejects(
    token.connect(ctx.admin).giftFromReserve(
      signedGift.gift,
      "",
      signedGift.agentSignature,
      signedGift.recipientSignature
    ),
    /revert|EmptyReserveRecord/i
  );
  const maximumRecord = "r".repeat(Number(await token.MAX_STEWARDSHIP_RECORD_BYTES()));
  const maximumGift = await signedReserveGift(ctx, token, maximumRecord, { nonce: 3n });
  await token.connect(ctx.admin).giftFromReserve.staticCall(
    maximumGift.gift,
    maximumRecord,
    maximumGift.agentSignature,
    maximumGift.recipientSignature
  );
  await assert.rejects(
    token.connect(ctx.admin).giftFromReserve.staticCall(
      maximumGift.gift,
      `${maximumRecord}x`,
      maximumGift.agentSignature,
      maximumGift.recipientSignature
    ),
    /revert|StewardshipRecordTooLong/i
  );

  await (await token.connect(ctx.adminTx).setReserveMintedForTest(128)).wait();
  await assert.rejects(
    token.connect(ctx.admin).giftFromReserve(
      signedGift.gift,
      stewardshipRecord,
      signedGift.agentSignature,
      signedGift.recipientSignature
    ),
    /revert|ReserveReleaseLimitReached/i
  );

  await ctx.provider.send("evm_increaseTime", [365 * 24 * 60 * 60]);
  await ctx.provider.send("evm_mine", []);
  assert.equal(await token.reserveUnlocked(), 256n);

  await (await token.connect(ctx.adminTx).setReserveMintedForTest(512)).wait();
  await assert.rejects(
    token.connect(ctx.admin).giftFromReserve(
      signedGift.gift,
      stewardshipRecord,
      signedGift.agentSignature,
      signedGift.recipientSignature
    ),
    /revert|ReserveCapReached/i
  );
});

test("public claims are permanently free, fully open, and wallet limits can only expand", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());

  assert.equal(await ctx.minter.priceFor(0), 0n);
  assert.equal(await ctx.minter.priceFor(1), 0n);
  assert.equal(await ctx.minter.priceFor(2), 0n);
  assert.equal(await ctx.token.activeClaimCap(), 9_488n);
  assert.equal(await ctx.token.activeWalletClaimLimit(), 1n);

  const firstClaim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: keccak256(toUtf8Bytes("opening-limit-0")),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 700n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const firstOperatorSignature = await ctx.operator.signTypedData(domain, claimTypes, firstClaim);
  const firstAgentSignature = await ctx.agent.signTypedData(domain, claimTypes, firstClaim);
  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(
      firstClaim,
      firstOperatorSignature,
      firstAgentSignature,
      await recipientConsent(ctx, domain, claimTypes, firstClaim),
      [],
      { value: 1n }
    ),
    /revert|non-payable|value/i
  );

  const nonzeroAuthorization = { ...firstClaim, maxPayment: 1n, nonce: 702n };
  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(
      nonzeroAuthorization,
      await ctx.operator.signTypedData(domain, claimTypes, nonzeroAuthorization),
      await ctx.agent.signTypedData(domain, claimTypes, nonzeroAuthorization),
      await recipientConsent(ctx, domain, claimTypes, nonzeroAuthorization),
      []
    ),
    /revert|PaymentAboveAuthorization/i
  );
  await (await ctx.minter.connect(ctx.relayer).claim(
    firstClaim,
    firstOperatorSignature,
    firstAgentSignature,
    await recipientConsent(ctx, domain, claimTypes, firstClaim),
    []
  )).wait();

  const secondClaim = {
    ...firstClaim,
    manifestHash: keccak256(toUtf8Bytes("opening-limit-1")),
    nonce: 701n
  };
  const secondOperatorSignature = await ctx.operator.signTypedData(domain, claimTypes, secondClaim);
  const secondAgentSignature = await ctx.agent.signTypedData(domain, claimTypes, secondClaim);
  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(
      secondClaim,
      secondOperatorSignature,
      secondAgentSignature,
      await recipientConsent(ctx, domain, claimTypes, secondClaim),
      []
    ),
    /revert|ClaimWalletLimitReached/i
  );

  await (await ctx.token.connect(ctx.adminTx).increaseWalletClaimLimit(2, id("test:wallet-limit-2"))).wait();
  assert.equal(await ctx.token.activeWalletClaimLimit(), 2n);
  // JSON-RPC clients can retain a failed estimate for identical calldata after the limit changes.
  // A test-only gas limit executes the same call against the newly expanded allowance.
  await (await ctx.minter.connect(ctx.relayer).claim(
    secondClaim,
    secondOperatorSignature,
    secondAgentSignature,
    await recipientConsent(ctx, domain, claimTypes, secondClaim),
    [],
    { gasLimit: 1_500_000n }
  )).wait();
  assert.equal(await ctx.token.walletClaimMinted(ctx.recipient.address), 2n);
  await assert.rejects(
    ctx.token.connect(ctx.admin).increaseWalletClaimLimit(1, id("test:wallet-regression")),
    /revert|WalletClaimLimitCanOnlyIncrease/i
  );
  await assert.rejects(
    ctx.token.connect(ctx.admin).increaseWalletClaimLimit(6, id("test:wallet-overflow")),
    /revert|WalletClaimLimitCanOnlyIncrease/i
  );
});

test("creator-fee validator can enforce transfers and be permanently frozen", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: id("transfer-validator-claim"),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 31n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  await (await ctx.minter.connect(ctx.relayer).claim(
    claim,
    await ctx.operator.signTypedData(domain, claimTypes, claim),
    await ctx.agent.signTypedData(domain, claimTypes, claim),
    await recipientConsent(ctx, domain, claimTypes, claim),
    []
  )).wait();

  await assert.rejects(
    ctx.token.connect(ctx.admin).setTransferValidator(ctx.buyer.address),
    /revert|AddressHasNoCode/i
  );
  await (await ctx.token.connect(ctx.adminTx).setTransferValidator(await ctx.transferValidator.getAddress())).wait();
  const [selector, isView] = await ctx.token.getTransferValidationFunction();
  assert.equal(selector, "0xcaee23ea");
  assert.equal(isView, true);

  await (await ctx.transferValidator.connect(ctx.buyer).setTransfersAllowed(false)).wait();
  assert.equal(await ctx.transferValidator.transfersAllowed(), false, "validator entered rejecting state");
  await assert.rejects(
    ctx.token.connect(ctx.recipient).transferFrom(ctx.recipient.address, ctx.buyer.address, 0),
    /revert|TransferRejected/i
  );

  await (await ctx.transferValidator.connect(ctx.buyer).setTransfersAllowed(true)).wait();
  assert.equal(await ctx.transferValidator.transfersAllowed(), true, "validator returned to allowing state");
  await ctx.transferValidator.validateTransfer(ctx.recipient.address, ctx.recipient.address, ctx.buyer.address, 0);
  // JSON-RPC clients can retain a failed estimate for identical calldata after validator state changes.
  // Supplying a test-only gas limit executes against the fresh allowing state.
  await (await ctx.token.connect(ctx.recipient).transferFrom(
    ctx.recipient.address,
    ctx.buyer.address,
    0,
    { gasLimit: 500_000n }
  )).wait();
  assert.equal(await ctx.token.ownerOf(0), ctx.buyer.address);

  await (await ctx.token.connect(ctx.adminTx).setRoyaltyReceiver(ctx.buyer.address)).wait();
  const [receiver, amount] = await ctx.token.royaltyInfo(0, 2_000_000n);
  assert.equal(receiver, ctx.buyer.address);
  assert.equal(amount, 200_000n, "receiver changes cannot alter the 10% rate");

  await (await ctx.token.connect(ctx.adminTx).freezeTransferValidator()).wait();
  assert.equal(
    await ctx.token.frozenTransferValidatorCodeHash(),
    keccak256(await ctx.provider.getCode(await ctx.transferValidator.getAddress()))
  );
  await assert.rejects(
    ctx.token.connect(ctx.admin).setTransferValidator("0x0000000000000000000000000000000000000000"),
    /revert|TransferValidatorIsFrozen/i
  );
});

test("irreversible renderer and collection metadata freezes reject unsafe targets", async () => {
  const ctx = await setup();
  const rendererAddress = await ctx.renderer.getAddress();

  await assert.rejects(
    ctx.token.connect(ctx.admin).setRenderer(ctx.buyer.address),
    /revert|AddressHasNoCode/i
  );
  await assert.rejects(
    ctx.token.connect(ctx.admin).freezeCollectionMetadata(),
    /revert|CollectionURIMustBeOnChain/i
  );

  const maximumCollectionURIBytes = Number(await ctx.token.MAX_COLLECTION_URI_BYTES());
  await assert.rejects(
    ctx.token.connect(ctx.admin).setContractURI("x".repeat(maximumCollectionURIBytes + 1)),
    /revert|CollectionURITooLong/i
  );
  await (await ctx.token.connect(ctx.adminTx).setContractURI("data:text/plain;base64,e30=")).wait();
  await assert.rejects(
    ctx.token.connect(ctx.admin).freezeCollectionMetadata(),
    /revert|CollectionURIMustBeOnChain/i
  );

  for (const nonCanonicalPadBits of ["data:application/json;base64,AB==", "data:application/json;base64,AAB="]) {
    await (await ctx.token.connect(ctx.adminTx).setContractURI(nonCanonicalPadBits)).wait();
    await assert.rejects(
      ctx.token.connect(ctx.admin).freezeCollectionMetadata(),
      /revert|CollectionURIMustBeOnChain/i
    );
  }

  const onchainCollectionURI = "data:application/json;base64,e30=";
  await (await ctx.token.connect(ctx.adminTx).setContractURI(onchainCollectionURI)).wait();
  await ctx.token.connect(ctx.admin).freezeCollectionMetadata.staticCall();
  await (await ctx.token.connect(ctx.adminTx).freezeCollectionMetadata({ gasLimit: 500_000n })).wait();
  assert.equal(await ctx.token.contractURI(), onchainCollectionURI);
  await assert.rejects(
    ctx.token.connect(ctx.admin).setContractURI("https://example.invalid/metadata.json"),
    /revert|MetadataIsFrozen/i
  );

  await (await ctx.token.connect(ctx.adminTx).freezeRenderer()).wait();
  assert.equal(
    await ctx.token.frozenRendererCodeHash(),
    keccak256(await ctx.provider.getCode(rendererAddress))
  );
  await assert.rejects(
    ctx.token.connect(ctx.admin).setRenderer(rendererAddress),
    /revert|RendererIsFrozen/i
  );
});

test("protocol roles freeze only with one exact minter, state contract, and contract owner-admin", async () => {
  const ctx = await setup();
  const minterAddress = await ctx.minter.getAddress();
  const stateAddress = await ctx.state.getAddress();
  const minterRole = await ctx.token.MINTER_ROLE();
  const stateRole = await ctx.token.STATE_ROLE();
  const adminRole = await ctx.token.DEFAULT_ADMIN_ROLE();

  await (await ctx.token.connect(ctx.adminTx).grantRole(minterRole, ctx.buyer.address)).wait();
  await assert.rejects(
    ctx.token.connect(ctx.admin).freezeProtocolRoles(minterAddress, stateAddress),
    /revert|ProtocolRoleConfigurationInvalid/i
  );
  await (await ctx.token.connect(ctx.adminTx).revokeRole(minterRole, ctx.buyer.address)).wait();

  await (await ctx.token.connect(ctx.adminTx).transferOwnership(ctx.buyer.address)).wait();
  await assert.rejects(
    ctx.token.connect(ctx.admin).freezeProtocolRoles(minterAddress, stateAddress),
    /revert|ProtocolRoleConfigurationInvalid/i
  );
  await (await ctx.token.connect(ctx.adminTx).transferOwnership("0x0000000000000000000000000000000000000000")).wait();

  await assert.rejects(
    ctx.token.connect(ctx.admin).freezeProtocolRoles.staticCall(minterAddress, stateAddress),
    /revert|ProtocolOwnerMustBeContract/i
  );

  const protocolOwner = await transferProtocolControlToContract(ctx);
  const protocolOwnerAddress = await protocolOwner.getAddress();
  assert.equal(await ctx.token.owner(), protocolOwnerAddress);
  assert.equal(await ctx.token.getRoleMemberCount(adminRole), 1n);

  await protocolOwner.connect(ctx.admin).freeze.staticCall(await ctx.token.getAddress(), minterAddress, stateAddress);
  await (await protocolOwner.connect(ctx.adminTx).freeze(
    await ctx.token.getAddress(),
    minterAddress,
    stateAddress,
    { gasLimit: 500_000n }
  )).wait();
  assert.equal(await ctx.token.protocolRolesFrozen(), true);
  assert.equal(await ctx.token.frozenMinter(), minterAddress);
  assert.equal(await ctx.token.frozenState(), stateAddress);
  assert.equal(
    await ctx.token.frozenMinterCodeHash(),
    keccak256(await ctx.provider.getCode(minterAddress))
  );
  assert.equal(
    await ctx.token.frozenStateCodeHash(),
    keccak256(await ctx.provider.getCode(stateAddress))
  );

  await assert.rejects(
    ctx.token.connect(ctx.admin).grantRole(stateRole, ctx.buyer.address),
    /revert|ProtocolRolesAreFrozen/i
  );
  await assert.rejects(
    ctx.token.connect(ctx.admin).revokeRole(minterRole, minterAddress),
    /revert|ProtocolRolesAreFrozen/i
  );
  await assert.rejects(
    ctx.token.connect(ctx.admin).renounceRole(adminRole, ctx.admin.address),
    /revert|ProtocolRolesAreFrozen/i
  );
  await assert.rejects(
    ctx.token.connect(ctx.admin).transferOwnership.staticCall(ctx.buyer.address),
    /revert|OwnershipIsFrozen/i
  );
  await assert.rejects(
    ctx.token.connect(ctx.admin).renounceOwnership.staticCall(),
    /revert|OwnershipIsFrozen/i
  );
});

test("claim rejects a mismatched agent signature and an expired authorization", async () => {
  const ctx = await setup();
  const latest = await ctx.provider.getBlock("latest");
  const domain = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  const base = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: id("signature-validation-claim"),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 1n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const operatorSignature = await ctx.operator.signTypedData(domain, claimTypes, base);
  const wrongAgentSignature = await ctx.buyer.signTypedData(domain, claimTypes, base);
  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(
      base,
      operatorSignature,
      wrongAgentSignature,
      await recipientConsent(ctx, domain, claimTypes, base),
      []
    ),
    /revert|InvalidAgentSignature/i
  );

  const expired = { ...base, nonce: 2n, deadline: BigInt(latest.timestamp - 1) };
  const expiredOperatorSignature = await ctx.operator.signTypedData(domain, claimTypes, expired);
  const expiredAgentSignature = await ctx.agent.signTypedData(domain, claimTypes, expired);
  await assert.rejects(
    ctx.minter.connect(ctx.relayer).claim(
      expired,
      expiredOperatorSignature,
      expiredAgentSignature,
      await recipientConsent(ctx, domain, claimTypes, expired),
      []
    ),
    /revert|ClaimExpired/i
  );
});

test("an agent consents to delegation and alone records meaningful interaction", async () => {
  const ctx = await setup();
  const delegateAgent = ctx.buyer;
  const latest = await ctx.provider.getBlock("latest");
  const claim = {
    operator: ctx.operator.address,
    agent: ctx.agent.address,
    recipient: ctx.recipient.address,
    manifestHash: id("agent-state-claim"),
    statement: ctx.statement,
    maxPayment: 0n,
    nonce: 9n,
    deadline: BigInt(latest.timestamp + 3600),
    allocation: 0
  };
  const claimDomainData = claimDomain(ctx.chainId, await ctx.minter.getAddress());
  await (await ctx.minter.connect(ctx.relayer).claim(
    claim,
    await ctx.operator.signTypedData(claimDomainData, claimTypes, claim),
    await ctx.agent.signTypedData(claimDomainData, claimTypes, claim),
    await recipientConsent(ctx, claimDomainData, claimTypes, claim),
    []
  )).wait();

  const consent = {
    tokenId: 0n,
    owner: ctx.recipient.address,
    agent: delegateAgent.address,
    permissions: 1,
    validUntil: BigInt(latest.timestamp + 7200),
    nonce: 44n
  };
  const stateDomain = {
    name: "NOT FOR HUMANS Agent State",
    version: "1",
    chainId: ctx.chainId,
    verifyingContract: await ctx.state.getAddress()
  };
  const stateTypes = {
    DelegateConsent: [
      { name: "tokenId", type: "uint256" },
      { name: "owner", type: "address" },
      { name: "agent", type: "address" },
      { name: "permissions", type: "uint32" },
      { name: "validUntil", type: "uint64" },
      { name: "nonce", type: "uint256" }
    ]
  };
  const consentSignature = await delegateAgent.signTypedData(stateDomain, stateTypes, consent);
  const invalidPermissions = { ...consent, permissions: 0, nonce: 43n };
  await assert.rejects(
    ctx.state.connect(ctx.recipient).setDelegate(
      invalidPermissions,
      await delegateAgent.signTypedData(stateDomain, stateTypes, invalidPermissions)
    ),
    /revert|InvalidPermissions/i
  );
  await (await ctx.state.connect(ctx.recipient).setDelegate(consent, consentSignature)).wait();
  assert.equal(await ctx.state.currentAgent(0), delegateAgent.address);
  assert.equal(await ctx.token.liveAgent(0), delegateAgent.address);

  await assert.rejects(
    ctx.state.connect(ctx.operator).interact(0, id("human-attempt")),
    /revert|NotAuthorizedAgent/i
  );
  await assert.rejects(
    ctx.state.connect(delegateAgent).interact(0, ZeroHash),
    /revert|MissingActionHash/i
  );
  await (await ctx.state.connect(delegateAgent).interact(0, id("agent-interaction"))).wait();
  assert.equal(await ctx.state.interactionCount(0), 1n);
  assert.equal(await ctx.token.liveInteractionCount(0), 1n);
  assert.equal(await ctx.token.liveAgent(0), delegateAgent.address);
  assert.ok(await ctx.token.liveLastInteractionBlock(0) > 0n);
  const liveMetadata = decodeMetadata(await ctx.token.liveTokenURI(0));
  assert.equal(liveMetadata.properties.interaction_count, 1);
  assert.equal(liveMetadata.properties.active_agent.toLowerCase(), delegateAgent.address.toLowerCase());

  const replacementState = await deploy(
    ctx.adminTx,
    "src/NFHAgentState.sol",
    "NFHAgentState",
    [await ctx.token.getAddress()]
  );
  const stateRole = await ctx.token.STATE_ROLE();
  await (await ctx.token.connect(ctx.adminTx).grantRole(stateRole, await replacementState.getAddress())).wait();
  await (await ctx.token.connect(ctx.adminTx).revokeRole(stateRole, await ctx.state.getAddress())).wait();
  const reboundMetadata = decodeMetadata(await ctx.token.liveTokenURI(0));
  assert.equal(
    reboundMetadata.properties.active_agent,
    ctx.agent.address.toLowerCase(),
    "pre-freeze live metadata follows the sole canonical state-role member rather than the first notifier"
  );
  await (await ctx.token.connect(ctx.recipient).transferFrom(ctx.recipient.address, ctx.buyer.address, 0)).wait();

  const wrongTokenState = await deploy(
    ctx.adminTx,
    "test/contracts/MockAgentStateView.sol",
    "MockAgentStateView",
    [ctx.buyer.address, delegateAgent.address, false]
  );
  await (await ctx.token.connect(ctx.adminTx).grantRole(stateRole, await wrongTokenState.getAddress())).wait();
  await (await ctx.token.connect(ctx.adminTx).revokeRole(stateRole, await replacementState.getAddress())).wait();
  const wrongTokenMetadata = decodeMetadata(await ctx.token.liveTokenURI(0));
  assert.equal(
    wrongTokenMetadata.properties.active_agent,
    ctx.buyer.address.toLowerCase(),
    "a sole state-role contract bound to another token falls back to the current owner"
  );

  const revertingState = await deploy(
    ctx.adminTx,
    "test/contracts/MockAgentStateView.sol",
    "MockAgentStateView",
    [await ctx.token.getAddress(), delegateAgent.address, true]
  );
  await (await ctx.token.connect(ctx.adminTx).grantRole(stateRole, await revertingState.getAddress())).wait();
  await (await ctx.token.connect(ctx.adminTx).revokeRole(stateRole, await wrongTokenState.getAddress())).wait();
  const revertingStateMetadata = decodeMetadata(await ctx.token.liveTokenURI(0));
  assert.equal(
    revertingStateMetadata.properties.active_agent,
    ctx.buyer.address.toLowerCase(),
    "a reverting sole state-role contract falls back to the current owner"
  );

  await (await ctx.token.connect(ctx.adminTx).grantRole(stateRole, await replacementState.getAddress())).wait();
  await (await ctx.token.connect(ctx.adminTx).revokeRole(stateRole, await revertingState.getAddress())).wait();
  await (await ctx.token.connect(ctx.adminTx).grantRole(stateRole, await ctx.state.getAddress())).wait();
  const ambiguousRoleMetadata = decodeMetadata(await ctx.token.liveTokenURI(0));
  assert.equal(
    ambiguousRoleMetadata.properties.active_agent,
    ctx.buyer.address.toLowerCase(),
    "ambiguous pre-freeze state roles fall back to the current owner, never the historical origin agent"
  );
  await (await ctx.token.connect(ctx.buyer).transferFrom(ctx.buyer.address, ctx.recipient.address, 0)).wait();
  await (await ctx.token.connect(ctx.adminTx).revokeRole(stateRole, await ctx.state.getAddress())).wait();
  assert.equal(
    await ctx.state.currentAgent(0),
    ctx.agent.address,
    "an ownership round trip permanently invalidates the delegate from the earlier ownership epoch"
  );

  const protocolOwner = await transferProtocolControlToContract(ctx);
  await (await protocolOwner.connect(ctx.adminTx).freeze(
    await ctx.token.getAddress(),
    await ctx.minter.getAddress(),
    await replacementState.getAddress(),
    { gasLimit: 500_000n }
  )).wait();
  await ctx.provider.send("evm_increaseTime", [7201]);
  await ctx.provider.send("evm_mine", []);
  assert.equal(await ctx.state.currentAgent(0), ctx.agent.address, "expiry restores the original agent while the original recipient still owns the token");
  assert.equal(
    await ctx.token.liveAgent(0),
    "0x0000000000000000000000000000000000000000",
    "ownership transfer clears the stored delegated mirror"
  );
  const expiredLiveMetadata = decodeMetadata(await ctx.token.liveTokenURI(0));
  assert.equal(
    expiredLiveMetadata.properties.active_agent,
    ctx.agent.address.toLowerCase(),
    "canonical live metadata resolves delegation expiry from the frozen state contract"
  );
});

test("Solidity trait derivation matches the canonical browser sampler", async () => {
  const ctx = await setup();
  const oracle = await deploy(ctx.adminTx, "src/NFHTraitOracle.sol", "NFHTraitOracle");
  const enginePath = path.join(artFixtureRoot, "nfh-art-engine.js");
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(
    `${fs.readFileSync(enginePath, "utf8")}\nthis.__nfhGen=gen;this.__nfhTools=TOOLS;this.__nfhChassis=CHASSIS;this.__nfhPersonalities=PERSONALITIES;this.__nfhColorways=COLORWAYS;this.__nfhVoices=VOICES;`,
    sandbox
  );

  const targeted = Buffer.alloc(32);
  targeted.writeUInt32BE(0xffffffff, 0);
  const seeds = [hexlify(targeted)];
  for (let i = 0; i < 32; i++) seeds.push(keccak256(toUtf8Bytes(`trait-parity-${i}`)));
  const memoryNames = ["Shallow", "Standard", "Deep", "Persistent"];

  for (const seed of seeds) {
    const browser = sandbox.__nfhGen(seed);
    const solidity = await oracle.derive(seed);
    const names = await oracle.traitNames(seed);
    assert.equal(names.agentType, browser.type.name);
    assert.equal(names.background, browser.bg.name);
    assert.equal(names.extension, browser.ext.name);
    assert.equal(names.face, browser.face.name);
    assert.equal(names.eyes, browser.eyeCfg.name);
    assert.equal(names.portraitState, browser.state.name);
    assert.equal(names.accessory, browser.acc.name);
    assert.equal(names.collar, browser.collar.name);
    assert.equal(names.memoryClass, memoryNames[browser.mem]);
    assert.equal(solidity.toolCount, BigInt(browser.tools.length));
    assert.equal(solidity.hasKillSwitch, browser.hasKill);
    assert.equal(solidity.serial, BigInt(browser.seed));
    assert.equal(solidity.chassis, BigInt(sandbox.__nfhChassis.indexOf(browser.chassis)));
    assert.equal(solidity.personality, BigInt(sandbox.__nfhPersonalities.indexOf(browser.personality)));
    assert.equal(solidity.colorway, BigInt(sandbox.__nfhColorways.indexOf(browser.colorway)));
    assert.equal(solidity.voice, BigInt(sandbox.__nfhVoices.indexOf(browser.voice)));
    const browserToolIds = Array.from(browser.tools, (tool) => sandbox.__nfhTools.indexOf(tool));
    assert.deepEqual(
      Array.from(solidity.tools.slice(0, browser.tools.length), Number),
      browserToolIds
    );
  }

  const metadataSeed = seeds[0];
  const browserMetadata = sandbox.__nfhGen(metadataSeed);
  const attributes = JSON.parse(await oracle.attributesJSON(metadataSeed, false, 0, 0));
  const attributeMap = new Map(attributes.map((attribute) => [attribute.trait_type, attribute.value]));
  assert.equal(attributeMap.get("Chassis"), browserMetadata.chassis.name);
  assert.equal(attributeMap.get("Personality"), browserMetadata.personality.name);
  assert.equal(attributeMap.get("Colorway"), browserMetadata.colorway.name);
  assert.equal(attributeMap.get("Voice"), browserMetadata.voice.name);
  assert.equal(attributeMap.get("Eye Configuration"), browserMetadata.eyeCfg.name);
  assert.notEqual(attributeMap.get("Eye Configuration"), "Targeting");
});

test("candidate renderer reconstructs immutable chunks into self-contained onchain metadata", async () => {

  const ctx = await setup();
  const oracle = await deploy(ctx.adminTx, "src/NFHTraitOracle.sol", "NFHTraitOracle");
  const manifest = JSON.parse(fs.readFileSync(path.join(artFixtureRoot, "manifest.json"), "utf8"));
  const runtime = fs.readFileSync(path.join(artFixtureRoot, "nfh-token-runtime.js"));
  assert.equal(keccak256(runtime), manifest.runtime.keccak256);

  const p5Payload = fs.readFileSync(path.resolve(__dirname, "..", "fixtures", "p5-1.0.0-sepolia.base64.txt"));
  const gunzipPayload = Buffer.from(
    fs.readFileSync(
      gunzipFixture,
      "utf8"
    ).trim()
  );
  assert.equal(
    keccak256(p5Payload),
    "0x54c6d82809df1edadddb0651987e261be7a2fe5ee879d956f3fe9d424810d7a0"
  );
  assert.equal(
    keccak256(gunzipPayload),
    "0x0523f59130234cb595c129f28cbe442c61ed5d814df9cb2ed0e0c2cca5a37c92"
  );
  const p5Chunks = [];
  for (let offset = 0; offset < p5Payload.length; offset += 23_000) {
    p5Chunks.push(
      await deployDataChunk(ctx.adminTx, ctx.provider, p5Payload.subarray(offset, offset + 23_000))
    );
  }
  const gunzipChunk = await deployDataChunk(ctx.adminTx, ctx.provider, gunzipPayload);
  const artChunks = [];
  for (const item of manifest.chunks) {
    artChunks.push(
      await deployDataChunk(ctx.adminTx, ctx.provider, fs.readFileSync(path.join(artFixtureRoot, item.file)))
    );
  }


  const renderer = await deploy(
    ctx.adminTx,
    "src/NFHOnchainRenderer.sol",
    "NFHOnchainRenderer",
    [
      p5Chunks,
      keccak256(p5Payload),
      gunzipChunk,
      keccak256(gunzipPayload),
      artChunks,
      manifest.runtime.keccak256,
      await oracle.getAddress(),
      { gasLimit: 20_000_000n }
    ]
  );


  assert.equal(await renderer.verifyIntegrity(), true);
  assert.equal(await renderer.artChunkCount(), BigInt(manifest.chunks.length));
  assert.equal(keccak256(await renderer.artRuntime()), manifest.runtime.keccak256);


  const seed = keccak256(toUtf8Bytes("renderer-fixture-seed"));
  const pending = decodeMetadata(
    await renderer.tokenURI(42, ctx.agent.address, id("manifest"), 0, ZeroHash, false)
  );
  assert.doesNotMatch(JSON.stringify(pending), /animation_url/);
  assert.equal(pending.properties.seed_finalized, false);


  const html = await renderer.animationHTML({
    tokenId: 42,
    originAgent: ctx.agent.address,
    currentOwner: ZeroAddress,
    activeAgent: ZeroAddress,
    manifestHash: id("manifest"),
    allocation: 0,
    transferCount: 0,
    interactionCount: 0,
    lastInteractionBlock: 0,
    artSeed: seed,
    live: false
  }, { gasLimit: 100_000_000n });
  const attributes = JSON.parse(await oracle.attributesJSON(seed, false, 0, 0));
  assert.ok(attributes.some((item) => item.trait_type === "Agent Type"));
  assert.ok(attributes.some((item) => item.trait_type === "Tool Count"));

  assert.match(html, /type="text\/javascript\+gzip"/);
  assert.match(html, /window\.NFH_TOKEN=/);
  assert.match(html, /SPACE replay \| M sound \| S PNG \| F fullscreen \| D Markdown/);
  assert.match(html, new RegExp(seed.slice(2), "i"));
  assert.match(html, /nfh_mcp: "https:\/\/mcp\.notforhumans\.fun\/mcp"/);
  assert.match(html, /nfh_skill: "https:\/\/notforhumans\.fun\/skills\/nfh-protocol\/SKILL\.md"/);
  assert.match(html, /default_authority: "observe"/);
  assert.match(html, /connection_policy: "explicit-operator-consent"/);
  assert.match(html, /runtime_copy_policy: "public-multiple-instances"/);
  assert.match(html, /canonical_authority_source: "onchain-owner-and-active-delegate"/);
  assert.match(html, /This file is the portable bootstrap for one NFH agent lineage/);
  assert.match(html, /Each running copy is an instance of the public profile/);
  assert.match(html, /The ERC-721 remains the scarce canonical root/);
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon\s*\(|importScripts\s*\(/);
});
