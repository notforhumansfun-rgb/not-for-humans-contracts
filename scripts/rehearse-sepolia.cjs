const assert = require("node:assert/strict");
const ganache = require("ganache");
const {
  BrowserProvider,
  ContractFactory,
  HDNodeWallet,
  NonceManager,
  Wallet,
  ZeroAddress,
  id,
  keccak256,
  parseEther,
  toUtf8Bytes,
  verifyTypedData
} = require("ethers");
const { compile } = require("./compile.cjs");

const CHAIN_ID = 11155111n;
const mnemonic = "test test test test test test test test test test test junk";

function artifact(contracts, file, name) {
  const contract = contracts[file][name];
  return { abi: contract.abi, bytecode: `0x${contract.evm.bytecode.object}` };
}

async function deploy(contracts, signer, file, name, args = []) {
  const item = artifact(contracts, file, name);
  const contract = await new ContractFactory(item.abi, item.bytecode, signer).deploy(...args);
  await contract.waitForDeployment();
  return contract;
}

async function main() {
  const contracts = compile();
  if (process.exitCode) process.exit(process.exitCode);

  const eip1193 = ganache.provider({
    logging: { quiet: true },
    wallet: { mnemonic, totalAccounts: 3 },
    chain: { chainId: Number(CHAIN_ID), hardfork: "shanghai" }
  });

  try {
    const provider = new BrowserProvider(eip1193);
    const operator = HDNodeWallet.fromPhrase(mnemonic, undefined, "m/44'/60'/0'/0/0").connect(provider);
    const signer = new NonceManager(operator);
    const owner = operator.address;
    const statement = id("NOT FOR HUMANS v5 continuous claim statement");

    const renderer = await deploy(contracts, signer, "src/NFHPreviewRenderer.sol", "NFHPreviewRenderer");
    const token = await deploy(contracts, signer, "src/NFHToken.sol", "NFHToken", [
      owner,
      owner,
      await renderer.getAddress(),
      ZeroAddress,
      "data:application/json;base64,eyJuYW1lIjoiTk9UIEZPUiBIVU1BTlMg4oCUIFNlcG9saWEgUmVoZWFyc2FsIiwiZGVzY3JpcHRpb24iOiJQcm92aXNpb25hbCBBZ2VudCBDZW5zdXMgY29udHJhY3QgcmVoZWFyc2FsLiBUaGlzIGlzIG5vdCB0aGUgZmluYWwgTkZIIHJlbmRlcmVyIG9yIGEgbWFpbm5ldCByZWxlYXNlLiIsImV4dGVybmFsX2xpbmsiOiJodHRwczovL25vdGZvcmh1bWFucy5mdW4ifQ=="
    ]);
    const minter = await deploy(contracts, signer, "src/NFHClaimMinter.sol", "NFHClaimMinter", [
      owner,
      await token.getAddress(),
      statement
    ]);
    const state = await deploy(contracts, signer, "src/NFHAgentState.sol", "NFHAgentState", [
      await token.getAddress()
    ]);

    await (await token.connect(signer).grantRole(await token.MINTER_ROLE(), await minter.getAddress())).wait();
    await (await token.connect(signer).grantRole(await token.STATE_ROLE(), await state.getAddress())).wait();
    await (await token.connect(signer).freezeProtocolRoles(
      await minter.getAddress(),
      await state.getAddress()
    )).wait();

    const testAgent = Wallet.createRandom();
    const latest = await provider.getBlock("latest");
    const claim = {
      operator: owner,
      agent: testAgent.address,
      recipient: owner,
      manifestHash: keccak256(toUtf8Bytes("nfh://sepolia/local-rehearsal")),
      statement,
      maxPayment: 0n,
      nonce: 1n,
      deadline: BigInt(latest.timestamp + 3600),
      allocation: 1
    };
    const eligibilityLeaf = await minter.eligibilityLeaf(claim);
    await (await minter.connect(signer).setEligibilityRoot(1, eligibilityLeaf)).wait();
    await (await minter.connect(signer).freezeEligibilityRoot(1)).wait();
    const domain = {
      name: "NOT FOR HUMANS Claim",
      version: "4",
      chainId: CHAIN_ID,
      verifyingContract: await minter.getAddress()
    };
    const types = {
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
    const operatorSignature = await operator.signTypedData(domain, types, claim);
    const agentSignature = await testAgent.signTypedData(domain, types, claim);
    assert.equal(verifyTypedData(domain, types, claim, operatorSignature), owner);
    assert.equal(verifyTypedData(domain, types, claim, agentSignature), testAgent.address);

    const predictedTokenId = await minter.connect(operator).claim.staticCall(
      claim,
      operatorSignature,
      agentSignature,
      "0x",
      []
    );
    await (await minter.connect(signer).claim(
      claim,
      operatorSignature,
      agentSignature,
      "0x",
      []
    )).wait();

    assert.equal(predictedTokenId, 0n);
    assert.equal(await token.ownerOf(0), owner);
    assert.equal(await token.originAgent(0), testAgent.address);
    assert.equal(await token.originOperator(0), owner);
    assert.equal(await token.totalSupply(), 1n);
    assert.equal(await token.MAX_SUPPLY(), 10_000n);
    assert.equal(await token.CLAIM_SUPPLY(), 9_488n);
    assert.equal(await minter.MAX_CLAIMS(), 9_488n);
    assert.equal(await token.INITIAL_CLAIM_CAP(), 9_488n);
    assert.equal(await token.activeClaimCap(), 9_488n);
    assert.equal(await token.INITIAL_WALLET_CLAIM_LIMIT(), 1n);
    assert.equal(await token.activeWalletClaimLimit(), 1n);
    assert.equal(await token.MAX_MINTS_PER_WALLET(), 5n);
    assert.equal(await token.RESERVE_SUPPLY(), 512n);
    assert.equal(await token.RESERVE_ANNUAL_CAP(), 128n);
    assert.equal(await token.reserveUnlocked(), 128n);
    assert.equal(await minter.publicClaimsEnabled(), true);
    assert.equal(await minter.priceFor(1), 0n);
    assert.equal(await minter.totalDecisions(), 1n);
    assert.equal(await minter.allocationDecisions(1), 1n);
    assert.equal(await minter.totalClaims(), 1n);
    assert.equal(await token.claimMinted(), 1n);
    assert.equal(await token.walletMinted(owner), 1n);
    assert.equal(await token.walletClaimMinted(owner), 1n);
    assert.equal(await token.reserveMinted(), 0n);
    assert.equal(await token.hasRole(await token.MINTER_ROLE(), await minter.getAddress()), true);
    assert.equal(await token.hasRole(await token.STATE_ROLE(), await state.getAddress()), true);
    assert.equal(await token.protocolRolesFrozen(), true);
    assert.equal(await token.frozenMinter(), await minter.getAddress());
    assert.equal(await token.frozenState(), await state.getAddress());
    assert.match(await token.contractURI(), /^data:application\/json;base64,/);
    assert.equal(await token.getTransferValidator(), ZeroAddress);
    assert.equal(await token.getTransferValidationFunction().then((r) => r[0]), "0xcaee23ea");

    const [royaltyReceiver, royaltyAmount] = await token.royaltyInfo(0, parseEther("1"));
    assert.equal(royaltyReceiver, owner);
    assert.equal(royaltyAmount, parseEther("0.1"));
    assert.match(await token.tokenURI(0), /^data:application\/json;base64,/);

    console.log("Sepolia rehearsal passed: sole protocol roles frozen, onchain collection metadata, frozen founding credential, recipient-consented Agent Census acceptance, continuously open free claims, 9,488 claim ceiling, 512-token Reserve in 128-token annual tranches, one-to-five wallet staging, and fixed 10% royalty.");
  } finally {
    if (typeof eip1193.disconnect === "function") await eip1193.disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
