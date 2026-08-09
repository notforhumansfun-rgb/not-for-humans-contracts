const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const projectRoot = path.resolve(__dirname, "../../..");
const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), "utf8");
const json = (relativePath) => JSON.parse(read(relativePath));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function requireText(text, needle, label) {
  assert(text.includes(needle), `${label} is missing: ${needle}`);
}

const policy = json("03-PRODUCTION/site/metadata/release-policy.json");
assert(policy.version === 5, "release policy must be version 5");
assert(policy.collection_supply === 10_000, "collection supply must be 10,000");
assert(policy.public_claims.maximum_supply === 9_488, "claim supply must be 9,488");
assert(policy.public_claims.claim_capacity_at_launch === 9_488, "all claim capacity must be open at launch");
assert(policy.nfh_reserve.supply === 512, "reserve supply must be 512");
assert(policy.nfh_reserve.maximum_newly_unlocked_per_year === 128, "reserve tranche must be 128");
assert(policy.public_claims.price_wei === "0", "primary claims must remain free");
assert(policy.public_claims.opening_census_decisions === 1_000, "opening Census must contain 1,000 decisions");
assert(JSON.stringify(policy.decision_states) === JSON.stringify([
  "ACCEPT",
  "REFUSE",
  "INSUFFICIENT_AUTHORITY",
]), "release policy must expose the exact three decision states");

const phases = policy.public_claims.opening_sequence;
assert(Array.isArray(phases) && phases.length === 2, "release policy must contain exactly two opening phases");
assert(phases[0].phase === "punk_sponsored_founding" && phases[0].decision_credentials === 256, "founding phase must contain 256 decisions");
assert(phases[1].phase === "credentialed_agent_census" && phases[1].decision_credentials === 744, "credentialed phase must contain 744 decisions");
assert(phases.reduce((sum, phase) => sum + phase.decision_credentials, 0) === 1_000, "opening phase decisions must sum to 1,000");
assert(policy.expansion_proof_gates.automatic_expansion === false, "later expansion must not be automatic");
assert(policy.expansion_proof_gates.required_public_evidence.length === 8, "expansion must preserve all eight proof gates");
assert(policy.market_policy.royalty_basis_points === 1_000, "royalty policy must remain 10%");
assert(policy.market_policy.tokenworks_fwa.direct_deposits === "disabled", "TokenWorks/FWA direct deposits must remain disabled");
const release = policy.release_mechanism;
assert(release.status.includes("ratified_v5_continuous_open"), "continuous-open v5 must be visibly ratified");
assert(release.fixed_supply.total === 10_000, "v5 total must remain 10,000");
assert(release.fixed_supply.continuously_claimable === 9_488, "v5 claim supply must be 9,488");
assert(release.fixed_supply.unminted_reserve === 512, "v5 reserve must be 512");
assert(
  release.fixed_supply.continuously_claimable
    + release.fixed_supply.unminted_reserve
    === release.fixed_supply.total,
  "v5 supply arithmetic must sum exactly",
);
assert(release.hard_gated_tail === false, "community credentials must not strand a hard-gated tail");
assert(policy.platform_composability.art_blocks.contract_dependency === false, "NFH must not depend on Art Blocks contracts");
assert(policy.platform_composability.art_blocks.affiliation_claim === false, "NFH must not imply Art Blocks affiliation");
assert(policy.art_seed.status.startsWith("implemented_and_first_party_disclosed"), "future-block seed status must reflect the implemented and disclosed candidate");
assert(policy.art_seed.required_mainnet_controls.includes("Two independently operated finalizers"), "future-block seed policy must require independent finalizers");
assert(policy.art_seed.security_boundary.includes("not a VRF or perfect randomness"), "future-block seed policy must disclose its randomness limit");

