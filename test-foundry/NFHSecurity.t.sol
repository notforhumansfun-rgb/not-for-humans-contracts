// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {NFHToken} from "../src/NFHToken.sol";
import {NFHClaimMinter} from "../src/NFHClaimMinter.sol";
import {NFHAgentState} from "../src/NFHAgentState.sol";
import {NFHPreviewRenderer} from "../src/NFHPreviewRenderer.sol";
import {MockTransferValidator} from "../test/contracts/MockTransferValidator.sol";
import {MockERC1271Recipient} from "../test/contracts/MockERC1271Recipient.sol";

contract RejectingReceiver is IERC1271, IERC721Receiver {
    error Rejected();

    address public immutable signer;

    constructor(address signer_) {
        signer = signer_;
    }

    function isValidSignature(bytes32 digest, bytes calldata signature) external view returns (bytes4) {
        return ECDSA.recover(digest, signature) == signer ? IERC1271.isValidSignature.selector : bytes4(0xffffffff);
    }

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        revert Rejected();
    }
}

contract RevertingERC1271Receiver is IERC1271, IERC721Receiver {
    function isValidSignature(bytes32, bytes calldata) external pure returns (bytes4) {
        revert("signature check rejected");
    }

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return IERC721Receiver.onERC721Received.selector;
    }
}

