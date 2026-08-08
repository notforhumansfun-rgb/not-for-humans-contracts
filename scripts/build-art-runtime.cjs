const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { keccak256, sha256, toUtf8Bytes } = require("ethers");

const solidityRoot = path.resolve(__dirname, "..");
const projectRoot = path.resolve(solidityRoot, "..", "..");
const monorepoSitePath = path.join(projectRoot, "03-PRODUCTION", "site", "sepolia", "index.html");
const standalone = !fs.existsSync(monorepoSitePath);
const sitePath = monorepoSitePath;
const wrapperPath = standalone
  ? path.join(solidityRoot, "art", "onchain-runtime-wrapper.js")
  : path.join(projectRoot, "03-PRODUCTION", "art", "onchain-runtime-wrapper.js");
const outputRoot = standalone
  ? path.join(solidityRoot, "fixtures", "onchain-art")
  : path.join(projectRoot, "04-SMART-CONTRACT", "artifacts", "onchain-art");
const lockPath = standalone
  ? path.join(solidityRoot, "onchain-dependency-lock.json")
  : path.join(projectRoot, "04-SMART-CONTRACT", "onchain-dependency-lock.json");
const gunzipPath = standalone
  ? path.join(solidityRoot, "fixtures", "gunzipScripts-0.0.1.base64.txt")
  : path.join(projectRoot, "03-PRODUCTION", "art", "gunzipScripts-0.0.1.base64.txt");
const chunkBytes = 23_000;

function hash(bytes) {
  return { keccak256: keccak256(bytes), sha256: sha256(bytes), bytes: bytes.length };
}

function extractEngine(html) {
  const startMarker = "const GRID = 32, S = 16;";
  const endMarker = "// ── Agent identity file";
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start);
  assert.ok(start >= 0, "portrait engine start marker missing");
  assert.ok(end > start, "portrait engine end marker missing");
  const engine = `${html.slice(start, end).trim()}\n`;
  assert.match(engine, /function gen\(hash\)/);
  assert.match(engine, /function render\(p,t,noBG=false\)/);
  assert.doesNotMatch(engine, /Math\.random\s*\(/, "canonical engine must not use Math.random");
  assert.doesNotMatch(engine, /fetch\s*\(|XMLHttpRequest|WebSocket|localStorage/);
  return engine;
}

function split(buffer) {
  const chunks = [];
  for (let offset = 0; offset < buffer.length; offset += chunkBytes) {
    chunks.push(buffer.subarray(offset, Math.min(offset + chunkBytes, buffer.length)));
  }
  return chunks;
}

function main() {
  const html = standalone ? null : fs.readFileSync(sitePath, "utf8");
  const wrapper = fs.readFileSync(wrapperPath, "utf8").trim() + "\n";
  const engine = standalone
    ? fs.readFileSync(path.join(solidityRoot, "fixtures", "onchain-art", "nfh-art-engine.js"), "utf8")
    : extractEngine(html);
  const runtime = Buffer.from(`${engine}\n${wrapper}`, "utf8");
  const runtimeText = runtime.toString("utf8");
  assert.doesNotMatch(runtime.toString("utf8"), /<\/script/i, "runtime cannot close its containing script tag");
  assert.doesNotMatch(
    runtimeText,
    /fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon\s*\(|importScripts\s*\(/,
    "token runtime cannot make network requests"
  );
  assert.match(runtimeText, /nfh_mcp: "https:\/\/mcp\.notforhumans\.fun\/mcp"/, "D profile must advertise the canonical MCP");
  assert.match(runtimeText, /default_authority: "observe"/, "D profile must default to observe-only authority");
  assert.match(runtimeText, /connection_policy: "explicit-operator-consent"/, "D profile must require explicit connection consent");
  assert.match(runtimeText, /runtime_copy_policy: "public-multiple-instances"/, "D profile must permit public runtime instances");
  assert.match(runtimeText, /canonical_authority_source: "onchain-owner-and-active-delegate"/, "D profile must bind canonical authority to chain state");
  const chunks = split(runtime);
  const dependencyLock = JSON.parse(fs.readFileSync(lockPath, "utf8"));

  fs.mkdirSync(outputRoot, { recursive: true });
  for (const old of fs.readdirSync(outputRoot)) {
    if (/^chunk-\d+\.js$/.test(old)) fs.unlinkSync(path.join(outputRoot, old));
  }
  fs.writeFileSync(path.join(outputRoot, "nfh-art-engine.js"), engine);
  fs.writeFileSync(path.join(outputRoot, "nfh-token-runtime.js"), runtime);
  chunks.forEach((chunk, index) => {
    fs.writeFileSync(path.join(outputRoot, `chunk-${String(index).padStart(2, "0")}.js`), chunk);
  });

  const manifest = {
    schema: "nfh-onchain-art/v1",
    status: "candidate-not-frozen",
    source: "03-PRODUCTION/site/sepolia/index.html portrait engine + 03-PRODUCTION/art/onchain-runtime-wrapper.js",
    runtime: hash(runtime),
    engine: hash(Buffer.from(engine)),
    wrapper: hash(Buffer.from(wrapper)),
    chunks: chunks.map((chunk, index) => ({ index, file: `chunk-${String(index).padStart(2, "0")}.js`, ...hash(chunk) })),
    dependency: {
      name: dependencyLock.dependency,
      sourceKeccak256: dependencyLock.source.keccak256,
      sourceBytes: dependencyLock.source.bytes,
      lock: "04-SMART-CONTRACT/onchain-dependency-lock.json"
    },
    runtimeControls: {
      Space: "replay the same permanent seed",
      M: "toggle sound",
      S: "download NFH_<tokenId>_<type>.png",
      F: "toggle fullscreen",
      D: "download NFH_<tokenId>_<type>.md as an inert, MCP-ready agent-lineage bootstrap"
    },
    invariants: [
      "No network request in the portrait engine or runtime wrapper",
      "No Math.random in the canonical portrait engine",
      "Space never changes the token seed or traits",
      "Audio begins only after a user gesture",
      "Downloads occur only in the client",
      "Canonical MCP and Skill URLs are inert Markdown data; connection requires explicit operator consent",
      "Public profile copies are non-authoritative instances; canonical control follows the onchain owner and active delegate"
    ]
  };
  fs.writeFileSync(path.join(outputRoot, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Built ${runtime.length} runtime bytes in ${chunks.length} immutable chunks (${manifest.runtime.keccak256}).`);

  const gunzip = fs.readFileSync(gunzipPath, "utf8").trim();
  assert.ok(gunzip.length > 5_000, "unexpected gunzip bootstrap length");
}

if (require.main === module) main();
module.exports = { extractEngine, hash, split };
