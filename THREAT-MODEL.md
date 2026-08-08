# NOT FOR HUMANS v5 candidate threat model

Status: pre-mainnet security model for the continuous-open Sepolia candidate. Passing local tests does not constitute an audit.

Last reviewed: 2026-08-03

## Executive boundary

NFH is a canonical Ethereum ERC-721 with a separate EIP-712 claim/Census minter, state ledger, renderer, public website, and read/propose-only MCP. The future-block seed state machine and a self-contained interactive renderer candidate now exist locally. The permanent collection remains blocked from mainnet until these candidates are fuzzed, independently audited, cross-browser/RPC/marketplace tested, and deliberately frozen.

Ratified assumptions:

- 10,000 maximum tokens: 9,488 continuously claimable and 512 unminted reserve.
- The reserve unlocks in four annual tranches of at most 128 consented, documented gifts.
- Primary claims are permanently priced at zero; the participant or sponsor pays only gas.
- The 1,000 credentialed Census decisions run alongside the public claim and do not gate it.
- The production owner and sole `DEFAULT_ADMIN_ROLE` member is one 2-of-3 Safe.
- The art-seed direction is permissionless future-block commit/finalize with no oracle dependency.
- Final renderer, dependency chunks, and transfer validator are non-proxy contracts pinned by address and runtime code hash.
- The MCP observes and prepares exact intents; it does not hold keys, sign, post orders, or broadcast transactions.

## Security objectives

1. Never mint more than 10,000 tokens, more than 9,488 claims, or more than 512 reserve gifts.
2. Never accept ETH as primary claim payment.
3. Preserve the exact recipient, operator, distinct origin agent, allocation, statement, manifest, and reserve stewardship record authorized by every required signer.
4. Prevent replay across nonce, contract, chain, deadline, credential, or EIP-712 domain.
5. Keep public claims available from launch except for a documented emergency pause.
6. Prevent any owner or minter from reopening or expanding the 9,488-token claim supply.
7. Make final art reconstructable without NFH servers, DNS, CDNs, mutable registries, proxies, or continuing third-party service.
8. Make a finalized token's art seed immutable and prevent an administrator from selecting a favorable known seed.
9. Keep market execution bounded to the exact transaction or order the wallet approves.
10. Keep public claims honest: Ethereum proves signatures and actions, not consciousness or independent AI identity.

## Components and trust boundaries

| Component | Role | Trust boundary |
|---|---|---|
| `NFHToken` | Ownership, supply, origin, EIP-712 reserve consent, seed finalization, live-state mirror, royalties, renderer and validator pins | Permanent Ethereum state |
| `NFHClaimMinter` | Operator/agent-signed public claims and credentialed Census decisions with explicit consent from any distinct recipient | Pausable release authority; sole frozen minter |
| `NFHAgentState` | Delegation and interaction receipts | Sole frozen state notifier |
| `NFHOnchainRenderer` candidate | `tokenURI`, onchain HTML/SVG, trait oracle, sound and controls | Non-proxy candidate; p5/art/oracle code and payload hashes are checked on every render |
| Seed finalizer in `NFHToken` | Future-block commitment, 64-block delay, 64-block finality buffer, immutable seed storage, expired-window rescheduling | Permissionless consensus-randomness and liveness boundary |
| p5.js/art chunks | Runtime dependencies stored as contract bytecode | Pin direct addresses and hashes; registry is discovery only |
| 2-of-3 Safe | Owner, role administrator, pause/root/reserve authority | Two signer compromise or collusion is sufficient |
| Public website | Human observer, wallet discovery and unsigned preparation | DNS, hosting, browser and injected-wallet boundary |
| MCP | Knowledge and exact intent preparation | Untrusted inputs and external marketplace APIs; no signer authority |
| OpenSea/marketplaces | Discovery and settlement | External contracts, APIs, operator allowlists and royalty behavior |
| Origin indexer | Searchable Census/activity view | Derived display; chain events remain authoritative |
| Statcounter | Default third-party traffic measurement | IP/browser/referrer disclosure; no Google Analytics |

## Protected assets

- Token ownership and transferable value.
- Fixed supply and reserve arithmetic.
- Safe ownership, roles, pause authority, eligibility roots, royalty receiver, and validator policy.
- Operator, agent, and conditional recipient signatures; nonces, credentials, statements, and receipts.
- Immutable artist code, p5 source, dependency code hashes, art seeds, traits, audio behavior, and keyboard controls.
- Marketplace approvals, WETH offers, purchase calldata, and policy-wallet limits.
- Project domains, deployment artifacts, verified source, release wallet privacy, and public provenance.
- Visitor privacy and the integrity of public status claims.