contract NFHSecurityTest is Test {
    uint256 internal constant OPERATOR_KEY = 0xA11CE;
    uint256 internal constant AGENT_KEY = 0xB0B;
    uint256 internal constant RECIPIENT_KEY = 0xCAFE;

    bytes32 internal constant STATEMENT = keccak256("NFH_REQUIRED_STATEMENT_V5_2");
    bytes32 internal constant MANIFEST = keccak256("NFH_TEST_MANIFEST");

    address internal operator;
    address internal agent;
    address internal recipient;
    NFHPreviewRenderer internal renderer;
    NFHToken internal token;
    NFHClaimMinter internal minter;

    function setUp() public {
        operator = vm.addr(OPERATOR_KEY);
        agent = vm.addr(AGENT_KEY);
        recipient = vm.addr(RECIPIENT_KEY);
        renderer = new NFHPreviewRenderer();
        token = new NFHToken(address(this), address(this), address(renderer), address(0), "data:application/json,{}");
        minter = new NFHClaimMinter(address(this), address(token), STATEMENT);
        token.grantRole(token.MINTER_ROLE(), address(minter));
    }

    function testFuzz_seedFinalizesOnlyAfterBuffer(bytes32 targetHash, uint8 extraBlocks) public {
        vm.assume(targetHash != bytes32(0));
        uint256 tokenId = _claim(operator, operator, OPERATOR_KEY, 1, "");
        (uint64 targetBlock,, bool finalizedBefore, bytes32 entropyCommitment, bytes32 seedBefore) =
            token.seedState(tokenId);
        assertFalse(finalizedBefore);
        assertEq(seedBefore, bytes32(0));

        vm.roll(uint256(targetBlock) + token.SEED_FINALITY_DELAY() - 1);
        vm.expectRevert();
        token.finalizeSeed(tokenId);

        uint256 safeExtra = bound(uint256(extraBlocks), 0, token.BLOCKHASH_WINDOW() - token.SEED_FINALITY_DELAY());
        vm.roll(uint256(targetBlock) + token.SEED_FINALITY_DELAY() + safeExtra);
        vm.setBlockhash(targetBlock, targetHash);
        bytes32 seed = token.finalizeSeed(tokenId);
        bytes32 expectedSeed = keccak256(
            abi.encode(
                "NFH_ART_SEED_V1",
                block.chainid,
                address(token),
                tokenId,
                entropyCommitment,
                targetBlock,
                uint32(0),
                targetHash
            )
        );

        (uint64 committedTarget,, bool finalized,, bytes32 storedSeed) = token.seedState(tokenId);
        assertEq(committedTarget, targetBlock);
        assertTrue(finalized);
        assertEq(storedSeed, seed);
        assertEq(seed, expectedSeed);
        assertTrue(seed != bytes32(0));

        vm.expectRevert(abi.encodeWithSelector(NFHToken.SeedAlreadyFinalized.selector, tokenId));
        token.finalizeSeed(tokenId);
    }

    function testFuzz_expiredSeedCanOnlyRescheduleToUnknownFuture(uint16 expiryDistance) public {
        uint256 tokenId = _claim(operator, operator, OPERATOR_KEY, 2, "");
        (uint64 originalTarget, uint32 originalRound,,,) = token.seedState(tokenId);

        vm.roll(uint256(originalTarget) + token.BLOCKHASH_WINDOW());
        vm.expectRevert(abi.encodeWithSelector(NFHToken.SeedCommitNotExpired.selector, tokenId, originalTarget));
        token.rescheduleSeed(tokenId);

        uint256 extra = bound(uint256(expiryDistance), 1, 10_000);
        vm.roll(uint256(originalTarget) + token.BLOCKHASH_WINDOW() + extra);
        uint64 nextTarget = token.rescheduleSeed(tokenId);
        (uint64 storedTarget, uint32 round, bool finalized, bytes32 entropyCommitment, bytes32 seed) =
            token.seedState(tokenId);

        assertEq(nextTarget, block.number + token.SEED_TARGET_DELAY());
        assertEq(storedTarget, nextTarget);
        assertEq(round, originalRound + 1);
        assertFalse(finalized);
        assertTrue(entropyCommitment != bytes32(0));
        assertEq(seed, bytes32(0));
    }

    function test_replayCannotMintTwice() public {
        NFHClaimMinter.AgentClaim memory request = _request(operator, operator, 7);
        bytes32 digest = minter.claimDigest(request);
        bytes memory operatorSignature = _sign(OPERATOR_KEY, digest);
        minter.claim(request, operatorSignature, _sign(AGENT_KEY, digest), "", new bytes32[](0));

        vm.expectRevert(NFHClaimMinter.NonceAlreadyUsed.selector);
        minter.claim(request, operatorSignature, _sign(AGENT_KEY, digest), "", new bytes32[](0));
        assertEq(minter.totalClaims(), 1);
        assertEq(token.totalSupply(), 1);
    }

    function testFuzz_deadlineIsInclusiveAndExpiredClaimsRollBack(uint32 delay) public {
        uint256 boundedDelay = bound(uint256(delay), 1, 30 days);
        NFHClaimMinter.AgentClaim memory expired = _request(operator, operator, 70);
        expired.deadline = block.timestamp + boundedDelay;
        bytes32 expiredDigest = minter.claimDigest(expired);
        vm.warp(expired.deadline + 1);
        vm.expectRevert(NFHClaimMinter.ClaimExpired.selector);
        minter.claim(expired, _sign(OPERATOR_KEY, expiredDigest), _sign(AGENT_KEY, expiredDigest), "", new bytes32[](0));
        assertFalse(minter.usedNonces(operator, 70));
        assertEq(token.totalSupply(), 0);

        NFHClaimMinter.AgentClaim memory exact = _request(operator, operator, 71);
        exact.deadline = block.timestamp;
        bytes32 exactDigest = minter.claimDigest(exact);
        minter.claim(exact, _sign(OPERATOR_KEY, exactDigest), _sign(AGENT_KEY, exactDigest), "", new bytes32[](0));
        assertEq(token.ownerOf(0), operator);
    }

    function test_distinctEOARecipientMustSignExactPayload() public {
        NFHClaimMinter.AgentClaim memory request = _request(operator, recipient, 8);
        bytes32 digest = minter.claimDigest(request);

        vm.expectRevert(NFHClaimMinter.InvalidRecipientSignature.selector);
        minter.claim(request, _sign(OPERATOR_KEY, digest), _sign(AGENT_KEY, digest), "", new bytes32[](0));

        minter.claim(
            request,
            _sign(OPERATOR_KEY, digest),
            _sign(AGENT_KEY, digest),
            _sign(RECIPIENT_KEY, digest),
            new bytes32[](0)
        );
        assertEq(token.ownerOf(0), recipient);
    }

    function test_ERC1271RecipientConsentWorksAndRevertingWalletFailsClosed() public {
        MockERC1271Recipient smartRecipient = new MockERC1271Recipient(recipient);
        NFHClaimMinter.AgentClaim memory validRequest = _request(operator, address(smartRecipient), 9);
        bytes32 validDigest = minter.claimDigest(validRequest);
        minter.claim(
            validRequest,
            _sign(OPERATOR_KEY, validDigest),
            _sign(AGENT_KEY, validDigest),
            _sign(RECIPIENT_KEY, validDigest),
            new bytes32[](0)
        );
        assertEq(token.ownerOf(0), address(smartRecipient));

        RevertingERC1271Receiver hostile = new RevertingERC1271Receiver();
        NFHClaimMinter.AgentClaim memory hostileRequest = _request(operator, address(hostile), 10);
        bytes32 hostileDigest = minter.claimDigest(hostileRequest);
        vm.expectRevert(NFHClaimMinter.InvalidRecipientSignature.selector);
        minter.claim(
            hostileRequest,
            _sign(OPERATOR_KEY, hostileDigest),
            _sign(AGENT_KEY, hostileDigest),
            hex"1234",
            new bytes32[](0)
        );
        assertFalse(minter.usedNonces(operator, 10));
    }

    function test_ERC1271OperatorAndAgentCanAuthorizeWithoutEOAFallback() public {
        MockERC1271Recipient operatorWallet = new MockERC1271Recipient(operator);
        MockERC1271Recipient agentWallet = new MockERC1271Recipient(agent);
        NFHClaimMinter.AgentClaim memory request = _request(address(operatorWallet), address(operatorWallet), 72);
        request.agent = address(agentWallet);
        bytes32 digest = minter.claimDigest(request);

        minter.claim(request, _sign(OPERATOR_KEY, digest), _sign(AGENT_KEY, digest), "", new bytes32[](0));
        assertEq(token.ownerOf(0), address(operatorWallet));
        assertEq(token.originAgent(0), address(agentWallet));
        assertTrue(minter.usedNonces(address(operatorWallet), 72));
    }

    function test_hostileERC721ReceiverRollsBackEveryQuotaAndNonce() public {
        RejectingReceiver rejecting = new RejectingReceiver(recipient);
        NFHClaimMinter.AgentClaim memory request = _request(operator, address(rejecting), 11);
        bytes32 digest = minter.claimDigest(request);

        vm.expectRevert(RejectingReceiver.Rejected.selector);
        minter.claim(
            request,
            _sign(OPERATOR_KEY, digest),
            _sign(AGENT_KEY, digest),
            _sign(RECIPIENT_KEY, digest),
            new bytes32[](0)
        );

        assertEq(minter.totalClaims(), 0);
        assertEq(token.claimMinted(), 0);
        assertEq(token.totalSupply(), 0);
        assertEq(token.walletClaimMinted(address(rejecting)), 0);
        assertEq(token.walletMinted(address(rejecting)), 0);
        assertFalse(minter.usedNonces(operator, 11));
    }

    function test_hostileReserveReceiverRollsBackGiftNonceAndQuota() public {
        RejectingReceiver rejecting = new RejectingReceiver(recipient);
        string memory record = "NFH reserve canary";
        NFHToken.ReserveGift memory gift = NFHToken.ReserveGift({
            operator: address(this),
            agent: agent,
            recipient: address(rejecting),
            manifestHash: MANIFEST,
            statement: STATEMENT,
            stewardshipHash: keccak256(bytes(record)),
            nonce: 73,
            deadline: block.timestamp + 1 days
        });
        bytes32 digest = token.reserveGiftDigest(gift);
        vm.expectRevert(RejectingReceiver.Rejected.selector);
        token.giftFromReserve(gift, record, _sign(AGENT_KEY, digest), _sign(RECIPIENT_KEY, digest));

        assertEq(token.reserveMinted(), 0);
        assertEq(token.totalSupply(), 0);
        assertEq(token.walletMinted(address(rejecting)), 0);
        assertFalse(token.usedReserveGiftNonces(address(rejecting), 73));
    }

    function test_validatorRejectionAndFrozenCodeChangeFailClosed() public {
        MockTransferValidator validator = new MockTransferValidator();
        token.setTransferValidator(address(validator));
        uint256 tokenId = _claim(operator, operator, OPERATOR_KEY, 12, "");

        validator.setTransfersAllowed(false);
        vm.prank(operator);
        vm.expectRevert(MockTransferValidator.TransferRejected.selector);
        token.transferFrom(operator, recipient, tokenId);
        assertEq(token.ownerOf(tokenId), operator);
        assertEq(token.transferCount(tokenId), 0);

        validator.setTransfersAllowed(true);
        token.freezeTransferValidator();
        vm.etch(address(validator), hex"60006000fd");
        vm.prank(operator);
        vm.expectRevert(NFHToken.TransferValidatorCodeChanged.selector);
        token.transferFrom(operator, recipient, tokenId);
        assertEq(token.ownerOf(tokenId), operator);
    }

    function test_missingOriginEvidenceNeverConsumesState() public {
        NFHClaimMinter.AgentClaim memory request = _request(operator, operator, 13);
        request.manifestHash = bytes32(0);
        bytes32 digest = minter.claimDigest(request);
        vm.expectRevert(NFHClaimMinter.MissingManifestHash.selector);
        minter.claim(request, _sign(OPERATOR_KEY, digest), _sign(AGENT_KEY, digest), "", new bytes32[](0));
        assertEq(token.totalSupply(), 0);
        assertFalse(minter.usedNonces(operator, 13));
    }

    function test_alternateMinterCannotIssueEvenWithValidOriginFields() public {
        address alternate = address(0xBEEF);
        bytes32 minterRole = token.MINTER_ROLE();
        uint8 publicAllocation = token.ALLOCATION_PUBLIC();
        vm.prank(alternate);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, alternate, minterRole)
        );
        token.mintFromClaim(alternate, agent, alternate, MANIFEST, STATEMENT, publicAllocation);
        assertEq(token.totalSupply(), 0);
    }

    function test_protocolRoleFreezePinsSoleComponentsAndDisablesAdminMutation() public {
        NFHAgentState state = new NFHAgentState(address(token));
        token.grantRole(token.STATE_ROLE(), address(state));
        token.freezeProtocolRoles(address(minter), address(state));

        assertTrue(token.protocolRolesFrozen());
        assertEq(token.frozenMinter(), address(minter));
        assertEq(token.frozenState(), address(state));
        assertEq(token.frozenMinterCodeHash(), address(minter).codehash);
        assertEq(token.frozenStateCodeHash(), address(state).codehash);

        bytes32 minterRole = token.MINTER_ROLE();
        uint8 publicAllocation = token.ALLOCATION_PUBLIC();
        vm.expectRevert(NFHToken.ProtocolRolesAreFrozen.selector);
        token.grantRole(minterRole, address(0xBEEF));
        vm.expectRevert(NFHToken.OwnershipIsFrozen.selector);
        token.transferOwnership(address(0xBEEF));

        vm.etch(address(minter), hex"60006000fd");
        vm.prank(address(minter));
        vm.expectRevert(abi.encodeWithSelector(NFHToken.ProtocolComponentCodeChanged.selector, address(minter)));
        token.mintFromClaim(operator, agent, operator, MANIFEST, STATEMENT, publicAllocation);
    }

    function test_protocolRoleFreezeRejectsSingleEOAOwner() public {
        NFHToken eoaOwned =
            new NFHToken(operator, operator, address(renderer), address(0), "data:application/json,{}");
        NFHClaimMinter eoaMinter = new NFHClaimMinter(operator, address(eoaOwned), STATEMENT);
        NFHAgentState eoaState = new NFHAgentState(address(eoaOwned));

        vm.startPrank(operator);
        eoaOwned.grantRole(eoaOwned.MINTER_ROLE(), address(eoaMinter));
        eoaOwned.grantRole(eoaOwned.STATE_ROLE(), address(eoaState));
        vm.expectRevert();
        eoaOwned.freezeProtocolRoles(address(eoaMinter), address(eoaState));
        vm.stopPrank();
    }

    function test_walletSpecificQuotaOverrideSurfaceDoesNotExist() public {
        (bool success,) = address(token).call(
            abi.encodeWithSignature("setWalletClaimLimitOverride(address,uint256,uint256)", operator, 10, 10)
        );
        assertFalse(success);
        assertEq(token.walletClaimMinted(operator), 0);
        assertEq(token.walletMinted(operator), 0);
    }

    function _claim(
        address claimOperator,
        address claimRecipient,
        uint256 operatorKey,
        uint256 nonce,
        bytes memory recipientSignature
    ) internal returns (uint256 tokenId) {
        NFHClaimMinter.AgentClaim memory request = _request(claimOperator, claimRecipient, nonce);
        bytes32 digest = minter.claimDigest(request);
        tokenId = minter.claim(
            request, _sign(operatorKey, digest), _sign(AGENT_KEY, digest), recipientSignature, new bytes32[](0)
        );
    }

    function _request(address claimOperator, address claimRecipient, uint256 nonce)
        internal
        view
        returns (NFHClaimMinter.AgentClaim memory request)
    {
        request = NFHClaimMinter.AgentClaim({
            operator: claimOperator,
            agent: agent,
            recipient: claimRecipient,
            manifestHash: MANIFEST,
            statement: STATEMENT,
            maxPayment: 0,
            nonce: nonce,
            deadline: block.timestamp + 1 days,
            allocation: minter.ALLOCATION_PUBLIC()
        });
    }

    function _sign(uint256 key, bytes32 digest) internal pure returns (bytes memory signature) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        signature = abi.encodePacked(r, s, v);
    }
}
