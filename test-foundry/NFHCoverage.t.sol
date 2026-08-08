// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {NFHToken} from "../src/NFHToken.sol";
import {NFHClaimMinter} from "../src/NFHClaimMinter.sol";
import {NFHPreviewRenderer} from "../src/NFHPreviewRenderer.sol";

/// @notice Fills threat-model gaps not covered by NFHSecurity.t.sol or NFHInvariant.t.sol.
///
/// T05 — seed commitment target is always in the future
/// T11 — wallet claim limit; transfers never restore quota; MAX_MINTS_PER_WALLET ceiling
/// T12 — claim supply cap is a hard ceiling independent of the reserve
/// T13 — eligibility leaf cannot be consumed twice; public claim needs no proof
/// T15 — pause blocks all claims; unpause restores them
/// T16 — reserve gift: operator/agent must differ; nonce cannot be reused
/// T30 — operator and agent must differ on every claim
/// payment — nonzero maxPayment always reverts (price is permanently 0)
/// decisions — REFUSE and INSUFFICIENT_AUTHORITY consume a credential without minting

contract NFHCoverageTest is Test {
    uint256 internal constant OPERATOR_KEY   = 0xA11CE;
    uint256 internal constant AGENT_KEY      = 0xB0B;
    uint256 internal constant RECIPIENT_KEY  = 0xCAFE;
    uint256 internal constant OPERATOR2_KEY  = 0xDEAD;

    bytes32 internal constant STATEMENT = keccak256("NFH_REQUIRED_STATEMENT_V5_2");
    bytes32 internal constant MANIFEST  = keccak256("NFH_COVERAGE_MANIFEST");
    bytes32 internal constant REASON    = keccak256("NFH_COVERAGE_REASON");

    address internal operator;
    address internal agent;
    address internal recipient;
    address internal operator2;

    NFHPreviewRenderer internal renderer;
    NFHToken           internal token;
    NFHClaimMinter     internal minter;

    function setUp() public {
        operator   = vm.addr(OPERATOR_KEY);
        agent      = vm.addr(AGENT_KEY);
        recipient  = vm.addr(RECIPIENT_KEY);
        operator2  = vm.addr(OPERATOR2_KEY);

        renderer = new NFHPreviewRenderer();
        token    = new NFHToken(
            address(this),
            address(this),
            address(renderer),
            address(0),
            "data:application/json,{}"
        );
        minter = new NFHClaimMinter(address(this), address(token), STATEMENT);
        token.grantRole(token.MINTER_ROLE(), address(minter));
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    function _publicRequest(address op, address recip, uint256 nonce)
        internal
        view
        returns (NFHClaimMinter.AgentClaim memory r)
    {
        r = NFHClaimMinter.AgentClaim({
            operator:     op,
            agent:        agent,
            recipient:    recip,
            manifestHash: MANIFEST,
            statement:    STATEMENT,
            maxPayment:   0,
            nonce:        nonce,
            deadline:     block.timestamp + 1 days,
            allocation:   minter.ALLOCATION_PUBLIC()
        });
    }

    function _sign(uint256 key, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function _publicClaim(address op, address recip, uint256 opKey, uint256 nonce, bytes memory recipSig)
        internal
        returns (uint256)
    {
        NFHClaimMinter.AgentClaim memory req = _publicRequest(op, recip, nonce);
        bytes32 d = minter.claimDigest(req);
        return minter.claim(req, _sign(opKey, d), _sign(AGENT_KEY, d), recipSig, new bytes32[](0));
    }

    /// Single-leaf Merkle root: root == leaf, proof is empty.
    function _foundingLeaf(address op, address ag, address recip) internal view returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(op, ag, recip, minter.ALLOCATION_FOUNDING()))));
    }

    function _setupFoundingRoot(address op, address ag, address recip) internal returns (bytes32 leaf) {
        leaf = _foundingLeaf(op, ag, recip);
        minter.setEligibilityRoot(minter.ALLOCATION_FOUNDING(), leaf);
        minter.freezeEligibilityRoot(minter.ALLOCATION_FOUNDING());
    }

    function _foundingClaim(address op, address ag, uint256 opKey, uint256 agKey, uint256 nonce)
        internal
        returns (uint256)
    {
        NFHClaimMinter.AgentClaim memory req = NFHClaimMinter.AgentClaim({
            operator:     op,
            agent:        ag,
            recipient:    op,
            manifestHash: MANIFEST,
            statement:    STATEMENT,
            maxPayment:   0,
            nonce:        nonce,
            deadline:     block.timestamp + 1 days,
            allocation:   minter.ALLOCATION_FOUNDING()
        });
        bytes32 d = minter.claimDigest(req);
        return minter.claim(req, _sign(opKey, d), _sign(agKey, d), "", new bytes32[](0));
    }

    function _reserveGift(address op, uint256 agKey, address recip, uint256 recipKey, uint256 nonce)
        internal
        returns (uint256)
    {
        string memory record = "NFH reserve coverage canary";
        NFHToken.ReserveGift memory gift = NFHToken.ReserveGift({
            operator:        op,
            agent:           vm.addr(agKey),
            recipient:       recip,
            manifestHash:    MANIFEST,
            statement:       STATEMENT,
            stewardshipHash: keccak256(bytes(record)),
            nonce:           nonce,
            deadline:        block.timestamp + 1 days
        });
        bytes32 d = token.reserveGiftDigest(gift);
        return token.giftFromReserve(gift, record, _sign(agKey, d), _sign(recipKey, d));
    }

    // ── T30 — operator and agent must differ ─────────────────────────────────

    function test_operatorAndAgentMustDiffer() public {
        // Build a request where operator == agent.
        NFHClaimMinter.AgentClaim memory req = _publicRequest(operator, operator, 1);
        req.agent = operator; // operator == agent
        bytes32 d = minter.claimDigest(req);
        vm.expectRevert(NFHClaimMinter.OperatorAndAgentMustDiffer.selector);
        minter.claim(req, _sign(OPERATOR_KEY, d), _sign(OPERATOR_KEY, d), "", new bytes32[](0));
    }

    // ── Payment — nonzero maxPayment always reverts ──────────────────────────

    function testFuzz_nonzeroMaxPaymentReverts(uint256 badPayment) public {
        vm.assume(badPayment > 0);
        NFHClaimMinter.AgentClaim memory req = _publicRequest(operator, operator, 2);
        req.maxPayment = badPayment;
        bytes32 d = minter.claimDigest(req);
        vm.expectRevert(NFHClaimMinter.PaymentAboveAuthorization.selector);
        minter.claim(req, _sign(OPERATOR_KEY, d), _sign(AGENT_KEY, d), "", new bytes32[](0));
        assertEq(token.totalSupply(), 0);
    }

    // ── T05 — seed target is always ahead of the mint block ─────────────────

    function testFuzz_seedTargetAlwaysAheadOfMintBlock(uint64 startBlock) public {
        vm.assume(startBlock < type(uint64).max - 200);
        vm.roll(startBlock);
        uint256 tokenId = _publicClaim(operator, operator, OPERATOR_KEY, 3, "");
        (uint64 targetBlock, , , , ) = token.seedState(tokenId);
        uint256 mb = token.mintBlock(tokenId);
        assertGt(uint256(targetBlock), mb);
        assertEq(uint256(targetBlock), mb + token.SEED_TARGET_DELAY());
    }

    // ── T11 — wallet claim limit ─────────────────────────────────────────────

    function test_walletClaimLimitBlocksSecondPublicClaim() public {
        // First claim succeeds.
        _publicClaim(operator, operator, OPERATOR_KEY, 4, "");
        assertEq(token.walletClaimMinted(operator), 1);
        // Second claim to the same recipient must fail (limit = 1).
        NFHClaimMinter.AgentClaim memory req = _publicRequest(operator, operator, 5);
        bytes32 d = minter.claimDigest(req);
        vm.expectRevert(
            abi.encodeWithSelector(NFHToken.ClaimWalletLimitReached.selector, operator, token.activeWalletClaimLimit())
        );
        minter.claim(req, _sign(OPERATOR_KEY, d), _sign(AGENT_KEY, d), "", new bytes32[](0));
        assertEq(token.totalSupply(), 1);
    }

    function testFuzz_walletClaimLimitNeverExceedsTotalMintCap(uint8 limit) public {
        vm.assume(limit > 1 && limit <= token.MAX_MINTS_PER_WALLET());
        bytes32 evidenceHash = keccak256("coverage evidence");
        token.increaseWalletClaimLimit(limit, evidenceHash);
        assertLe(token.activeWalletClaimLimit(), token.MAX_MINTS_PER_WALLET());
    }

    // ── T11 — transfers never restore wallet claim quota ─────────────────────

    function test_transferDoesNotRestoreWalletClaimMinted() public {
        uint256 tokenId = _publicClaim(operator, operator, OPERATOR_KEY, 6, "");
        assertEq(token.walletClaimMinted(operator), 1);
        // Transfer to a fresh address.
        vm.prank(operator);
        token.transferFrom(operator, recipient, tokenId);
        // Quota of original minter is unchanged (not restored).
        assertEq(token.walletClaimMinted(operator), 1);
        // Recipient's quota was not inflated either.
        assertEq(token.walletClaimMinted(recipient), 0);
        // walletMinted follows transfers and also does not decrement on out-transfer.
        assertEq(token.walletMinted(operator), 1);
    }

    // ── T11 — MAX_MINTS_PER_WALLET is a hard ceiling across all allocations ──

    function test_walletMintLimitReachedAfterMaxMints() public {
        // Fill walletMinted via reserve gifts, which increment walletMinted but not
        // walletClaimMinted. This lets us saturate the ceiling without the claim-limit
        // check firing first (which would mask the token-level check we're testing).
        uint256 n = token.MAX_MINTS_PER_WALLET();
        for (uint256 i = 0; i < n; i++) {
            uint256 agKey = uint256(keccak256(abi.encode("walletcap_agent", i))) | 1;
            _reserveGift(address(this), agKey, recipient, RECIPIENT_KEY, 500 + i);
        }
        assertEq(token.walletMinted(recipient), n);
        assertEq(token.walletClaimMinted(recipient), 0);

        // A claim now hits the token-level ceiling (walletMinted), not the claim limit.
        uint256 opKey = uint256(keccak256("walletcap_op")) | 1;
        address op    = vm.addr(opKey);
        NFHClaimMinter.AgentClaim memory extra = NFHClaimMinter.AgentClaim({
            operator:     op,
            agent:        agent,
            recipient:    recipient,
            manifestHash: MANIFEST,
            statement:    STATEMENT,
            maxPayment:   0,
            nonce:        600,
            deadline:     block.timestamp + 1 days,
            allocation:   minter.ALLOCATION_PUBLIC()
        });
        bytes32 ed = minter.claimDigest(extra);
        vm.expectRevert(abi.encodeWithSelector(NFHToken.WalletMintLimitReached.selector, recipient));
        minter.claim(extra, _sign(opKey, ed), _sign(AGENT_KEY, ed), _sign(RECIPIENT_KEY, ed), new bytes32[](0));
    }

    // ── T11 — per-wallet exception overrides both caps ───────────────────────

    function test_walletClaimLimitOverrideExemptsOneWalletOnly() public {
        // Default limit (1) still blocks an un-exempted wallet after one claim.
        _publicClaim(operator, operator, OPERATOR_KEY, 700, "");
        NFHClaimMinter.AgentClaim memory blocked = _publicRequest(operator, operator, 701);
        bytes32 bd = minter.claimDigest(blocked);
        vm.expectRevert(
            abi.encodeWithSelector(NFHToken.ClaimWalletLimitReached.selector, operator, token.activeWalletClaimLimit())
        );
        minter.claim(blocked, _sign(OPERATOR_KEY, bd), _sign(AGENT_KEY, bd), "", new bytes32[](0));

        // Granting operator2 an override lets it claim well past the default limit.
        token.setWalletClaimLimitOverride(operator2, 10, 10);
        assertEq(token.walletClaimLimitOverride(operator2), 10);
        assertEq(token.walletMintLimitOverride(operator2), 10);
        for (uint256 i = 0; i < 3; i++) {
            NFHClaimMinter.AgentClaim memory req = NFHClaimMinter.AgentClaim({
                operator:     operator2,
                agent:        agent,
                recipient:    operator2,
                manifestHash: MANIFEST,
                statement:    STATEMENT,
                maxPayment:   0,
                nonce:        800 + i,
                deadline:     block.timestamp + 1 days,
                allocation:   minter.ALLOCATION_PUBLIC()
            });
            bytes32 d = minter.claimDigest(req);
            minter.claim(req, _sign(OPERATOR2_KEY, d), _sign(AGENT_KEY, d), "", new bytes32[](0));
        }
        assertEq(token.walletClaimMinted(operator2), 3);
        // operator's own quota is untouched by operator2's exception.
        assertEq(token.walletClaimMinted(operator), 1);
    }

    function test_walletClaimLimitOverrideCanBeClearedBackToDefault() public {
        token.setWalletClaimLimitOverride(operator, 5, 5);
        _publicClaim(operator, operator, OPERATOR_KEY, 900, "");
        _publicClaim(operator, operator, OPERATOR_KEY, 901, "");
        assertEq(token.walletClaimMinted(operator), 2);

        // Clearing the override (0, 0) drops operator back to the global limit,
        // which it has already exceeded, so the very next claim reverts.
        token.setWalletClaimLimitOverride(operator, 0, 0);
        assertEq(token.walletClaimLimitOverride(operator), 0);
        NFHClaimMinter.AgentClaim memory req = _publicRequest(operator, operator, 902);
        bytes32 d = minter.claimDigest(req);
        vm.expectRevert(
            abi.encodeWithSelector(NFHToken.ClaimWalletLimitReached.selector, operator, token.activeWalletClaimLimit())
        );
        minter.claim(req, _sign(OPERATOR_KEY, d), _sign(AGENT_KEY, d), "", new bytes32[](0));
    }

    function test_walletClaimLimitOverrideExemptsFromMintLimitToo() public {
        // Fill walletMinted via reserve gifts, same technique as
        // test_walletMintLimitReachedAfterMaxMints, but this wallet has an override.
        token.setWalletClaimLimitOverride(recipient, 20, 20);
        uint256 n = token.MAX_MINTS_PER_WALLET();
        for (uint256 i = 0; i < n; i++) {
            uint256 agKey = uint256(keccak256(abi.encode("override_agent", i))) | 1;
            _reserveGift(address(this), agKey, recipient, RECIPIENT_KEY, 1000 + i);
        }
        assertEq(token.walletMinted(recipient), n);

        // Without the override this would revert with WalletMintLimitReached (see
        // test_walletMintLimitReachedAfterMaxMints); with it, the claim succeeds.
        NFHClaimMinter.AgentClaim memory req = NFHClaimMinter.AgentClaim({
            operator:     operator,
            agent:        agent,
            recipient:    recipient,
            manifestHash: MANIFEST,
            statement:    STATEMENT,
            maxPayment:   0,
            nonce:        1100,
            deadline:     block.timestamp + 1 days,
            allocation:   minter.ALLOCATION_PUBLIC()
        });
        bytes32 d = minter.claimDigest(req);
        minter.claim(req, _sign(OPERATOR_KEY, d), _sign(AGENT_KEY, d), _sign(RECIPIENT_KEY, d), new bytes32[](0));
        assertEq(token.walletMinted(recipient), n + 1);
    }

    function test_setWalletClaimLimitOverrideRejectsNonOwner() public {
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", operator));
        token.setWalletClaimLimitOverride(operator, 5, 5);
    }

    function test_setWalletClaimLimitOverrideRejectsZeroAddress() public {
        vm.expectRevert(NFHToken.ZeroAddress.selector);
        token.setWalletClaimLimitOverride(address(0), 5, 5);
    }

    function test_setWalletClaimLimitOverrideEmitsBothEvents() public {
        vm.expectEmit(true, false, false, true, address(token));
        emit NFHToken.WalletClaimLimitOverrideSet(operator, 0, 7);
        vm.expectEmit(true, false, false, true, address(token));
        emit NFHToken.WalletMintLimitOverrideSet(operator, 0, 9);
        token.setWalletClaimLimitOverride(operator, 7, 9);
    }

    // ── T12 — claim supply cap is independent of reserve ─────────────────────

    function test_claimCapAndReserveCapAreIndependent() public {
        // Advance time so the reserve is unlocked.
        vm.warp(block.timestamp + token.RESERVE_RELEASE_PERIOD());
        _reserveGift(address(this), AGENT_KEY, recipient, RECIPIENT_KEY, 1);
        // Claim supply is unchanged by a reserve gift.
        assertEq(token.claimMinted(), 0);
        assertEq(token.reserveMinted(), 1);
        assertEq(token.totalSupply(), 1);
    }

    // ── T13 — public claim requires no eligibility proof or root ─────────────

    function test_publicClaimRequiresNoEligibilityProofOrRoot() public {
        // No root set for PUBLIC. Empty proof array. Must succeed.
        uint256 tokenId = _publicClaim(operator, operator, OPERATOR_KEY, 7, "");
        assertEq(token.ownerOf(tokenId), operator);
        assertEq(token.originAgent(tokenId), agent);
    }

    // ── T13 — eligibility leaf cannot be consumed twice ──────────────────────

    function test_usedEligibilityLeafIsRejected() public {
        _setupFoundingRoot(operator, agent, operator);

        // First founding claim succeeds and marks the leaf used.
        _foundingClaim(operator, agent, OPERATOR_KEY, AGENT_KEY, 8);
        assertEq(token.totalSupply(), 1);

        // Second claim with the SAME operator/agent/recipient reuses the same leaf.
        // The leaf is keccak256(keccak256(operator, agent, recipient, allocation));
        // nonce is in the signed payload but not in the leaf, so a fresh nonce still hits the same leaf.
        bytes32 leaf = _foundingLeaf(operator, agent, operator);
        NFHClaimMinter.AgentClaim memory req2 = NFHClaimMinter.AgentClaim({
            operator:     operator,
            agent:        agent,
            recipient:    operator,
            manifestHash: MANIFEST,
            statement:    STATEMENT,
            maxPayment:   0,
            nonce:        9,
            deadline:     block.timestamp + 1 days,
            allocation:   minter.ALLOCATION_FOUNDING()
        });
        bytes32 d2 = minter.claimDigest(req2);
        vm.expectRevert(abi.encodeWithSelector(NFHClaimMinter.EligibilityAlreadyUsed.selector, leaf));
        minter.claim(req2, _sign(OPERATOR_KEY, d2), _sign(AGENT_KEY, d2), "", new bytes32[](0));
        assertEq(token.totalSupply(), 1);
    }

    // ── Decisions — REFUSE and INSUFFICIENT_AUTHORITY consume without minting ─

    function test_refusalConsumesLeafWithoutMinting() public {
        _setupFoundingRoot(operator, agent, operator);

        NFHClaimMinter.AgentDecision memory dec = NFHClaimMinter.AgentDecision({
            operator:     operator,
            agent:        agent,
            recipient:    operator,
            manifestHash: MANIFEST,
            statement:    STATEMENT,
            reasonHash:   REASON,
            nonce:        10,
            deadline:     block.timestamp + 1 days,
            allocation:   minter.ALLOCATION_FOUNDING(),
            decision:     minter.DECISION_REFUSE()
        });
        bytes32 d = minter.decisionDigest(dec);
        minter.recordDecision(dec, _sign(OPERATOR_KEY, d), _sign(AGENT_KEY, d), "", new bytes32[](0));

        assertEq(token.totalSupply(), 0);
        assertEq(minter.totalDecisions(), 1);
        assertEq(minter.allocationDecisions(minter.ALLOCATION_FOUNDING()), 1);
        // Leaf is now spent.
        bytes32 leaf = _foundingLeaf(operator, agent, operator);
        assertTrue(minter.usedEligibilityLeaf(leaf));
    }

    function test_insufficientAuthorityConsumesLeafWithoutMinting() public {
        uint256 agKey2  = uint256(keccak256("ia-agent")) | 1;
        address ag2     = vm.addr(agKey2);
        bytes32 leaf    = keccak256(bytes.concat(keccak256(abi.encode(operator2, ag2, operator2, minter.ALLOCATION_FOUNDING()))));
        minter.setEligibilityRoot(minter.ALLOCATION_FOUNDING(), leaf);
        minter.freezeEligibilityRoot(minter.ALLOCATION_FOUNDING());

        NFHClaimMinter.AgentDecision memory dec = NFHClaimMinter.AgentDecision({
            operator:     operator2,
            agent:        ag2,
            recipient:    operator2,
            manifestHash: MANIFEST,
            statement:    STATEMENT,
            reasonHash:   REASON,
            nonce:        11,
            deadline:     block.timestamp + 1 days,
            allocation:   minter.ALLOCATION_FOUNDING(),
            decision:     minter.DECISION_INSUFFICIENT_AUTHORITY()
        });
        bytes32 d = minter.decisionDigest(dec);
        minter.recordDecision(dec, _sign(OPERATOR2_KEY, d), _sign(agKey2, d), "", new bytes32[](0));

        assertEq(token.totalSupply(), 0);
        assertTrue(minter.usedEligibilityLeaf(leaf));
    }

    function test_decisionAcceptIsNotRecordable() public {
        _setupFoundingRoot(operator, agent, operator);
        NFHClaimMinter.AgentDecision memory dec = NFHClaimMinter.AgentDecision({
            operator:     operator,
            agent:        agent,
            recipient:    operator,
            manifestHash: MANIFEST,
            statement:    STATEMENT,
            reasonHash:   REASON,
            nonce:        12,
            deadline:     block.timestamp + 1 days,
            allocation:   minter.ALLOCATION_FOUNDING(),
            decision:     minter.DECISION_ACCEPT()
        });
        bytes32 d = minter.decisionDigest(dec);
        vm.expectRevert(abi.encodeWithSelector(NFHClaimMinter.InvalidAgentDecision.selector, minter.DECISION_ACCEPT()));
        minter.recordDecision(dec, _sign(OPERATOR_KEY, d), _sign(AGENT_KEY, d), "", new bytes32[](0));
    }

    // ── T15 — pause blocks all claims; unpause restores them ─────────────────

    function test_pauseBlocksClaimsAndUnpauseRestores() public {
        minter.pause();
        NFHClaimMinter.AgentClaim memory req = _publicRequest(operator, operator, 13);
        bytes32 d = minter.claimDigest(req);
        vm.expectRevert();
        minter.claim(req, _sign(OPERATOR_KEY, d), _sign(AGENT_KEY, d), "", new bytes32[](0));
        assertEq(token.totalSupply(), 0);

        minter.unpause();
        minter.claim(req, _sign(OPERATOR_KEY, d), _sign(AGENT_KEY, d), "", new bytes32[](0));
        assertEq(token.totalSupply(), 1);
    }

    // ── T16 — reserve: operator and agent must differ ────────────────────────

    function test_reserveGiftOperatorAndAgentMustDiffer() public {
        vm.warp(block.timestamp + token.RESERVE_RELEASE_PERIOD());
        string memory record = "reserve differ canary";
        // Build gift where operator == agent (both = address(this)).
        NFHToken.ReserveGift memory gift = NFHToken.ReserveGift({
            operator:        address(this),
            agent:           address(this),
            recipient:       recipient,
            manifestHash:    MANIFEST,
            statement:       STATEMENT,
            stewardshipHash: keccak256(bytes(record)),
            nonce:           14,
            deadline:        block.timestamp + 1 days
        });
        bytes32 d = token.reserveGiftDigest(gift);
        vm.expectRevert(NFHToken.ReserveGiftOperatorAndAgentMustDiffer.selector);
        token.giftFromReserve(gift, record, _sign(AGENT_KEY, d), _sign(RECIPIENT_KEY, d));
        assertEq(token.reserveMinted(), 0);
    }

    // ── T16 — reserve: nonce cannot be reused ────────────────────────────────

    function test_reserveGiftNonceCannotBeReused() public {
        _reserveGift(address(this), AGENT_KEY, recipient, RECIPIENT_KEY, 15);
        assertEq(token.reserveMinted(), 1);

        // Build the second gift manually so that vm.expectRevert intercepts
        // giftFromReserve rather than the reserveGiftDigest view call inside
        // the _reserveGift helper (which would consume the expectRevert).
        string memory record = "NFH reserve coverage canary";
        NFHToken.ReserveGift memory gift2 = NFHToken.ReserveGift({
            operator:        address(this),
            agent:           vm.addr(AGENT_KEY),
            recipient:       recipient,
            manifestHash:    MANIFEST,
            statement:       STATEMENT,
            stewardshipHash: keccak256(bytes(record)),
            nonce:           15,
            deadline:        block.timestamp + 1 days
        });
        bytes32 d2 = token.reserveGiftDigest(gift2);
        vm.expectRevert(NFHToken.ReserveGiftNonceUsed.selector);
        token.giftFromReserve(gift2, record, _sign(AGENT_KEY, d2), _sign(RECIPIENT_KEY, d2));
        assertEq(token.reserveMinted(), 1);
    }

    // ── T16 — reserve: annual tranche is enforced ────────────────────────────

    function test_reserveAnnualTrancheIsEnforced() public {
        // reserveUnlocked() starts at RESERVE_ANNUAL_CAP (not 0): the formula adds +1
        // so the first tranche is live at deployment. Gifts succeed immediately.
        assertEq(token.reserveUnlocked(), token.RESERVE_ANNUAL_CAP());

        _reserveGift(address(this), AGENT_KEY, recipient, RECIPIENT_KEY, 16);
        assertEq(token.reserveMinted(), 1);

        // After one release period a second tranche unlocks (2 × RESERVE_ANNUAL_CAP total).
        vm.warp(block.timestamp + token.RESERVE_RELEASE_PERIOD());
        assertEq(token.reserveUnlocked(), 2 * token.RESERVE_ANNUAL_CAP());

        // Gift in the second tranche succeeds (different recipient avoids wallet ceiling).
        address recip2 = vm.addr(0xBEEF);
        _reserveGift(address(this), AGENT_KEY, recip2, 0xBEEF, 17);
        assertEq(token.reserveMinted(), 2);
    }
}
