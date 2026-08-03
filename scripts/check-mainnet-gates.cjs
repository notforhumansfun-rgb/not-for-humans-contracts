#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const exists = (relative) => fs.existsSync(path.join(root, relative));
const evidence = JSON.parse(fs.readFileSync(path.join(root, "03-PRODUCTION/local-sepolia-console/current-canary.json"), "utf8"));

const gates = [
  { id: "local-tests", label: "Local verification matrix", status: evidence.tests?.foundry === "16/16" && evidence.tests?.legacySolidity === "24/24" && evidence.tests?.mcp === "passed" && evidence.tests?.erc8257 === "3/3" && evidence.tests?.originStream === "7/7" && evidence.tests?.traitCorpus === "10000/10000" ? "pass" : "fail", evidence: "current-canary.json" },
  { id: "sepolia-canary", label: "Finalized Sepolia token #0 canary", status: evidence.status === "verified-finalized-permanent-art" && evidence.seedFinalized ? "pass" : "fail", evidence: "current-canary.json" },
  { id: "audit", label: "Independent security audit", status: "blocked", evidence: "AUDITOR-RESPONSE.md has no completed signed review" },
  { id: "safe", label: "Production 2-of-3 hardware Safe rehearsal", status: "blocked", evidence: "No production Safe record is present" },
  { id: "canaries", label: "32 independent Sepolia canaries", status: "blocked", evidence: "Four local/operator canary outcomes are evidenced; independent operators are still required" },
  { id: "eligibility", label: "Reviewed 256/744 eligibility corpora", status: "blocked", evidence: "No independently signed corpus snapshot is present" },
  { id: "marketplace", label: "Fork-tested marketplace and royalty paths", status: "blocked", evidence: "No completed fork report is present" },
  { id: "release-snapshot", label: "Final audited release snapshot", status: exists("05-LAUNCH/audit-packet/release-candidate.sha256") ? "prepared" : "blocked", evidence: "release-candidate.sha256 is an audit candidate; auditor sign-off remains required" }
];

const report = { generatedAt: new Date().toISOString(), repository: root, gates, mainnetReady: gates.every((gate) => gate.status === "pass") };
console.log(JSON.stringify(report, null, 2));
if (!report.mainnetReady) process.exitCode = 2;
