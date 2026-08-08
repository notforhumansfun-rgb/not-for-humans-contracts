const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { gunzipSync } = require("node:zlib");
const {
  Contract,
  JsonRpcProvider,
  encodeBytes32String,
  keccak256,
  sha256,
  toUtf8Bytes
} = require("ethers");

const standaloneLockPath = path.resolve(__dirname, "..", "onchain-dependency-lock.json");
const lockPath = fs.existsSync(standaloneLockPath)
  ? standaloneLockPath
  : path.resolve(__dirname, "..", "..", "onchain-dependency-lock.json");
const dependencyLock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
const dependencyKey = encodeBytes32String(dependencyLock.dependency);
const registryABI = [
  "function getDependencyScriptCount(bytes32) view returns (uint256)",
  "function getDependencyScriptBytecodeAddress(bytes32,uint256) view returns (address)",
  "function getDependencyScript(bytes32,uint256) view returns (string)"
];

const networks = [
  {
    chainId: "1",
    rpcURL: process.env.NFH_ETHEREUM_RPC_URL || "https://ethereum-rpc.publicnode.com"
  },
  {
    chainId: "11155111",
    rpcURL: process.env.NFH_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com"
  }
];

async function verifyNetwork({ chainId, rpcURL }) {
  const expected = dependencyLock.networks[chainId];
  assert.ok(expected, `Missing dependency lock for chain ${chainId}`);
  assert.equal(expected.dependencyKey, dependencyKey);

  const provider = new JsonRpcProvider(rpcURL);
  const network = await provider.getNetwork();
  assert.equal(network.chainId.toString(), chainId, `RPC chain mismatch for ${expected.name}`);

  const registry = new Contract(expected.registry, registryABI, provider);
  const scriptCount = Number(await registry.getDependencyScriptCount(dependencyKey));
  assert.equal(scriptCount, expected.chunks.length, `Chunk count changed on ${expected.name}`);

  let encodedSource = "";
  let directEncodedSource = "";
  const observedDataOffsets = new Set();
  for (const chunk of expected.chunks) {
    const registeredAddress = await registry.getDependencyScriptBytecodeAddress(
      dependencyKey,
      chunk.index
    );
    assert.equal(
      registeredAddress.toLowerCase(),
      chunk.address.toLowerCase(),
      `Registry pointer changed on ${expected.name} chunk ${chunk.index}`
    );

    const runtimeCode = await provider.getCode(chunk.address);
    assert.notEqual(runtimeCode, "0x", `Missing runtime code on ${expected.name} chunk ${chunk.index}`);
    assert.equal(
      (runtimeCode.length - 2) / 2,
      chunk.codeBytes,
      `Runtime size changed on ${expected.name} chunk ${chunk.index}`
    );
    assert.equal(
      keccak256(runtimeCode),
      chunk.codeHash,
      `Runtime hash changed on ${expected.name} chunk ${chunk.index}`
    );

    const registeredScript = await registry.getDependencyScript(dependencyKey, chunk.index);
    const runtimeBytes = Buffer.from(runtimeCode.slice(2), "hex");
    const registeredBytes = Buffer.from(registeredScript, "utf8");
    const dataOffset = runtimeBytes.indexOf(registeredBytes);
    assert.ok(dataOffset >= 0, `Registered payload is not embedded in ${expected.name} chunk ${chunk.index}`);
    assert.equal(
      runtimeBytes.length - dataOffset,
      registeredBytes.length,
      `Unexpected trailing bytecode after ${expected.name} chunk ${chunk.index}`
    );
    const expectedDataOffset = chunk.dataOffset ?? expected.chunkDataOffset;
    assert.notEqual(expectedDataOffset, undefined, `Missing locked data offset for ${expected.name} chunk ${chunk.index}`);
    assert.equal(dataOffset, expectedDataOffset, `Data offset changed on ${expected.name} chunk ${chunk.index}`);
    observedDataOffsets.add(dataOffset);
    const directScript = runtimeBytes.subarray(dataOffset).toString("utf8");
    assert.equal(directScript, registeredScript, `Direct bytecode read differs on ${expected.name} chunk ${chunk.index}`);
    directEncodedSource += directScript;
    encodedSource += registeredScript;
  }

  assert.equal(directEncodedSource, encodedSource, `Direct chunk reconstruction changed on ${expected.name}`);
  assert.equal(Buffer.byteLength(encodedSource), expected.base64Bytes);
  const base64PayloadHash = keccak256(toUtf8Bytes(encodedSource));
  if (expected.base64Keccak256) assert.equal(base64PayloadHash, expected.base64Keccak256);
  const compressedSource = Buffer.from(encodedSource, "base64");
  assert.equal(compressedSource.length, expected.gzipBytes);
  const source = gunzipSync(compressedSource);
  assert.equal(source.length, dependencyLock.source.bytes);
  assert.equal(keccak256(source), dependencyLock.source.keccak256);
  assert.equal(sha256(source), dependencyLock.source.sha256);

  if (
    process.env.NFH_P5_FIXTURE_PATH
      && (!process.env.NFH_P5_FIXTURE_CHAIN_ID || process.env.NFH_P5_FIXTURE_CHAIN_ID === chainId)
  ) {
    fs.writeFileSync(process.env.NFH_P5_FIXTURE_PATH, encodedSource);
  }
  if (
    process.env.NFH_P5_SOURCE_PATH
      && (!process.env.NFH_P5_FIXTURE_CHAIN_ID || process.env.NFH_P5_FIXTURE_CHAIN_ID === chainId)
  ) {
    fs.writeFileSync(process.env.NFH_P5_SOURCE_PATH, source);
  }

  console.log(
    `Verified ${dependencyLock.dependency} on ${expected.name}: ${scriptCount} immutable chunks at data offset(s) ${[...observedDataOffsets].join(",")} directly reconstruct ${source.length} source bytes; base64 payload ${base64PayloadHash}.`
  );
}

async function main() {
  const selectedChainId = process.env.NFH_P5_VERIFY_CHAIN_ID;
  const selectedNetworks = selectedChainId
    ? networks.filter((network) => network.chainId === selectedChainId)
    : networks;
  assert.ok(selectedNetworks.length > 0, `Unknown NFH_P5_VERIFY_CHAIN_ID ${selectedChainId}`);
  for (const network of selectedNetworks) await verifyNetwork(network);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
