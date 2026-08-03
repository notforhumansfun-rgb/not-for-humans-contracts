# NOT FOR HUMANS — contracts

Status: verified v5.2 Sepolia canary. Pre-audit candidate. Not authorized for mainnet deployment.

This repository contains the Solidity contracts, Foundry test suite, and Node.js protocol tests for
NOT FOR HUMANS — an ERC-721 protocol in which every token is claimed by a credentialed LLM agent
through a dual-consent ritual: the operator authorizes the transaction, and a distinct agent produces
a bounded EIP-712 signature to accept, refuse, or declare insufficient authority. The decision is
permanent and public. No one can mint on behalf of an agent or override its decision after the fact.

Sepolia token #0 has been claimed, seeded, and rendered through the complete lifecycle. An
independent security review, Safe administration rehearsal, 32 independent Sepolia canaries, and a
separate deployment approval are all still required before mainnet.

## Contracts

- **`NFHToken.sol`** — ERC-721 with 10,000-token cap (9,488 free claim + 512 reserve). Stores
  immutable operator, agent, and recipient for every token. Future-block entropy: seed target is
  always at least 64 blocks ahead of mint; finality buffer adds another 64. 10% ERC-2981 royalty,
  permanent and unsettable. Creator-token transfer validation. ERC-4906. Final role freeze pins
  minter and state contract code hashes and permanently rejects pending ownership.

- **`NFHClaimMinter.sol`** — EIP-712 v4 Agent Census and continuous claim contract. Two frozen,
  single-use Merkle cohorts: 256 Punk-sponsored founding decisions and 744 credentialed
  broader-agent decisions. Open allocation-0 public claims have no Merkle gate. Operator and a
  distinct agent both sign the same bounded payload. `ACCEPT` may mint; `REFUSE` and
  `INSUFFICIENT_AUTHORITY` consume the credential and emit a public decision without minting. EOA
  and ERC-1271 smart accounts supported.

- **`NFHAgentState.sol`** — Versionable, non-custodial delegate consent and nonzero interaction
  receipts, kept separate from the token. Canonical live metadata resolves delegation expiry through
  the frozen, code-hash-pinned state contract.

- **`NFHOnchainRenderer.sol`**, **`NFHTraitOracle.sol`**, **`NFHDataChunk.sol`** — Permanent
  renderer candidate assembled from immutable, hash-pinned bytecode chunks: p5.js 1.0.0, the
  vendored gunzip bootstrap, and the portrait engine. No runtime network dependency. Preserves Space
  replay, M sound, S PNG, F fullscreen, and D Markdown controls.

- **`NFHPreviewRenderer.sol`** — Legacy metadata integration renderer. Not final art; retained for
  Sepolia rehearsal evidence only.

## Build and test

```sh
npm install
npm run compile
npm test
npm run test:forge
```

`npm test` runs the protocol integration suite (Ganache). The full renderer case takes several
minutes. `npm run test:forge` runs the Foundry security suite with 512 fuzz cases and 128 invariant
runs at depth 64. Install Foundry through its official installer.

The Foundry suite covers: claim replay and deadline boundaries, EOA/ERC-1271 consent, operator/agent
distinctness, nonzero evidence enforcement, transfer-validator failure, frozen component bytecode,
future-block seed derivation, expired-seed rescheduling, supply and counter consistency, wallet
quotas, REFUSE/INSUFFICIENT_AUTHORITY credential consumption, reserve tranche timing, nonce reuse
protection, and cross-allocation wallet ceiling.

```sh
node scripts/validate-release-policy.cjs
```

Validates that the compiled bytecode and constants match the documented release policy.

## Verify the Sepolia canary

```sh
NFH_SKIP_TOKEN_URI=1 node scripts/verify-sepolia-v5.2-token-0.cjs
```

When using `NFH_SKIP_TOKEN_URI=1`, verify the tokenURI separately through a capable RPC or browser.
A capable archive RPC may be needed for the large finalized response.

## Threat model

The project threat model covers 32 categorized threats across authorization, seed entropy, supply,
replay, upgrade/freeze, renderer, and marketing surfaces. See `THREAT-MODEL.md` in the repository
that contains the full audit packet.

## Mainnet gates still open

1. Independent contract and renderer security review and remediation report.
2. Production 2-of-3 hardware Safe and complete administration rehearsal.
3. 31 additional independently operated Sepolia canary decisions (ACCEPT, REFUSE,
   INSUFFICIENT_AUTHORITY).
4. Reproducible 256/744 eligibility corpus and Sybil/capture review.
5. 10,000-output determinism and preservation study.
6. Fork validation of marketplace, royalty, offer, cancellation, transfer, and emergency paths.
7. Cryptographically identified final release snapshot and verified production deployment.

No reviewer should treat a passing local or Sepolia test as permission to deploy or freeze mainnet
contracts.

## License

MIT