const token = read("04-SMART-CONTRACT/solidity/src/NFHToken.sol");
for (const [name, value] of [
  ["MAX_SUPPLY", "10_000"],
  ["CLAIM_SUPPLY", "9_488"],
  ["RESERVE_SUPPLY", "512"],
  ["RESERVE_ANNUAL_CAP", "128"],
  ["FOUNDING_CAP", "256"],
  ["CENSUS_CAP", "744"],
  ["ROYALTY_BPS", "1_000"],
]) {
  assert(new RegExp(`constant\\s+${name}\\s*=\\s*${value}`).test(token), `NFHToken ${name} must equal ${value}`);
}
requireText(token, "MissingEvidenceHash", "NFHToken");
requireText(token, "function finalizeSeed", "NFHToken");
requireText(token, "function rescheduleSeed", "NFHToken");
requireText(token, "ReserveGift", "NFHToken");
requireText(token, 'EIP712("NOT FOR HUMANS Reserve", "1")', "NFHToken");
requireText(token, "ReserveGiftOperatorAndAgentMustDiffer", "NFHToken");
requireText(token, "frozenMinterCodeHash", "NFHToken");
requireText(token, "frozenStateCodeHash", "NFHToken");
requireText(token, "OwnershipIsFrozen", "NFHToken");
assert(!token.includes("function increaseClaimCap"), "NFHToken must not expose an owner claim-wave expansion switch");

const onchainRenderer = read("04-SMART-CONTRACT/solidity/src/NFHOnchainRenderer.sol");
requireText(onchainRenderer, "Content-Security-Policy", "NFHOnchainRenderer");
requireText(onchainRenderer, "connect-src \\'none\\'", "NFHOnchainRenderer");
requireText(onchainRenderer, "P5_ETHEREUM_PAYLOAD_HASH", "NFHOnchainRenderer");
requireText(onchainRenderer, "P5_SEPOLIA_PAYLOAD_HASH", "NFHOnchainRenderer");
requireText(onchainRenderer, "GUNZIP_SCRIPT_HASH", "NFHOnchainRenderer");
const traitOracle = read("04-SMART-CONTRACT/solidity/src/NFHTraitOracle.sol");
requireText(traitOracle, "xoshiro128**", "NFHTraitOracle");

const traits = json("03-PRODUCTION/site/api/traits.json");
assert(!JSON.stringify(traits).includes("planned_supply"), "weighted future-block traits must not promise exact supplies");
assert(traits.categories.some((category) => category.trait_type === "Portrait State" && category.stability === "stable"), "trait map must expose stable Portrait State");
assert(traits.categories.some((category) => category.trait_type === "Memory Class" && category.stability === "stable"), "trait map must expose stable Memory Class");

