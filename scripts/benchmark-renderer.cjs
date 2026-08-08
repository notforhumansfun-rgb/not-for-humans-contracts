const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ganache = require("ganache");
const {
  BrowserProvider,
  ContractFactory,
  HDNodeWallet,
  NonceManager,
  hexlify,
  id,
  keccak256
} = require("ethers");
const { compile } = require("./compile.cjs");

const root = path.resolve(__dirname, "..");
const projectRoot = path.resolve(root, "..", "..");
const standalone = fs.existsSync(path.join(root, "onchain-dependency-lock.json"));
const artifactRoot = standalone
  ? path.join(root, "fixtures", "onchain-art")
  : path.join(projectRoot, "04-SMART-CONTRACT", "artifacts", "onchain-art");
const artSourceRoot = standalone
  ? path.join(root, "fixtures")
  : path.join(projectRoot, "03-PRODUCTION", "art");
const lockPath = standalone
  ? path.join(root, "onchain-dependency-lock.json")
  : path.join(projectRoot, "04-SMART-CONTRACT", "onchain-dependency-lock.json");
const p5Fixture = process.env.NFH_P5_FIXTURE_PATH
  || path.join(root, "fixtures", "p5-1.0.0-sepolia.base64.txt");
const htmlOutput = process.env.NFH_RENDERER_HTML_PATH || "/private/tmp/nfh-onchain-renderer.html";
const mnemonic = "test test test test test test test test test test test junk";

function artifact(contracts, file, name) {
  const contract = contracts[file][name];
  return { abi: contract.abi, bytecode: `0x${contract.evm.bytecode.object}` };
}

async function deploy(contracts, signer, file, name, args = [], overrides = {}) {
  const item = artifact(contracts, file, name);
  const factory = new ContractFactory(item.abi, item.bytecode, signer);
  const instance = await factory.deploy(...args, overrides);
  const receipt = await instance.deploymentTransaction().wait();
  return { instance, gasUsed: receipt.gasUsed };
}

function split(buffer, size = 23_000) {
  const chunks = [];
  for (let offset = 0; offset < buffer.length; offset += size) {
    chunks.push(buffer.subarray(offset, Math.min(offset + size, buffer.length)));
  }
  return chunks;
}

async function deployChunk(contracts, signer, provider, bytes) {
  const { instance, gasUsed } = await deploy(
    contracts,
    signer,
    "src/NFHDataChunk.sol",
    "NFHDataChunk",
    [hexlify(bytes)],
    { gasLimit: 8_000_000n }
  );
  const pointer = await instance.getAddress();
  const code = await provider.getCode(pointer);
  return {
    input: {
      pointer,
      codeHash: keccak256(code),
      codeSize: (code.length - 2) / 2,
      dataOffset: 1
    },
    gasUsed
  };
}

