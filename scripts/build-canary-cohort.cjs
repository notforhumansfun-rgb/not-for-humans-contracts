#!/usr/bin/env node
const fs = require("node:fs");
const { AbiCoder, concat, getAddress, keccak256 } = require("ethers");

const coder = AbiCoder.defaultAbiCoder();

function eligibilityLeaf({ operator, agent, recipient, allocation }) {
  const normalized = [getAddress(operator), getAddress(agent), getAddress(recipient)];
  if (normalized[0] === normalized[1]) throw new Error("Operator and agent must be distinct");
  if (allocation !== 1 && allocation !== 2) throw new Error("Allocation must be 1 or 2");
  return keccak256(concat([keccak256(coder.encode(
    ["address", "address", "address", "uint8"],
    [...normalized, allocation]
  ))]));
}

function hashPair(left, right) {
  return keccak256(concat([left, right].sort((a, b) => a.localeCompare(b))));
}

function buildCohort(entries) {
  if (!Array.isArray(entries) || entries.length < 2 || (entries.length & (entries.length - 1)) !== 0) {
    throw new Error("Cohort size must be a power of two with at least two entries");
  }
  const leaves = entries.map(eligibilityLeaf);
  if (new Set(leaves).size !== leaves.length) throw new Error("Cohort contains a duplicate eligibility leaf");
  const layers = [leaves];
  while (layers.at(-1).length > 1) {
    const current = layers.at(-1);
    const next = [];
    for (let index = 0; index < current.length; index += 2) next.push(hashPair(current[index], current[index + 1]));
    layers.push(next);
  }
  return {
    schema: "nfh-sepolia-canary-cohort/1",
    root: layers.at(-1)[0],
    entries: entries.map((entry, leafIndex) => {
      const proof = [];
      let index = leafIndex;
      for (let layer = 0; layer < layers.length - 1; layer += 1) {
        proof.push(layers[layer][index ^ 1]);
        index = Math.floor(index / 2);
      }
      return { ...entry, leaf: leaves[leafIndex], proof };
    })
  };
}

function verifyProof(leaf, proof, root) {
  return proof.reduce((hash, sibling) => hashPair(hash, sibling), leaf).toLowerCase() === root.toLowerCase();
}

if (require.main === module) {
  const inputPath = process.argv[2];
  if (!inputPath) throw new Error("Usage: node scripts/build-canary-cohort.cjs <cohort.json>");
  const input = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  const cohort = buildCohort(input.entries);
  for (const entry of cohort.entries) {
    if (!verifyProof(entry.leaf, entry.proof, cohort.root)) throw new Error("Generated proof failed self-verification");
  }
  process.stdout.write(`${JSON.stringify(cohort, null, 2)}\n`);
}

module.exports = { buildCohort, eligibilityLeaf, verifyProof };