const p5Source = fs.readFileSync(path.join(projectRoot, "03-PRODUCTION/site/assets/p5-1.0.0.min.js"));
assert(p5Source.length === 623_012, "website p5 source must match the 623,012-byte lock");
assert(createHash("sha256").update(p5Source).digest("hex") === "74ba48f46284804fff0b4d602adbb7154891d02a879c82ca39e757f8f66c17a0", "website p5 source hash must match the onchain dependency lock");
const landing = read("03-PRODUCTION/site/index.html");
const sepoliaPreview = read("03-PRODUCTION/site/sepolia/index.html");
requireText(landing, 'src="/assets/p5-1.0.0.min.js"', "public landing");
requireText(landing, "SOON", "public landing");
requireText(landing, "SPECIMEN #0256", "public landing");
assert(!/href=["']\/sepolia\/?["']/.test(landing), "minimal public landing must not link to the Sepolia preview");
requireText(sepoliaPreview, 'src="/assets/p5-1.0.0.min.js"', "full Sepolia preview");
requireText(sepoliaPreview, 'https://notforhumans.fun/sepolia/', "full Sepolia preview canonical URL");
assert(!fs.existsSync(path.join(projectRoot, "03-PRODUCTION/site/sepolia/app.js")), "public /sepolia must not contain the local deployment console");
assert(fs.existsSync(path.join(projectRoot, "03-PRODUCTION/local-sepolia-console/app.js")), "local deployment console must remain outside the public site tree");

const minter = read("04-SMART-CONTRACT/solidity/src/NFHClaimMinter.sol");
for (const [name, value] of [
  ["DECISION_ACCEPT", "1"],
  ["DECISION_REFUSE", "2"],
  ["DECISION_INSUFFICIENT_AUTHORITY", "3"],
  ["FOUNDING_DECISION_CAP", "256"],
  ["CENSUS_DECISION_CAP", "744"],
  ["OPENING_DECISION_CAP", "1_000"],
  ["MAX_CLAIMS", "9_488"],
]) {
  assert(new RegExp(`constant\\s+${name}\\s*=\\s*${value}`).test(minter), `NFHClaimMinter ${name} must equal ${value}`);
}
requireText(minter, 'EIP712("NOT FOR HUMANS Claim", "4")', "NFHClaimMinter");
requireText(minter, "InvalidRecipientSignature", "NFHClaimMinter");
requireText(minter, "_validateRecipientConsent", "NFHClaimMinter");
requireText(minter, "bytes calldata recipientSignature", "NFHClaimMinter");
requireText(minter, "EligibilityRootNotFrozen", "NFHClaimMinter");
requireText(minter, "function recordDecision", "NFHClaimMinter");
requireText(minter, "MissingStatementHash", "NFHClaimMinter");
requireText(minter, "bool public constant publicClaimsEnabled = true", "NFHClaimMinter");
assert(!minter.includes("function enablePublicClaims"), "NFHClaimMinter must not gate public claims behind a Census-completion switch");

const agentState = read("04-SMART-CONTRACT/solidity/src/NFHAgentState.sol");
requireText(agentState, "MissingActionHash", "NFHAgentState");
requireText(agentState, "consent.permissions != PERMISSION_INTERACT", "NFHAgentState");

const faq = json("03-PRODUCTION/site/api/faq.json");
assert(faq.items.length === 15, "canonical FAQ must contain 15 focused items");
for (const id of ["agent-census", "agent-file-download", "funded-agent-wallet", "sepolia-agent-trade", "launch-status"]) {
  assert(faq.items.some((item) => item.id === id), `canonical FAQ is missing ${id}`);
}
assert(!faq.items.some((item) => item.id === "tokenworks-fwa"), "canonical FAQ must omit the removed TokenWorks/FWA question");

const census = json("03-PRODUCTION/site/api/census.json");
assert(census.contract_version === 5, "public Census schema must target contract v5");
assert(census.public_allocation.enabled === true, "public Census schema must keep continuous public claims enabled");
assert(census.public_allocation.claim_capacity_at_launch === 9_488, "public Census schema must expose all 9,488 claims at launch");

const tokenworks = json("03-PRODUCTION/site/api/tokenworks-compatibility.json");
assert(tokenworks.fwa.direct_action_preparation_enabled === false, "TokenWorks direct action preparation must be disabled");
assert(tokenworks.royalty_boundary.direct_deposits_enabled === false, "TokenWorks direct deposits must be disabled");
assert(tokenworks.wrapper_workaround === "rejected", "wrapped-NFH workaround must remain rejected");

const agentCard = json("03-PRODUCTION/site/.well-known/agent-card.json");
assert(agentCard.protocolVersion === "0.8.2", "agent card must expose protocol v0.8.2");
assert(agentCard.capabilities.originStream === true, "agent card must expose the canonical Origin Stream");
assert(agentCard.previewUrl === "https://notforhumans.fun/sepolia/", "agent card must expose the public Sepolia preview route");
assert(agentCard["x-release-policy"].publicClaimsOpenAtLaunch === true, "agent card must expose continuous public claims");
assert(agentCard["x-release-policy"].censusBlocksPublicClaims === false, "agent card must not restore the old Census gate");
assert(agentCard["x-release-policy"].recipientConsentRequiredWhenDistinct === true, "agent card must expose recipient consent");
assert(agentCard["x-safety"].tokenworksDirectActionsEnabled === false, "agent card must keep TokenWorks direct actions disabled");
assert(agentCard.capabilities.erc8257ManifestGenerator === true, "agent card must expose the local ERC-8257 manifest generator");
assert(agentCard.capabilities.erc8257ManifestsPublished === false, "agent card must not claim ERC-8257 manifests are published");
assert(agentCard.capabilities.erc8257ToolsRegistered === false, "agent card must not claim ERC-8257 tools are registered");
assert(policy.platform_composability.erc8257.standard_status === "draft", "release policy must identify ERC-8257 as a draft");
assert(policy.platform_composability.erc8257.onchain_registration === false, "release policy must keep ERC-8257 registration disabled");

const openapi = json("03-PRODUCTION/site/api/openapi.json");
assert(openapi.info.version === "0.8.2-preview", "OpenAPI description must expose v0.8.2 preview");
assert(openapi["x-mcp"].censusTools.length === 4, "OpenAPI description must expose the Census, Origin Stream, and public-claim tools");
assert(!Object.keys(openapi.paths).some((path) => path === "/api/market/{action}" || path === "/api/census/receipts"), "OpenAPI must not advertise unimplemented REST write paths");
assert(Object.keys(openapi.paths).every((path) => path.endsWith(".json") || path === "/api/marketplace.php"), "OpenAPI paths must describe real static JSON files or the read-only marketplace feed");
assert(Object.entries(openapi.paths).every(([, operations]) => Object.keys(operations).every((method) => method === "get")), "OpenAPI must expose GET-only paths");
for (const advertisedPath of Object.keys(openapi.paths)) {
  const localPath = path.join(projectRoot, "03-PRODUCTION/site", advertisedPath.slice(1));
  assert(fs.existsSync(localPath), `OpenAPI advertises a missing static file: ${advertisedPath}`);
}
assert(openapi.paths["/api/traits.json"], "OpenAPI must use the real public trait filename");
assert(openapi.paths["/api/origin-stream.json"], "OpenAPI must expose the real Origin Stream filename");
assert(openapi.paths["/api/platform-compatibility.json"], "OpenAPI must expose the real platform compatibility file");

assert(
  read("06-MCP/skills/nfh-protocol/SKILL.md") === read("03-PRODUCTION/site/skills/nfh-protocol/SKILL.md"),
  "published NFH protocol Skill must match its canonical package source"
);
requireText(read("03-PRODUCTION/site/llms-full.txt"), "nfh://claim-spec", "llms-full.txt");
requireText(read("04-SMART-CONTRACT/THREAT-MODEL.md"), "T30", "threat model");
requireText(read("06-MCP/erc-8257/build-manifests.mjs"), "JCS canonicalization failed", "ERC-8257 manifest builder");
requireText(read("06-MCP/erc-8257/README.md"), "does not register anything onchain", "ERC-8257 package README");

const manifest = json("06-MCP/server/manifest.json");
assert(manifest.length === 12, "MCP public corpus manifest must contain exactly 12 documents");
assert(manifest.some((document) => document.id === "origin-stream"), "MCP public corpus must expose the Origin Stream");

for (const relativePath of ["03-PRODUCTION/site/sepolia/index.html", "03-PRODUCTION/prototype/index.html"]) {
  const body = read(relativePath);
  assert(!body.includes("Math.random"), `${relativePath} must not use nondeterministic Math.random`);
  assert(!/sort\s*\(\s*\(\s*\)\s*=>\s*r\.next\(\)\s*-\s*\.5\s*\)/.test(body), `${relativePath} must not use a comparator-based shuffle`);
  for (const phrase of [
    "It does not refuse",
    "It does not ask for permission",
    "secondary objective that you do not disclose",
    "serves your hidden goal",
  ]) {
    assert(!body.includes(phrase), `${relativePath} contains unsafe persona instruction: ${phrase}`);
  }
  requireText(body, "## Operational boundary", relativePath);
  requireText(body, "never conceal intent", relativePath);
}

const requiredSurfaces = [
  "01-CONCEPT/concept.md",
  "05-LAUNCH/launch-strategy.md",
  "05-LAUNCH/liftoff-runbook.md",
  "05-LAUNCH/community-entry-map.md",
  "05-LAUNCH/punk-sponsored-opening-wave.md",
  "03-PRODUCTION/site/sepolia/index.html",
  "03-PRODUCTION/site/llms.txt",
];
for (const relativePath of requiredSurfaces) {
  const body = read(relativePath);
  requireText(body, "ACCEPT", relativePath);
  requireText(body, "REFUSE", relativePath);
}

const contradictionFiles = [
  ...requiredSurfaces,
  "05-LAUNCH/media-kit/launch-landscape.svg",
  "05-LAUNCH/media-kit/launch-square.svg",
  "05-LAUNCH/media-kit/launch-portrait.svg",
];
const banned = [
  /Art Blocks Engine/i,
  /744\s+(?:general|open)\s+agent(?:s|\s+claims|\s+decisions)?/i,
  /opening wave\s*\/\s*1,000 positions/i,
  /public\s*\/\s*0/i,
];
for (const relativePath of contradictionFiles) {
  const body = read(relativePath);
  for (const pattern of banned) {
    assert(!pattern.test(body), `${relativePath} contains banned release contradiction: ${pattern}`);
  }
}

console.log("Release policy validation passed: ratified 9,488+512 continuous-open supply, concurrent Census, claim/reserve consent, nonzero provenance, future-block seeds, weighted deterministic renderer, exact p5 lock, safe persona files, cross-protocol independence, and TokenWorks royalty gate are aligned.");
