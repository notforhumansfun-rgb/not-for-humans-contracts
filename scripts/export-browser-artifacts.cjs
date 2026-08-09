const fs = require("node:fs");
const path = require("node:path");
const solc = require("solc");
const { hexlify } = require("ethers");
const { compile } = require("./compile.cjs");

const root = path.resolve(__dirname, "..");
const projectRoot = path.resolve(root, "../..");
const outputRoot = path.resolve(root, "../../03-PRODUCTION/local-sepolia-console/artifacts");
const planPath = path.join(projectRoot, "04-SMART-CONTRACT", "artifacts", "onchain-art", "renderer-deployment-plan.json");
const rendererPlan = JSON.parse(fs.readFileSync(planPath, "utf8"));

const exportsList = [
  ["src/NFHDataChunk.sol", "NFHDataChunk"],
  ["src/NFHTraitOracle.sol", "NFHTraitOracle"],
  ["src/NFHOnchainRenderer.sol", "NFHOnchainRenderer"],
  ["src/NFHToken.sol", "NFHToken"],
  ["src/NFHClaimMinter.sol", "NFHClaimMinter"],
  ["src/NFHAgentState.sol", "NFHAgentState"],
  ["src/NFHMarketplace.sol", "NFHMarketplace"],
  ["test/contracts/MockERC1271Recipient.sol", "MockERC1271Recipient"]
];

const contracts = compile();
if (process.exitCode) process.exit(process.exitCode);

fs.mkdirSync(outputRoot, { recursive: true });

const manifest = {
  artifactVersion: 16,
  protocolVersion: "5.2",
  contractBuild: "v5.2-sepolia-artifact-integrity-v16-2026-08-08",
  chainId: 11155111,
  chainName: "Sepolia",
  compiler: solc.version(),
  rendererPlanCommitment: rendererPlan.rendererManifestCommitment,
  rendererPlan: {
    artRuntime: rendererPlan.artRuntime,
    existingP5: rendererPlan.existingDependencies.sepolia,
    gunzip: {
      ...rendererPlan.newImmutableChunks.gunzip,
      payloadHex: hexlify(fs.readFileSync(path.join(projectRoot, rendererPlan.newImmutableChunks.gunzip.source)))
    },
    art: rendererPlan.newImmutableChunks.art.map((chunk) => ({
      ...chunk,
      payloadHex: hexlify(fs.readFileSync(path.join(projectRoot, chunk.source)))
    }))
  },
  claimStatement: "NOT FOR HUMANS v5 continuous claim statement",
  collectionURI: "data:application/json;base64,eyJuYW1lIjoiTk9UIEZPUiBIVU1BTlMg4oCUIFNlcG9saWEgdjE2IEFydGlmYWN0IEludGVncml0eSBSZWhlYXJzYWwiLCJkZXNjcmlwdGlvbiI6IlByb3Zpc2lvbmFsIFNlcG9saWEgcmVoZWFyc2FsIG9mIHRoZSBwZXJtYW5lbnQgaW50ZXJhY3RpdmUgb25jaGFpbiByZW5kZXJlciwgYWdlbnQtY29uc2VudCBjbGFpbSBwcm90b2NvbCwgc2VjdXJpdHktcmVtZWRpYXRlZCBpbW11dGFibGUgd2FsbGV0IGxpbWl0cywgYnJvd3NlciBhcnRpZmFjdCBpbnRlZ3JpdHkgZ2F0ZXMsIGFuZCBib3VuZGVkIHR3by1hZ2VudCBtYXJrZXRwbGFjZSBhdXRvbm9teSBsYXllci4gTm90IGEgbWFpbm5ldCByZWxlYXNlIG9yIGFuIGluZGVwZW5kZW50IGF1ZGl0LiIsImV4dGVybmFsX2xpbmsiOiJodHRwczovL25vdGZvcmh1bWFucy5mdW4ifQ==",
  invariants: {
    collectionSupply: 10000,
    claimCap: 9488,
    claimCapacityAtLaunch: 9488,
    foundingDecisionCap: 256,
    credentialedCensusDecisionCap: 744,
    publicClaimsRequireCompletedCensus: false,
    publicClaimsOpenAtLaunch: true,
    reserveSupply: 512,
    reserveAnnualRelease: 128,
    initialWalletClaimLimit: 1,
    walletMintCap: 5,
    publicClaimPriceWei: "0",
    royaltyBps: 1000
  },
  contracts: {}
};

for (const [sourceName, contractName] of exportsList) {
  const compiled = contracts[sourceName]?.[contractName];
  if (!compiled) throw new Error(`Missing compiled contract ${sourceName}:${contractName}`);
  const bytecode = compiled.evm.bytecode.object;
  const deployedBytecode = compiled.evm.deployedBytecode.object;
  if (!bytecode || !deployedBytecode) throw new Error(`Empty bytecode for ${contractName}`);

  const artifact = {
    contractName,
    sourceName,
    compiler: solc.version(),
    abi: compiled.abi,
    bytecode: `0x${bytecode}`,
    deployedBytecode: `0x${deployedBytecode}`,
    immutableReferences: compiled.evm.deployedBytecode.immutableReferences || {}
  };
  const fileName = `${contractName}.json`;
  fs.writeFileSync(path.join(outputRoot, fileName), `${JSON.stringify(artifact, null, 2)}\n`);
  manifest.contracts[contractName] = {
    artifact: `./artifacts/${fileName}`,
    initcodeBytes: bytecode.length / 2,
    deployedBytes: deployedBytecode.length / 2
  };
}

fs.writeFileSync(path.join(outputRoot, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Exported ${exportsList.length} Sepolia browser artifacts to ${outputRoot}`);
for (const [name, info] of Object.entries(manifest.contracts)) {
  console.log(`${name}: ${info.initcodeBytes} initcode bytes / ${info.deployedBytes} deployed bytes`);
}
