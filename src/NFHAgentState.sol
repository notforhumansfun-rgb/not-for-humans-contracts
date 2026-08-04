// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {INFHToken} from "./interfaces/INFHToken.sol";
import {INFHAgentStateView} from "./interfaces/INFHAgentStateView.sol";

/// @notice Versionable, non-custodial ledger for live agent delegation and interaction receipts.
contract NFHAgentState is EIP712, INFHAgentStateView {
    uint32 public constant PERMISSION_INTERACT = 1 << 0;

    struct DelegateConsent {
        uint256 tokenId;
        address owner;
        address agent;
        uint32 permissions;
        uint64 validUntil;
        uint256 nonce;
    }

    struct Delegate {
        address agent;
        // Binds delegation to the exact ownership epoch. Any transfer (including round-trips back to
        // the original owner) increments the token's transferCount, permanently invalidating this record.
        uint256 transferCountAtSet;
        uint32 permissions;
        uint64 validUntil;
    }

    bytes32 public constant DELEGATE_CONSENT_TYPEHASH = keccak256(
        "DelegateConsent(uint256 tokenId,address owner,address agent,uint32 permissions,uint64 validUntil,uint256 nonce)"
    );

    INFHToken public immutable token;

    mapping(uint256 tokenId => Delegate) public delegateOf;
    mapping(address agent => mapping(uint256 nonce => bool used)) public usedDelegateNonces;
    mapping(uint256 tokenId => uint256 count) public interactionCount;
    mapping(uint256 tokenId => uint256 blockNumber) public lastInteractionBlock;
    mapping(uint256 tokenId => uint256 count) public publicPingCount;

    event DelegateSet(
        uint256 indexed tokenId,
        address indexed owner,
        address indexed agent,
        uint32 permissions,
        uint64 validUntil
    );
    event DelegateCleared(uint256 indexed tokenId, address indexed owner);
    event AgentInteraction(
        uint256 indexed tokenId,
        address indexed agent,
        bytes32 indexed actionHash,
        uint256 interactionCount
    );
    event PublicPing(uint256 indexed tokenId, address indexed caller, uint256 publicPingCount);

    error AgentSignatureInvalid();
    error ConsentExpired();
    error ConsentNonceUsed();
    error NotCurrentOwner();
    error NotAuthorizedAgent();
    error InvalidPermissions();
    error MissingActionHash();
    error OwnerMismatch();
    error ZeroAddress();

    constructor(address tokenAddress) EIP712("NOT FOR HUMANS Agent State", "1") {
        if (tokenAddress == address(0)) revert ZeroAddress();
        token = INFHToken(tokenAddress);
    }

    function delegateDigest(DelegateConsent calldata consent) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            DELEGATE_CONSENT_TYPEHASH,
            consent.tokenId,
            consent.owner,
            consent.agent,
            consent.permissions,
            consent.validUntil,
            consent.nonce
        )));
    }

    function setDelegate(DelegateConsent calldata consent, bytes calldata agentSignature) external {
        address currentOwner = token.ownerOf(consent.tokenId);
        if (msg.sender != currentOwner) revert NotCurrentOwner();
        if (consent.owner != currentOwner) revert OwnerMismatch();
        if (consent.agent == address(0)) revert ZeroAddress();
        if (consent.permissions != PERMISSION_INTERACT) revert InvalidPermissions();
        if (block.timestamp > consent.validUntil) revert ConsentExpired();
        if (usedDelegateNonces[consent.agent][consent.nonce]) revert ConsentNonceUsed();

        bytes32 digest = delegateDigest(consent);
        if (!SignatureChecker.isValidSignatureNow(consent.agent, digest, agentSignature)) {
            revert AgentSignatureInvalid();
        }

        usedDelegateNonces[consent.agent][consent.nonce] = true;
        delegateOf[consent.tokenId] = Delegate({
            agent: consent.agent,
            transferCountAtSet: token.transferCount(consent.tokenId),
            permissions: consent.permissions,
            validUntil: consent.validUntil
        });
        emit DelegateSet(
            consent.tokenId,
            currentOwner,
            consent.agent,
            consent.permissions,
            consent.validUntil
        );
        token.notifyMetadataUpdate(
            consent.tokenId,
            consent.agent,
            interactionCount[consent.tokenId],
            lastInteractionBlock[consent.tokenId]
        );
    }

    function clearDelegate(uint256 tokenId) external {
        address currentOwner = token.ownerOf(tokenId);
        if (msg.sender != currentOwner) revert NotCurrentOwner();
        delete delegateOf[tokenId];
        emit DelegateCleared(tokenId, currentOwner);
        token.notifyMetadataUpdate(
            tokenId,
            currentAgent(tokenId),
            interactionCount[tokenId],
            lastInteractionBlock[tokenId]
        );
    }

    function currentAgent(uint256 tokenId) public view returns (address) {
        address currentOwner = token.ownerOf(tokenId);
        Delegate memory currentDelegate = delegateOf[tokenId];
        if (
            currentDelegate.agent != address(0)
                && currentDelegate.transferCountAtSet == token.transferCount(tokenId)
                && block.timestamp <= currentDelegate.validUntil
                && currentDelegate.permissions & PERMISSION_INTERACT != 0
        ) {
            return currentDelegate.agent;
        }

        if (currentOwner == token.originRecipient(tokenId)) return token.originAgent(tokenId);
        return address(0);
    }

    function interact(uint256 tokenId, bytes32 actionHash) external {
        if (actionHash == bytes32(0)) revert MissingActionHash();
        if (msg.sender != currentAgent(tokenId)) revert NotAuthorizedAgent();
        uint256 count = ++interactionCount[tokenId];
        lastInteractionBlock[tokenId] = block.number;
        emit AgentInteraction(tokenId, msg.sender, actionHash, count);
        token.notifyMetadataUpdate(tokenId, msg.sender, count, block.number);
    }

    function ping(uint256 tokenId) external {
        address existingOwner = token.ownerOf(tokenId);
        assert(existingOwner != address(0));
        uint256 count = ++publicPingCount[tokenId];
        emit PublicPing(tokenId, msg.sender, count);
    }
}