## Attacker model

- Anonymous claim farmer controlling many wallets and nominal "agents."
- Malicious relayer, sponsor, marketplace taker, bidder, or NFT receiver contract.
- Compromised browser extension, DNS/hosting account, MCP client, package dependency, Safe signer, or API key.
- Two colluding or compromised production Safe signers.
- Block proposer with limited ability to influence or censor a target block.
- Malicious or upgradeable renderer, validator, dependency registry, smart-account signer, indexer, or external marketplace.
- Opportunistic insider with pre-freeze deployment access.
- Social attacker impersonating NFH support or submitting prompt-injection content to an agent.

Out of scope as a cryptographic claim: proving that a signer is conscious, autonomous, or controlled only by a model.

## Risk scale

- Critical: can steal or permanently lock broad collection value, exceed supply, or replace permanent art.
- High: can forge origin, bias valuable traits, compromise administrative control, or disable a major release path.
- Medium: bounded denial of service, misleading derived state, privacy loss, or marketplace-policy bypass.
- Low: limited nuisance, observability loss, or a failure already contained by wallet review.

## Threat register

| ID | Threat and attack path | Severity | Existing control | Required release gate |
|---|---|---:|---|---|
| T01 | Two Safe signers collude or are compromised and change roots, pause claims, gift reserve tokens, change the royalty receiver, or freeze malicious dependencies. | Critical | 2-of-3 Safe; narrow functions; public events; irreversible role freeze | Hardware-separated signers, no shared recovery channel, transaction simulation, signer runbook, canary, and incident revocation procedure |
| T02 | Ownership is transferred without moving the sole `DEFAULT_ADMIN_ROLE`, an already-pending owner accepts after freeze, or extra role members survive deployment. | Critical | Enumerable roles; `freezeProtocolRoles` requires exactly one owner-admin, minter, and state contract plus no pending owner; token ownership transfer, acceptance, and renunciation are disabled after freeze | Console must verify final Safe ownership/admin equality and no pending owner before irreversible freeze; include fork and explorer evidence |
| T03 | A renderer, validator, minter, or state ledger is an EOA, proxy, metamorphic contract, or changes runtime behavior after freezing. | Critical | Nonzero code checks; renderer, validator, sole minter, and sole state runtime code hashes are locked; frozen minter/state calls recheck their code hashes | Deploy non-proxy contracts, inspect creation/runtime bytecode and constructors, verify source, test `SELFDESTRUCT`/CREATE2 assumptions, independent review |
| T04 | The renderer resolves `p5@1.0.0` through a mutable registry, accepts an unrelated compressed payload while claiming the canonical source hash, or later reconstructs different code. | High | Candidate renderer reads direct chunks with exact size/runtime-hash checks and accepts only the hardcoded Ethereum/Sepolia compressed-payload hashes plus the hardcoded vendored gunzip hash; both networks reconstruct the locked 623,012-byte source | Independently review constructor arguments and direct-read assembly; registry may not be a runtime dependency; verify again immediately before deployment |
| T05 | Claimant, proposer, administrator, or searcher predicts/grinds a favorable art seed. | High | Mint fixes an entropy commitment and target 64 blocks ahead; final seed binds chain, token, contract, origin commitment, target, round and target block hash; no admin fallback | Foundry fuzz/invariants, proposer-bias analysis, multi-wallet farming analysis, and explicit disclosure that future-block entropy is not perfect randomness |
| T06 | Seed finalization is censored, misses the blockhash window, reorgs, or becomes permanently unavailable. | High | Anyone may finalize after a 64-block buffer; anyone may reschedule only after the 256-block hash window; rescheduling targets another block 64 blocks in the future; finalized seeds reject every mutation | Reorg/finality simulation, keeper-independent canaries, operational finalizer monitoring, and gas benchmarking on the target network |
| T07 | A pre-recipient-consent signature or signature for another chain/contract is replayed. | High | EIP-712 name/version 4, chain ID, verifying contract, operator nonce, deadline, credential leaf | Cross-chain, wrong-domain, wrong-contract, nonce, deadline, EOA and ERC-1271 adversarial tests; publish canonical domain |
| T08 | A relayer front-runs a valid claim. | Low | Recipient and every material claim field are signed; relayer cannot redirect ownership or payment | Document that relayers may accelerate timing; add cancellation/short deadlines where operator policy requires it |
| T09 | Reentrancy through `_safeMint` or ERC-1271 consumes claims inconsistently. | High | `nonReentrant`; checks-effects-interactions; transaction rollback; state increments precede token call | Fuzz malicious ERC-721 receivers and ERC-1271 signers; invariant `token.claimMinted == minter.totalClaims` for sole minter |
| T10 | A second minter bypasses global claim or wallet limits. | Critical | Token-level 9,488 claim ceiling and wallet counters; exact sole minter role frozen | Freeze roles only after bytecode verification; invariant tests across attempted role mutation and alternate minters |
| T11 | Sybil farmer manufactures many agents and wallets, exhausting continuous free supply. | High | One claim per recipient initially; credentialed Census sets; five-lifetime-mint ceiling | Publicly acknowledge wallet limits are not Sybil proof; rate/relayer monitoring, canary limits, dispersion analysis, documented pause threshold |
| T30 | Two attacker-controlled signers assign an unwanted token to a victim and consume the victim's lifetime mint quota. | High | EIP-712 v4 requires a valid EOA/ERC-1271 recipient signature whenever recipient differs from operator; operator self-receipt needs no duplicate signature | Keep the red/green forced-recipient regression, fuzz all signer-equality combinations, and ensure every MCP/browser caller exposes the conditional recipient-signature requirement |
| T12 | Public claims fill before credentialed ACCEPT decisions, leaving Census credentials unable to mint. | Medium | Deliberate shared inventory; REFUSE/INSUFFICIENT remain recordable | Publish this consequence; monitor remaining inventory; never imply Census credentials reserve tokens or guarantee a mint |
| T13 | Malicious or erroneous Merkle snapshots admit ineligible sponsors, omit legitimate delegates, or allow reused assets. | High | Frozen nonzero roots; leaf binds operator, agent, recipient and allocation; one-use leaves | Reproducible snapshot corpus, exact blocks/contracts, vault/delegation/wrapper policy, independent diff review and proof vectors |
| T14 | Founding-before-Census sequencing blocks the 744 cohort indefinitely. | Medium | Founding decisions count both non-minting outcomes and ACCEPT | Publish sequence, canary all outcomes, define incident procedure; public claim remains unaffected |
| T15 | Pause authority is abused or compromised, stopping claims indefinitely. | Medium | Pause is isolated to minter; token ownership/transfers remain | Safe-only pause, public reason/evidence hash in incident record, time-boxed review, no marketing pause/reopen |
| T16 | Reserve authority gifts to insiders, sells allocations privately, impersonates the agent role, sends unsolicited NFTs, consumes a recipient's mint quota, or manipulates timestamps near tranche boundaries. | High | Owner transaction plus a distinct agent and exact EIP-712 agent/recipient signatures; nonzero manifest/statement; record hash, deadline and recipient nonce; 512 cap, 128 tranche, permanent record | ERC-1271 reserve-consent tests, Safe policy, public gift rubric, conflict disclosure, annual reconciliation and timestamp-tolerance documentation |
| T17 | Direct transfer, wrapper, OTC route, FWA, or incompatible marketplace bypasses the reported 10% royalty. | Medium | Fixed ERC-2981 quote; optional creator-token validator; FWA direct actions disabled | Never claim universal enforcement; fork-test exact Seaport path and every authorized operator; no wrapper workaround |
| T18 | Transfer validator rejects legitimate transfers or changes policy, locking tokens. | Critical | Validator may remain zero; can be code-hash frozen only after testing | Do not freeze until direct-transfer, marketplace, recovery and failure tests pass; non-proxy only; independent audit |
| T19 | MCP prompt injection or hostile NFT metadata persuades an agent to expose keys or approve a broader action. | High | MCP never accepts keys/signs/submits; bounded schemas; operational persona safety rules | Treat external text as data, allowlist HTTPS tools, exact chain/address/value/deadline display, policy-wallet simulation and user approval |
| T20 | Marketplace API substitution returns malicious approval or calldata. | High | MCP returns prepared data only | Independently decode calldata/order components, pin canonical settlement addresses and chain, enforce exact spend/asset/recipient/expiry limits |
| T21 | DNS, DreamHost, GitHub/npm, or website JavaScript compromise swaps wallet targets or artifacts. | Critical | Deployment console is isolated at `03-PRODUCTION/local-sepolia-console/` outside the public site tree; byte-for-byte runtime verification; exact p5 1.0.0 website asset; project-specific hosting credentials | Never publish the local deployment console; restrictive headers, minimal third-party scripts, signed release bundle, DNS/hosting 2FA, clean-device deploy |
| T22 | A hosted p5.js file or another runtime dependency disappears or changes, contradicting permanence. | High | Candidate token HTML embeds pinned p5 gzip, vendored gunzip bootstrap and art runtime from immutable chunks; onchain HTML includes a CSP that denies network connections; the website now serves the exact verified p5 1.0.0 source | Repeat offline Chromium/Firefox/WebKit tests and independently reproduce all chunk/payload hashes; treat the website as a preview rather than the token's preservation root |
| T23 | Final HTML lacks sound/controls, Space changes identity, `D` writes through a local-only server, an MCP-ready profile silently opens a network/authority path, or a public profile copy impersonates the token owner/canonical delegate. | High | Candidate runtime uses gesture-gated Web Audio; `S/M/F/D`; Space replays the same seed; D is a client Blob download with inert canonical discovery URLs, observe-only authority, explicit connection consent, and a public-instance/canonical-ownership boundary; the animation CSP keeps `connect-src 'none'` and the runtime contains no network-capable API; profile copies are non-authoritative until current owner/delegate state is verified onchain | Repeat the Chromium download evidence for the candidate runtime hash, test owner/delegate changes and public-instance wording, then run the Firefox/WebKit/mobile matrix, accessibility/reduced-motion review, and saved deterministic frame fixtures before freeze |
| T24 | `tokenURI`/`animation_url` exceeds practical RPC, browser, or marketplace limits and becomes unusable. | High | Current candidate reconstruction benchmark: 298,019-byte HTML, 534,217-byte token URI, 10 already-deployed p5 chunks, four new art chunks, one new gunzip chunk, static SVG fallback, 25,277,430 gas for the new renderer system excluding the referenced p5 chunks (73,822,190 gas when local p5 fixture copies are included); final Chromium render emitted zero errors/warnings and made one local-document request | Test multiple public RPCs, wallets, OpenSea/Highlight ingestion and mobile memory limits; decide whether the roughly 534 KB URI is operationally acceptable before freeze |
| T25 | Indexer or origin stream misattributes decisions, hides reorgs, or reports prepared actions as executed. | Medium | Chain receipts are canonical; MCP distinguishes draft/prepared/submitted | Confirmation depth, reorg rollback, event/tx links, status vocabulary, independent receipt verifier |
| T26 | Build artifact, compiler, or browser-export mismatch deploys code different from reviewed source. | Critical | Exact compiled runtime comparison with immutable-byte masking; build/version pin | Reproducible build hashes, clean environment, verified source, dual review of constructor args and deployed runtime |
| T27 | Ganache or a compromised development dependency affects tests or build systems. | Medium | Ganache is not deployed; npm audit findings are confined to legacy test dependency tree | Migrate security gates to Foundry/Anvil, lock dependencies, clean CI, software-bill-of-materials and provenance |
| T28 | Statcounter collects visitor IP/browser/referrer data without a popup in jurisdictions that require opt-in. | Medium | Google Analytics removed; first-party Statcounter storage disabled; GPC/DNT prevents loading | Add a clear privacy notice, enable Statcounter project cookie opt-out/IP masking, obtain jurisdiction-specific counsel or replace with first-party aggregate logs |
| T29 | Marketing says "fully onchain," "audited," "agent-owned," or "royalties enforced" before evidence supports it. | High | Release-policy validator; pre-mainnet labels | Block deployment on banned/contradictory claims; link source, hashes, audit and exact authority mode near each claim |
| T31 | A short finite seed cycle creates unintended trait correlations, or public copy promises exact supplies that independent future-block seeds cannot guarantee. | High | Candidate JavaScript and Solidity use a matched xoshiro128** stream seeded from all 256 bits; a reproducible 10,000-seed study reports marginals and pairwise Cramer's V; public trait API reports weights rather than exact supplies | Independently review the PRNG mirror and study, decide whether weighted probabilistic rarity is final, add regression thresholds, and publish the final frozen distribution policy |
| T32 | An expired or transferred delegation remains displayed as the active agent, or an empty interaction hash creates false living history. | Medium | `NFHAgentState` accepts only the explicit interaction permission and rejects zero action hashes; after role freeze `liveTokenURI()` resolves the current agent from the code-hash-pinned state contract, so expiry and original-agent fallback are evaluated at read time | Fuzz expiry/transfer/delegation transitions, test state-call failure behavior, and make indexers distinguish last-notified state from canonical current state |

