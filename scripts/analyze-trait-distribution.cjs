const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { keccak256, toUtf8Bytes } = require("ethers");
const { extractEngine } = require("./build-art-runtime.cjs");

const solidityRoot = path.resolve(__dirname, "..");
const projectRoot = path.resolve(solidityRoot, "..", "..");
const sitePath = path.join(projectRoot, "03-PRODUCTION", "site", "sepolia", "index.html");
const outputPath = path.join(projectRoot, "04-SMART-CONTRACT", "artifacts", "onchain-art", "distribution-study.json");
const sampleSize = 10_000;

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(
  `${extractEngine(fs.readFileSync(sitePath, "utf8"))}\nthis.__nfhGen=gen;`,
  sandbox
);

const categories = [
  ["Agent Type", (t) => t.type.name],
  ["Chassis", (t) => t.chassis.name],
  ["Personality", (t) => t.personality.name],
  ["Colorway", (t) => t.colorway.name],
  ["Voice", (t) => t.voice.name],
  ["Background", (t) => t.bg.name],
  ["Head Extension", (t) => t.ext.name],
  ["Eye Configuration", (t) => t.eyeCfg.name],
  ["Face Type", (t) => t.face.name],
  ["Portrait State", (t) => t.state.name],
  ["Tool Count", (t) => String(t.tools.length)],
  ["Memory Class", (t) => ["Shallow", "Standard", "Deep", "Persistent"][t.mem]],
  ["Kill Switch", (t) => t.hasKill ? "Present" : "Absent"],
  ["Face Accessory", (t) => t.acc.name],
  ["Collar", (t) => t.collar.name],
];

function increment(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

function sortedCounts(map) {
  return Object.fromEntries([...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

function cramersV(rows, leftIndex, rightIndex) {
  const leftValues = [...new Set(rows.map((row) => row[leftIndex]))];
  const rightValues = [...new Set(rows.map((row) => row[rightIndex]))];
  const leftCounts = new Map();
  const rightCounts = new Map();
  const cells = new Map();
  for (const row of rows) {
    increment(leftCounts, row[leftIndex]);
    increment(rightCounts, row[rightIndex]);
    increment(cells, `${row[leftIndex]}\u0000${row[rightIndex]}`);
  }
  let chiSquared = 0;
  for (const left of leftValues) {
    for (const right of rightValues) {
      const observed = cells.get(`${left}\u0000${right}`) || 0;
      const expected = leftCounts.get(left) * rightCounts.get(right) / rows.length;
      if (expected > 0) chiSquared += ((observed - expected) ** 2) / expected;
    }
  }
  const denominator = rows.length * Math.min(leftValues.length - 1, rightValues.length - 1);
  return denominator > 0 ? Math.sqrt(chiSquared / denominator) : 0;
}

const rows = [];
const marginalMaps = new Map(categories.map(([name]) => [name, new Map()]));
const toolCounts = new Map();
let invalidAutonomousKill = 0;
let invalidSentientKill = 0;

for (let tokenId = 0; tokenId < sampleSize; tokenId++) {
  const studySeed = keccak256(toUtf8Bytes(`NFH_DISTRIBUTION_STUDY_V1:${tokenId}`));
  const traits = sandbox.__nfhGen(studySeed);
  const row = categories.map(([, value]) => value(traits));
  rows.push(row);
  categories.forEach(([name], index) => increment(marginalMaps.get(name), row[index]));
  for (const tool of traits.tools) increment(toolCounts, tool.name);
  if (traits.type.k === "AUTO" && traits.hasKill) invalidAutonomousKill++;
  if (traits.type.k === "SENTIENT" && traits.hasKill) invalidSentientKill++;
}

assert.equal(rows.length, sampleSize);
assert.equal(invalidAutonomousKill, 0, "Autonomous Agent cannot carry a kill switch");
assert.equal(invalidSentientKill, 0, "Sentient Agent cannot carry a kill switch");

const correlations = [];
for (let left = 0; left < categories.length; left++) {
  for (let right = left + 1; right < categories.length; right++) {
    correlations.push({
      left: categories[left][0],
      right: categories[right][0],
      cramersV: Number(cramersV(rows, left, right).toFixed(6)),
    });
  }
}
correlations.sort((a, b) => b.cramersV - a.cramersV || a.left.localeCompare(b.left));

const report = {
  schema: "nfh-trait-distribution-study/v1",
  status: "candidate-not-frozen",
  generatedAt: new Date().toISOString(),
  methodology: {
    sampleSize,
    seedCorpus: "keccak256(UTF8('NFH_DISTRIBUTION_STUDY_V1:<tokenId>')) for tokenId 0..9999",
    limitation: "This deterministic corpus tests the renderer's sampler and correlations. Actual token seeds depend on future Ethereum block hashes, so these counts are not promised final collection supplies.",
    correlationMetric: "Cramer's V over categorical marginal tables; 0 indicates no observed association and 1 indicates complete association.",
  },
  marginals: Object.fromEntries(categories.map(([name]) => [name, sortedCounts(marginalMaps.get(name))])),
  tools: sortedCounts(toolCounts),
  enforcedCombinations: {
    autonomousWithKillSwitch: invalidAutonomousKill,
    sentientWithKillSwitch: invalidSentientKill,
  },
  strongestCorrelations: correlations.slice(0, 20),
  allPairwiseCorrelations: correlations,
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Analyzed ${sampleSize} deterministic candidate seeds; strongest Cramer's V ${correlations[0].cramersV} (${correlations[0].left} × ${correlations[0].right}).`);
console.log(`Agent Type counts: ${JSON.stringify(report.marginals["Agent Type"])}.`);
console.log(`Wrote ${outputPath}.`);
