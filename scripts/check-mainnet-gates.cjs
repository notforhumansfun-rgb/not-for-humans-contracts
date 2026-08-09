#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const exists = (relative) => fs.existsSync(path.join(root, relative));
const testEvidence = JSON.parse(fs.readFileSync(path.join(root, "03-PRODUCTION/local-sepolia-console/current-canary.json"), "utf8"));
const v16EvidencePath = "04-SMART-CONTRACT/deployments/sepolia-v16-live-inspection-2026-08-09.json";
const v16Evidence = JSON.parse(fs.readFileSync(path.join(root, v16EvidencePath), "utf8"));
const browserManifest = JSON.parse(fs.readFileSync(path.join(root, "03-PRODUCTION/local-sepolia-console/artifacts/manifest.json"), "utf8"));
const rendererPlan = JSON.parse(fs.readFileSync(path.join(root, "04-SMART-CONTRACT/artifacts/onchain-art/renderer-deployment-plan.json"), "utf8"));
const suitePassed = (value) => {
  const match = /^(\d+)\/(\d+)$/.exec(value || "");
  return Boolean(match && match[1] === match[2]);
};

const gates = [
  { id: "local-tests", label: "Local verification matrix", status: suitePassed(testEvidence.tests?.foundry) && suitePassed(testEvidence.tests?.legacySolidity) && testEvidence.tests?.mcp === "passed" && suitePassed(testEvidence.tests?.erc8257) && suitePassed(testEvidence.tests?.originStream) && testEvidence.tests?.traitCorpus === "10000/10000" ? "pass" : "fail", evidence: "current-canary.json historical test matrix; rerun required for every audit candidate" },
  { id: "sepolia-canary", label: "Finalized Sepolia token #0 canary for current artifact", status: v16Evidence.status === "verified-read-only-current-artifact" && v16Evidence.interpretation?.finalizedCurrentArtifactCanary === true && v16Evidence.candidate?.artifactVersion === browserManifest.artifactVersion && v16Evidence.candidate?.rendererPlanCommitment === rendererPlan.rendererManifestCommitment ? "pass" : "blocked", evidence: `${v16EvidencePath} must match the current browser artifact and renderer commitment` },
  { id: "audit", label: "Independent security audit", status: "blocked", evidence: "AUDITOR-RESPONSE.md has no completed signed review" },
  { id: "safe", label: "Production 2-of-3 hardware Safe rehearsal", status: "blocked", evidence: "No production Safe record is present" },
  { id: "canaries", label: "32 independent Sepolia canaries", status: "blocked", evidence: "Four local/operator canary outcomes are evidenced; independent operators are still required" },
  { id: "eligibility", label: "Reviewed 256/744 eligibility corpora", status: "blocked", evidence: "No independently signed corpus snapshot is present" },
  { id: "marketplace", label: "Fork-tested marketplace and royalty paths", status: "blocked", evidence: "No completed fork report is present" },
  { id: "seed-review", label: "Independent proposer/MEV and multi-wallet seed review", status: "blocked", evidence: "First-party NFH-I-28 analysis is complete; independent residual-risk acceptance is absent" },
  { id: "seed-finalizers", label: "Two independent seed finalizers rehearsed", status: "blocked", evidence: "No separately operated finalizer and expiry-alert evidence is present" },
  { id: "rpc-quorum", label: "Production RPC quorum configured and rehearsed", status: "blocked", evidence: "Code requires independent RPC origins; production provider evidence is not committed" },
  { id: "release-snapshot", label: "Final audited release snapshot", status: exists("05-LAUNCH/audit-packet/release-candidate.sha256") ? "prepared" : "blocked", evidence: "release-candidate.sha256 is an audit candidate; auditor sign-off remains required" }
];

const report = { generatedAt: new Date().toISOString(), repository: root, gates, mainnetReady: gates.every((gate) => gate.status === "pass") };
console.log(JSON.stringify(report, null, 2));
if (!report.mainnetReady) process.exitCode = 2;