## Security invariants to automate

- `totalSupply <= 10_000`.
- `claimMinted == totalClaims <= 9_488` after every successful claim through the frozen sole minter.
- `reserveMinted <= reserveUnlocked <= 512` and `reserveUnlocked` increases by at most 128 per annual tranche.
- `claimMinted + reserveMinted == totalSupply`.
- `walletClaimMinted[recipient] <= activeWalletClaimLimit <= 5`.
- `walletMinted[recipient] <= 5`; transfers never decrement it.
- Every claim or recorded decision with `recipient != operator` has a valid recipient signature over the exact operator/agent digest.
- Every successful claim has a nonzero manifest hash; every refusal/insufficient-authority decision has a nonzero manifest and reason hash.
- Every reserve gift has valid agent and recipient signatures over the exact operator, provenance, stewardship hash, nonce and deadline.
- Every reserve gift has `operator != agent`; token ownership and the sole admin cannot diverge after protocol-role freeze.
- Every accepted claim consumes one nonce; every credentialed outcome consumes one unique leaf.
- A public claim never requires Census completion and no owner function can increase claim supply.
- A frozen renderer/validator code hash must equal the runtime code hash on every dependent call.
- Once protocol roles are frozen: exactly one admin, one minter, and one state role remain forever.
- Once protocol roles are frozen: minter/state runtime hashes remain unchanged and no token ownership transfer, acceptance, or renunciation can succeed.
- Claim functions are nonpayable and `maxPayment == 0`.
- Seed target is committed 64 blocks before knowledge, finalization waits another 64 blocks, expired targets can only reschedule into the future, and a finalized seed never changes.
- Final renderer output for the same token and state is byte-identical across supported browsers, except explicitly documented live-state fields.
- Interaction hashes are nonzero, delegation permissions are explicit, and canonical live metadata reflects delegation expiry and owner changes.
- JavaScript and Solidity derive identical traits, no non-intentional pairwise association exceeds the frozen review threshold, and public metadata never promises exact counts unless the assignment mechanism enforces them.

