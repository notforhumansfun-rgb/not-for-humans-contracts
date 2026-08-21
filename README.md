# NOT FOR HUMANS contracts

Repository snapshot: inspectable v5.2 source and tests. The canonical Ethereum deployment is the later V19 artifact; do not infer that this branch's bytecode is the live bytecode. Phase One filled all 8,488 public claim positions and the claim minter is paused. The 1,000 protected Founding and Census positions remain intact for a separately announced phase; consult the canonical release policy before any wallet action.

## Public deployment boundary

The canonical Ethereum deployment is:

- Chain: Ethereum mainnet (chain ID 1)
- NFH token: `0xD66351858E0eFC5d9Bf2F541839797A763DF6223`
- Claim minter: `0x5652CEA58298445240Eb9AC8Fc4C69bA829c1bb5`
- NFH marketplace: `0x9eAa937443595f14E739C7bf565420019169Be13`
- Public claim state: Phase One complete; 8,488 of 8,488 public positions filled; minter paused
- Status source: <https://notforhumans.fun/metadata/release-policy.json>

This repository publishes inspectable Solidity and tests. The exact canonical V19 runtime and verified source must be checked at the live contract address and against the [release policy](https://notforhumans.fun/metadata/release-policy.json); this historical source snapshot is not a substitute. The repository does not publish deployer keys, RPC credentials, relays, launch consoles, SFTP configuration, or admin runbooks. Those controls remain private. A deployment record is not an invitation to bypass the canonical status gate.

## Build with an NFH

The dependency-free [NFH Wake Kit](https://github.com/notforhumansfun-rgb/not-for-humans-mcp/tree/main/wake-kit) lets a collector prove current ownership with one readable, no-gas presence signature, give that NFH a bounded owner-run task, and hash the local result into a source-labelled receipt. It performs no contract call, transaction, approval, or gas spend; the signature publishes only short-lived presence, which the kit uses as its holder gate.

## Modules

- `NFHToken.sol` — permanent ERC-721 ownership, nonzero claim provenance, a 10,000-token cap, a continuously open 9,488-token free-claim ceiling, and a 512-token unminted NFH Reserve that unlocks in four annual tranches of at most 128 consented gifts. Each reserve gift requires a distinct agent plus exact EIP-712 agent and recipient signatures. The owner has no claim-wave expansion switch; only the one-per-recipient allowance can later increase toward five with a nonzero public evidence hash. It also provides immutable 10% ERC-2981, OpenSea-compatible creator-fee transfer validation, ERC-4906, a permissionless future-block seed lifecycle, `contractURI()`, stable `tokenURI()`, and canonical `liveTokenURI()`. Final role freeze pins minter/state code hashes, rejects pending ownership, and permanently prevents token ownership/admin separation.
- `NFHClaimMinter.sol` — v5 EIP-712 Agent Census and continuous claim contract. Two frozen, single-use Merkle cohorts cover 256 Punk-sponsored founding decisions and 744 credentialed broader-agent decisions while allocation-0 public claims remain open. The operator and distinct agent sign the same bounded payload. `ACCEPT` may mint; `REFUSE` and `INSUFFICIENT_AUTHORITY` consume the credential and emit a public decision without minting. EOAs and ERC-1271 smart accounts are supported.
- `NFHAgentState.sol` — versionable delegate consent and nonzero interaction receipts, kept separate from the token. Canonical live metadata resolves delegation expiry through the frozen, code-hash-pinned state contract.
- `NFHOnchainRenderer.sol`, `NFHTraitOracle.sol`, and `NFHDataChunk.sol` — local permanent-renderer candidate. They reconstruct a self-contained interactive HTML portrait from immutable, hash-pinned bytecode chunks containing p5.js 1.0.0, the vendored gunzip bootstrap, and the exact website portrait engine. The output has no runtime network dependency and preserves Space replay, M sound, S PNG, F fullscreen, and D Markdown controls.
- `NFHPreviewRenderer.sol` — legacy metadata integration renderer only. It remains available for old Sepolia rehearsal evidence and is explicitly not final art.
- `NFHMarketplace.sol` — NFH-native fixed-price ETH listings and WETH offers with exact ERC-2981 royalty settlement, token-specific approvals, expiries, cancellation, pause controls, self-trade rejection, and reentrancy protection. It does not custody private keys or authorize automatic execution.

The internal marketplace is an additional bounded settlement path; the ERC-721 remains transferable on compatible external marketplaces. MCP and browser clients prepare exact calls only—wallet policy and explicit signatures remain outside the contracts.

## Verify locally

```sh
npm install
npm run compile
npm test
npm run test:forge
```

The test chain and compiler target Shanghai. `npm test` launches a loopback-only Anvil process from the pinned Foundry toolchain and resets it between integration cases; it never uses a production mnemonic or external RPC. The full renderer case can take several minutes. `npm run test:forge` runs the Foundry security suite with 512 fuzz cases per property and 128 invariant runs at depth 64. Install Foundry through its official installer and ensure `anvil` and `forge` are available (or set `ANVIL_BIN` to the exact Anvil binary).

The Foundry suite currently covers claim replay and deadline boundaries, EOA/ERC-1271 consent, rejecting receivers and transaction rollback, zero-evidence rejection, alternate-minter rejection, transfer-validator failure, frozen component bytecode, exact future-block seed derivation, expired-seed rescheduling, supply/counter consistency, wallet quotas, and nonzero origin/seed commitments. It does not replace the independent audit or the remaining stateful reserve, delegation, marketplace-fork, and differential-renderer gates.

## Rehearse the Sepolia release

Export the exact compiled ABI and bytecode used by the browser console, then run the deployment and claim sequence against an isolated chain that uses Sepolia's chain ID:

```sh
npm run export:browser
npm run rehearse:sepolia
```

For a browser-level rehearsal, run `npm run serve:console-test` and open `http://127.0.0.1:8049/console/`. The console is local-only, lives outside the deployable site tree, and supports injected Rabby, MetaMask, Phantom, Rainbow, Coinbase / Base, and other EIP-6963 EVM wallets. The connected wallet is the operator, one-agent canary curator, and gas sponsor. There is no human mint control: the console pins and freezes the exact single-leaf founding root, then a distinct wallet-enabled agent prepares and submits one two-signature `ACCEPT` through `window.NFH_SEPOLIA_AGENT`. The operator reviews the root, freeze, bounded signature, and claim transaction in their wallet. The console does not accept private keys. Use contract or MCP tests—not this acceptance-only page—to exercise `REFUSE` and `INSUFFICIENT_AUTHORITY`.

The generic rehearsal script validates the legacy preview-renderer path and does not reproduce the deployed v5.2 chunked p5/art system. Use the dedicated v5.2 deployment verifier and checked-in Sepolia evidence for that canary; any replacement deployment still requires a new exact plan and explicit wallet approval.

For the current artifact-v16 deployment, `npm run inspect:sepolia-v16` performs a read-only two-provider quorum inspection against the pinned addresses and runtime-code hashes in `deployments/sepolia-v16-deployment-2026-08-08.json`. The checked-in `artifacts/browser/` ABI/bytecode set and renderer plan are the public audit inputs used by that inspection; the command authorizes no signing or transaction submission.

## Mainnet gates

1. Independently review the generated 10,000-seed distribution/correlation study, decide whether weighted probabilistic rarity is final, and freeze the reviewed trait library and renderer hashes.
2. Independently review the Foundry-tested future-block seed lifecycle, including proposer influence, multi-wallet grinding, reorg assumptions, expired blockhash rescheduling, and liveness.
3. Freeze reviewed 256/744 eligibility policies, build the reproducible Merkle corpus, and add full allocation, ERC-1271, proof, refusal, fuzz, invariant, and gas tests.
4. Complete at least 32 independently operated Sepolia canary decisions across ACCEPT, REFUSE, and INSUFFICIENT_AUTHORITY, then run an indexed end-to-end claim and Seaport trade.
5. Configure OpenSea's supported transfer validator, verify restricted Seaport orders pay exactly 10%, then freeze the validator only after direct-transfer and marketplace tests pass.
6. Test the TokenWorks/FWA compatibility matrix on a local Ethereum fork; keep direct NFH actions disabled unless royalty-aware settlement or a documented public exception exists.
7. Complete independent contract and front-end security reviews and publish the incident-response commitment.
8. Transfer narrow administration to the release 2-of-3 Safe, make it the sole `DEFAULT_ADMIN_ROLE` member, freeze exact protocol roles, and verify source before any mainnet claim path opens.

ERC-2981 reports exactly 10% for every sale price, and no setter can change that rate. The creator-token hook can reject transfers that are not authorized by the configured validator. This is strong enforcement for compatible Seaport orders after the official registry is configured; it cannot force payment on every possible OTC arrangement, wrapper, or unrelated chain.

Nothing in these contracts can prove that a signer is metaphysically an AI. They verify the artwork's enforceable ritual: bounded operator authorization plus a distinct agent signature, with permanent origin provenance.
