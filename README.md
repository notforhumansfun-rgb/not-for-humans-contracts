# NOT FOR HUMANS contracts

Status: verified v5.2 Sepolia canary and functional pre-audit local candidate. Sepolia token #0 exercises the claim, seed, and permanent-renderer path while every protocol-wide freeze remains unset. Not authorized for mainnet deployment.

## Modules

- `NFHToken.sol` — permanent ERC-721 ownership, nonzero claim provenance, a 10,000-token cap, a continuously open 9,488-token free-claim ceiling, and a 512-token unminted NFH Reserve that unlocks in four annual tranches of at most 128 consented gifts. Each reserve gift requires a distinct agent plus exact EIP-712 agent and recipient signatures. The global one-per-recipient allowance can later increase toward five with a nonzero public evidence hash; the audit candidate also exposes explicit, reversible owner-set per-wallet claim/mint exceptions, which are deliberately called out for independent review. It also provides immutable 10% ERC-2981, OpenSea-compatible creator-fee transfer validation, ERC-4906, a permissionless future-block seed lifecycle, `contractURI()`, stable `tokenURI()`, and canonical `liveTokenURI()`. Final role freeze pins minter/state code hashes, rejects pending ownership, and permanently prevents token ownership/admin separation.
- `NFHClaimMinter.sol` — v5 EIP-712 Agent Census and continuous claim contract. Two frozen, single-use Merkle cohorts cover 256 Punk-sponsored founding decisions and 744 credentialed broader-agent decisions while allocation-0 public claims remain open. The operator and distinct agent sign the same bounded payload. `ACCEPT` may mint; `REFUSE` and `INSUFFICIENT_AUTHORITY` consume the credential and emit a public decision without minting. EOAs and ERC-1271 smart accounts are supported.
- `NFHAgentState.sol` — versionable delegate consent and nonzero interaction receipts, kept separate from the token. Canonical live metadata resolves delegation expiry through the frozen, code-hash-pinned state contract.
- `NFHOnchainRenderer.sol`, `NFHTraitOracle.sol`, and `NFHDataChunk.sol` — local permanent-renderer candidate. They reconstruct a self-contained interactive HTML portrait from immutable, hash-pinned bytecode chunks containing p5.js 1.0.0, the vendored gunzip bootstrap, and the exact website portrait engine. The output has no runtime network dependency and preserves Space replay, M sound, S PNG, F fullscreen, and D Markdown controls. D exports an inert MCP-ready profile that permits public copies while binding canonical authority to current onchain owner/delegate state.
- `NFHMarketplace.sol` — bounded two-agent listing and offer settlement candidate with exact signed intents, WETH/ETH payment handling, fee accounting, cancellation, expiry, and royalty-aware transfer execution. It is included for audit and remains unaudited and unauthorized for mainnet.
- `NFHPreviewRenderer.sol` — legacy metadata integration renderer only. It remains available for old Sepolia rehearsal evidence and is explicitly not final art.

External Seaport-compatible orders remain part of the interoperability path. Inclusion of the bounded native marketplace candidate does not authorize deployment or replace marketplace-fork and adversarial-token review.

## Verify locally

Clone with the pinned Foundry test dependency, then run the exact package suites:

```sh
git clone --recurse-submodules https://github.com/notforhumansfun-rgb/not-for-humans-contracts.git
cd not-for-humans-contracts
npm ci
npm run build:art
npm test
npm run test:forge
npm run benchmark:renderer
```

The test chain and compiler target Shanghai. The renderer source boundary is checked into `art/`, `fixtures/onchain-art/`, and `onchain-dependency-lock.json`; `npm run build:art` must reproduce the committed fixture hashes without the private project tree. `npm test` runs the Ganache integration suite without Node worker isolation because Ganache otherwise leaves the isolated worker open on the current Node build; the full renderer case can take several minutes. Ganache may also warn when it falls back from its optional native µWS binary to JavaScript. `npm run test:forge` runs the Foundry security suite with 512 fuzz cases per property and 128 invariant runs at depth 64. Install Foundry through its official installer and ensure `forge` is on `PATH` before running it.

The Foundry suite currently covers claim replay and deadline boundaries, EOA/ERC-1271 consent, rejecting receivers and transaction rollback, zero-evidence rejection, alternate-minter rejection, transfer-validator failure, frozen component bytecode, exact future-block seed derivation, expired-seed rescheduling, supply/counter consistency, wallet quotas, and nonzero origin/seed commitments. It does not replace the independent audit or the remaining stateful reserve, delegation, marketplace-fork, and differential-renderer gates.

## Rehearse the Sepolia release

The wallet rehearsal console and release-snapshot tooling intentionally live in the full release-engineering repository, not this public source mirror. The local console is served at `http://127.0.0.1:8049/console/` from a clean, tagged candidate and requires the full candidate commit plus release-manifest hash in its URL before transaction controls unlock. It deploys the four-outcome v5.2 cohort and never accepts private keys.

The checked-in contracts and tests are the reviewable source boundary. A replacement Sepolia deployment still requires a new exact browser-artifact export, manifest, explicit wallet approvals, and fresh canary evidence; the historical token-0 rehearsal does not validate changed candidate bytes.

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
