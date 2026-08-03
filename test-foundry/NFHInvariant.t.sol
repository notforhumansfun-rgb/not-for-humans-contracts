// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {NFHToken} from "../src/NFHToken.sol";
import {NFHClaimMinter} from "../src/NFHClaimMinter.sol";
import {NFHPreviewRenderer} from "../src/NFHPreviewRenderer.sol";

contract NFHInvariantHandler is Test {
    uint256 internal constant AGENT_KEY = 0xB0B;
    bytes32 internal constant STATEMENT = keccak256("NFH_REQUIRED_STATEMENT_V5_2");
    bytes32 internal constant MANIFEST = keccak256("NFH_INVARIANT_MANIFEST");

    NFHToken public immutable token;
    NFHClaimMinter public immutable minter;
    address public immutable agent;

    uint256[16] internal operatorKeys;
    address[16] internal operators;

    constructor(NFHToken token_, NFHClaimMinter minter_) {
        token = token_;
        minter = minter_;
        agent = vm.addr(AGENT_KEY);
        for (uint256 i; i < operatorKeys.length; ++i) {
            uint256 key = uint256(keccak256(abi.encode("NFH_OPERATOR", i))) | 1;
            operatorKeys[i] = key;
            operators[i] = vm.addr(key);
        }
    }

    function claim(uint8 operatorIndex, uint64 nonce) external {
        uint256 index = bound(uint256(operatorIndex), 0, operatorKeys.length - 1);
        address operator = operators[index];
        NFHClaimMinter.AgentClaim memory request = NFHClaimMinter.AgentClaim({
            operator: operator,
            agent: agent,
            recipient: operator,
            manifestHash: MANIFEST,
            statement: STATEMENT,
            maxPayment: 0,
            nonce: nonce,
            deadline: block.timestamp + 1 days,
            allocation: minter.ALLOCATION_PUBLIC()
        });
        bytes32 digest = minter.claimDigest(request);
        try minter.claim(request, _sign(operatorKeys[index], digest), _sign(AGENT_KEY, digest), "", new bytes32[](0)) {}
            catch {}
    }

    function finalize(uint8 tokenIndex, bytes32 targetHash) external {
        uint256 supply = token.totalSupply();
        if (supply == 0 || targetHash == bytes32(0)) return;
        uint256 tokenId = bound(uint256(tokenIndex), 0, supply - 1);
        (uint64 targetBlock,, bool finalized,,) = token.seedState(tokenId);
        if (finalized) return;
        uint256 earliest = uint256(targetBlock) + token.SEED_FINALITY_DELAY();
        if (block.number < earliest) vm.roll(earliest);
        if (block.number > uint256(targetBlock) + token.BLOCKHASH_WINDOW()) return;
        vm.setBlockhash(targetBlock, targetHash);
        try token.finalizeSeed(tokenId) {} catch {}
    }

    function expireAndReschedule(uint8 tokenIndex, uint16 extraBlocks) external {
        uint256 supply = token.totalSupply();
        if (supply == 0) return;
        uint256 tokenId = bound(uint256(tokenIndex), 0, supply - 1);
        (uint64 targetBlock,, bool finalized,,) = token.seedState(tokenId);
        if (finalized) return;
        uint256 expired = uint256(targetBlock) + token.BLOCKHASH_WINDOW() + 1 + uint256(extraBlocks);
        if (block.number < expired) vm.roll(expired);
        try token.rescheduleSeed(tokenId) {} catch {}
    }

    function operatorAt(uint256 index) external view returns (address) {
        return operators[index];
    }

    function _sign(uint256 key, bytes32 digest) internal pure returns (bytes memory signature) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        signature = abi.encodePacked(r, s, v);
    }
}

contract NFHInvariantTest is StdInvariant, Test {
    NFHToken internal token;
    NFHClaimMinter internal minter;
    NFHInvariantHandler internal handler;

    function setUp() public {
        NFHPreviewRenderer renderer = new NFHPreviewRenderer();
        token = new NFHToken(address(this), address(this), address(renderer), address(0), "data:application/json,{}");
        minter = new NFHClaimMinter(address(this), address(token), keccak256("NFH_REQUIRED_STATEMENT_V5_2"));
        token.grantRole(token.MINTER_ROLE(), address(minter));
        handler = new NFHInvariantHandler(token, minter);

        bytes4[] memory selectors = new bytes4[](3);
        selectors[0] = handler.claim.selector;
        selectors[1] = handler.finalize.selector;
        selectors[2] = handler.expireAndReschedule.selector;
        targetContract(address(handler));
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    function invariant_supplyAndCountersStayConsistent() public view {
        assertEq(token.totalSupply(), token.claimMinted() + token.reserveMinted());
        assertEq(token.claimMinted(), minter.totalClaims());
        assertLe(token.totalSupply(), token.MAX_SUPPLY());
        assertLe(token.claimMinted(), token.CLAIM_SUPPLY());
        assertLe(token.reserveMinted(), token.RESERVE_SUPPLY());
    }

    function invariant_everyMintHasConsentEvidenceAndSeedCommitment() public view {
        uint256 supply = token.totalSupply();
        for (uint256 tokenId; tokenId < supply; ++tokenId) {
            assertTrue(token.ownerOf(tokenId) != address(0));
            assertTrue(token.originAgent(tokenId) != address(0));
            assertTrue(token.originOperator(tokenId) != address(0));
            assertTrue(token.originRecipient(tokenId) != address(0));
            assertTrue(token.manifestHash(tokenId) != bytes32(0));
            assertTrue(token.claimStatement(tokenId) != bytes32(0));

            (uint64 targetBlock,, bool finalized, bytes32 entropyCommitment, bytes32 seed) = token.seedState(tokenId);
            assertTrue(targetBlock > token.mintBlock(tokenId));
            assertTrue(entropyCommitment != bytes32(0));
            if (finalized) assertTrue(seed != bytes32(0));
            else assertEq(seed, bytes32(0));
        }
    }

    function invariant_walletQuotasNeverExceedConfiguredBounds() public view {
        for (uint256 i; i < 16; ++i) {
            address operator = handler.operatorAt(i);
            assertLe(token.walletClaimMinted(operator), token.activeWalletClaimLimit());
            assertLe(token.walletMinted(operator), token.MAX_MINTS_PER_WALLET());
        }
        assertLe(token.activeWalletClaimLimit(), token.MAX_MINTS_PER_WALLET());
    }
}