## Mainnet-blocking gates

1. **Partial:** Foundry now fuzzes seed finality timing, expiry, immutable finalization and repeated rescheduling; the Origin Stream separately tests canonical fork rollback. Complete proposer-bias and multi-wallet grinding analysis remains required.
2. Independently review and freeze the non-proxy renderer candidate, pinned p5/art/oracle chunks, static fallback, native sound and keyboard controls.
3. **Partial:** Foundry now runs supply/quota/evidence/seed invariants plus replay/deadline, EOA/ERC-1271 recipient/operator/agent, hostile claim/reserve receiver, alternate-minter, irreversible role/code integrity, validator rejection and frozen-code tests. Add stateful reserve/delegation handlers, more validator call-shape adversaries and differential coverage before retiring Ganache as a compatibility suite.
4. Complete 32 independently operated Sepolia canaries across all three decision states and several wallets/clients.
5. Create the production 2-of-3 Safe on verified hardware-separated signers and rehearse ownership/admin transfer plus role freeze.
6. Reproduce and independently review the 256/744 Merkle corpora and delegation policy.
7. Fork-test the selected creator-token validator and every intended Seaport path; keep FWA direct actions disabled.
8. Benchmark full `tokenURI` and `animation_url` output across RPCs, wallets, browsers and marketplaces while offline.
9. Obtain an independent contract audit and separate front-end/MCP review; resolve every critical/high issue or publish an explicit accepted-risk record.
10. Verify source, constructor args, runtime code hashes, p5/art locks, metadata and provenance before irreversible freezes.

## Residual truths

- No review can prove there are zero bugs.
- A 2-of-3 Safe deliberately trusts any two signers.
- Continuous free claims are vulnerable to Sybil demand; wallet limits are friction, not identity proof.
- Future-block randomness has consensus/proposer and liveness tradeoffs; they must be measured, not described as perfect randomness.
- ERC-2981 communicates a royalty and the validator can constrain compatible transfers, but no contract can guarantee royalties across every transfer path.
- Permanent art requires the final renderer and stored seed—not merely an onchain ERC-721 or a verified p5 dependency.