async function main() {
  assert.ok(fs.existsSync(p5Fixture), `Missing verified p5 fixture: ${p5Fixture}`);
  const contracts = compile();
  const eip1193 = ganache.provider({
    logging: { quiet: true },
    wallet: { mnemonic, totalAccounts: 2 },
    chain: { chainId: 31337, hardfork: "shanghai" },
    miner: { blockGasLimit: 200_000_000 }
  });
  const provider = new BrowserProvider(eip1193);
  const wallet = new NonceManager(
    HDNodeWallet.fromPhrase(mnemonic, undefined, "m/44'/60'/0'/0/0").connect(provider)
  );
  const address = await wallet.getAddress();
  const p5 = fs.readFileSync(p5Fixture);
  const gunzip = Buffer.from(
    fs.readFileSync(path.join(artSourceRoot, "gunzipScripts-0.0.1.base64.txt"), "utf8").trim()
  );
  const art = fs.readFileSync(path.join(artifactRoot, "nfh-token-runtime.js"));
  const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  assert.equal(keccak256(p5), lock.networks["11155111"].base64Keccak256);

  let deploymentGas = 0n;
  let p5FixtureDeploymentGas = 0n;
  const p5Inputs = [];
  for (const bytes of split(p5)) {
    const deployed = await deployChunk(contracts, wallet, provider, bytes);
    p5Inputs.push(deployed.input);
    deploymentGas += deployed.gasUsed;
    p5FixtureDeploymentGas += deployed.gasUsed;
  }
  const gunzipDeployed = await deployChunk(contracts, wallet, provider, gunzip);
  deploymentGas += gunzipDeployed.gasUsed;
  const artInputs = [];
  for (const bytes of split(art)) {
    const deployed = await deployChunk(contracts, wallet, provider, bytes);
    artInputs.push(deployed.input);
    deploymentGas += deployed.gasUsed;
  }

  const oracleDeployment = await deploy(
    contracts,
    wallet,
    "src/NFHTraitOracle.sol",
    "NFHTraitOracle",
    [],
    { gasLimit: 8_000_000n }
  );
  deploymentGas += oracleDeployment.gasUsed;
  const rendererDeployment = await deploy(
    contracts,
    wallet,
    "src/NFHOnchainRenderer.sol",
    "NFHOnchainRenderer",
    [
      p5Inputs,
      keccak256(p5),
      gunzipDeployed.input,
      keccak256(gunzip),
      artInputs,
      keccak256(art),
      await oracleDeployment.instance.getAddress()
    ],
    { gasLimit: 20_000_000n }
  );
  deploymentGas += rendererDeployment.gasUsed;
  const renderer = rendererDeployment.instance;
  assert.equal(await renderer.verifyIntegrity({ gasLimit: 200_000_000n }), true);

  const seed = id("nfh-full-size-renderer-fixture");
  const context = {
    tokenId: 0,
    originAgent: address,
    currentOwner: address,
    activeAgent: address,
    manifestHash: id("nfh-renderer-manifest"),
    allocation: 1,
    transferCount: 0,
    interactionCount: 1,
    lastInteractionBlock: 1,
    artSeed: seed,
    live: true
  };

  const htmlStarted = Date.now();
  const html = await renderer.animationHTML(context, { gasLimit: 200_000_000n });
  const htmlMilliseconds = Date.now() - htmlStarted;
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /nfh_mcp: "https:\/\/mcp\.notforhumans\.fun\/mcp"/);
  assert.doesNotMatch(html, /fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon\s*\(|importScripts\s*\(/);
  assert.match(html, /type="text\/javascript\+gzip"/);
  assert.match(html, /window\.__NFH_READY__/);
  fs.writeFileSync(htmlOutput, html);

  const uriStarted = Date.now();
  const tokenURI = await renderer.tokenURI(
    0,
    address,
    context.manifestHash,
    1,
    seed,
    true,
    { gasLimit: 200_000_000n }
  );
  const uriMilliseconds = Date.now() - uriStarted;
  const prefix = "data:application/json;base64,";
  assert.ok(tokenURI.startsWith(prefix));
  const metadata = JSON.parse(Buffer.from(tokenURI.slice(prefix.length), "base64").toString("utf8"));
  assert.equal(metadata.properties.art_seed, seed);
  assert.match(metadata.animation_url, /^data:text\/html;base64,/);

  console.log(JSON.stringify({
    p5PayloadBytes: p5.length,
    artRuntimeBytes: art.length,
    htmlBytes: Buffer.byteLength(html),
    tokenURIBytes: Buffer.byteLength(tokenURI),
    p5Chunks: p5Inputs.length,
    artChunks: artInputs.length,
    nfhRendererSystemDeploymentGasExcludingExistingP5: (deploymentGas - p5FixtureDeploymentGas).toString(),
    localFixtureDeploymentGasIncludingP5Copies: deploymentGas.toString(),
    p5FixtureDeploymentGasExcludedFromNFH: p5FixtureDeploymentGas.toString(),
    existingP5ChunksReferencedOnTargetChain: p5Inputs.length,
    htmlEthCallMilliseconds: htmlMilliseconds,
    tokenURIEthCallMilliseconds: uriMilliseconds,
    htmlOutput,
    seed
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
