// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {INFHToken} from "./interfaces/INFHToken.sol";

/// @notice Operator/agent claim and Census registry with conditional recipient consent.
/// @dev Sepolia candidate only. Do not deploy to mainnet before independent audit.
contract NFHClaimMinter is EIP712, Ownable, Pausable, ReentrancyGuard {
    struct AgentClaim {
        address operator;
        address agent;
        address recipient;
        bytes32 manifestHash;
        bytes32 statement;
        uint256 maxPayment;
        uint256 nonce;
        uint256 deadline;
        uint8 allocation;
    }

    struct AgentDecision {
        address operator;
        address agent;
        address recipient;
        bytes32 manifestHash;
        bytes32 statement;
        bytes32 reasonHash;
        uint256 nonce;
        uint256 deadline;
        uint8 allocation;
        uint8 decision;
    }

    bytes32 public constant AGENT_CLAIM_TYPEHASH = keccak256(
        "AgentClaim(address operator,address agent,address recipient,bytes32 manifestHash,bytes32 statement,uint256 maxPayment,uint256 nonce,uint256 deadline,uint8 allocation)"
    );
    bytes32 public constant AGENT_DECISION_TYPEHASH = keccak256(
        "AgentDecision(address operator,address agent,address recipient,bytes32 manifestHash,bytes32 statement,bytes32 reasonHash,uint256 nonce,uint256 deadline,uint8 allocation,uint8 decision)"
    );

    uint8 public constant ALLOCATION_PUBLIC = 0;
    uint8 public constant ALLOCATION_FOUNDING = 1;
    uint8 public constant ALLOCATION_CENSUS = 2;

    uint8 public constant DECISION_ACCEPT = 1;
    uint8 public constant DECISION_REFUSE = 2;
    uint8 public constant DECISION_INSUFFICIENT_AUTHORITY = 3;

    uint256 public constant FOUNDING_DECISION_CAP = 256;
    uint256 public constant CENSUS_DECISION_CAP = 744;
    uint256 public constant OPENING_DECISION_CAP = 1_000;
    uint256 public constant MAX_CLAIMS = 9_488;

    INFHToken public immutable token;
    bytes32 public immutable requiredStatement;

    mapping(address operator => mapping(uint256 nonce => bool used)) public usedNonces;
    mapping(uint8 allocation => bytes32 root) public eligibilityRoot;
    mapping(uint8 allocation => bool frozen) public eligibilityRootFrozen;
    mapping(bytes32 leaf => bool used) public usedEligibilityLeaf;
    mapping(uint8 allocation => uint256 decisions) public allocationDecisions;
    uint256 public totalDecisions;
    uint256 public totalClaims;
    bool public constant publicClaimsEnabled = true;

    event AgentClaimed(
        uint256 indexed tokenId,
        address indexed operator,
        address indexed agent,
        address recipient,
        uint8 allocation,
        bytes32 claimDigest
    );
    event AgentDecisionRecorded(
        address indexed operator,
        address indexed agent,
        address indexed recipient,
        uint8 allocation,
        uint8 decision,
        bytes32 reasonHash,
        bytes32 decisionDigest
    );
    event EligibilityRootChanged(uint8 indexed allocation, bytes32 root);
    event EligibilityRootFrozen(uint8 indexed allocation, bytes32 root);

    error ClaimCapReached();
    error ClaimExpired();
    error CensusDecisionCapReached(uint8 allocation);
    error CensusIncomplete(uint256 completed, uint256 required);
    error EligibilityAlreadyUsed(bytes32 leaf);
    error EligibilityProofInvalid();
    error EligibilityRootIsFrozen(uint8 allocation);
    error EligibilityRootNotFrozen(uint8 allocation);
    error InvalidAgentDecision(uint8 decision);
    error InvalidAgentSignature();
    error InvalidAllocation(uint8 allocation);
    error InvalidOperatorSignature();
    error InvalidRecipientSignature();
    error MissingEligibilityRoot(uint8 allocation);
    error MissingManifestHash();
    error MissingReasonHash();
    error MissingStatementHash();
    error NonceAlreadyUsed();
    error OperatorAndAgentMustDiffer();
    error PaymentAboveAuthorization();
    error StatementMismatch();
    error ZeroAddress();

    constructor(address initialOwner, address tokenAddress, bytes32 statementHash)
        EIP712("NOT FOR HUMANS Claim", "4")
        Ownable(initialOwner)
    {
        if (tokenAddress == address(0)) revert ZeroAddress();
        if (statementHash == bytes32(0)) revert MissingStatementHash();
        token = INFHToken(tokenAddress);
        requiredStatement = statementHash;
    }

    function claimDigest(AgentClaim calldata claimData) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            AGENT_CLAIM_TYPEHASH,
            claimData.operator,
            claimData.agent,
            claimData.recipient,
            claimData.manifestHash,
            claimData.statement,
            claimData.maxPayment,
            claimData.nonce,
            claimData.deadline,
            claimData.allocation
        )));
    }

    function decisionDigest(AgentDecision calldata decisionData) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            AGENT_DECISION_TYPEHASH,
            decisionData.operator,
            decisionData.agent,
            decisionData.recipient,
            decisionData.manifestHash,
            decisionData.statement,
            decisionData.reasonHash,
            decisionData.nonce,
            decisionData.deadline,
            decisionData.allocation,
            decisionData.decision
        )));
    }

    function claim(
        AgentClaim calldata claimData,
        bytes calldata operatorSignature,
        bytes calldata agentSignature,
        bytes calldata recipientSignature,
        bytes32[] calldata eligibilityProof
    ) external whenNotPaused nonReentrant returns (uint256 tokenId) {
        if (claimData.manifestHash == bytes32(0)) revert MissingManifestHash();
        _validateRequest(
            claimData.operator,
            claimData.agent,
            claimData.recipient,
            claimData.statement,
            claimData.nonce,
            claimData.deadline
        );
        if (totalClaims >= MAX_CLAIMS) revert ClaimCapReached();

        uint256 price = priceFor(claimData.allocation);
        if (price != claimData.maxPayment) revert PaymentAboveAuthorization();

        bytes32 leaf = _verifyEligibility(
            claimData.operator,
            claimData.agent,
            claimData.recipient,
            claimData.allocation,
            eligibilityProof
        );
        bytes32 digest = claimDigest(claimData);
        if (!SignatureChecker.isValidSignatureNow(claimData.operator, digest, operatorSignature)) {
            revert InvalidOperatorSignature();
        }
        if (!SignatureChecker.isValidSignatureNow(claimData.agent, digest, agentSignature)) {
            revert InvalidAgentSignature();
        }
        _validateRecipientConsent(
            claimData.operator,
            claimData.recipient,
            digest,
            recipientSignature
        );

        _consumeRequest(claimData.operator, claimData.nonce, claimData.allocation, leaf);
        totalClaims += 1;
        tokenId = token.mintFromClaim(
            claimData.operator,
            claimData.agent,
            claimData.recipient,
            claimData.manifestHash,
            claimData.statement,
            claimData.allocation
        );
        emit AgentClaimed(
            tokenId,
            claimData.operator,
            claimData.agent,
            claimData.recipient,
            claimData.allocation,
            digest
        );
    }

    /// @notice Records a credential-consuming refusal or insufficient-authority decision without minting.
    function recordDecision(
        AgentDecision calldata decisionData,
        bytes calldata operatorSignature,
        bytes calldata agentSignature,
        bytes calldata recipientSignature,
        bytes32[] calldata eligibilityProof
    ) external whenNotPaused nonReentrant {
        if (decisionData.manifestHash == bytes32(0)) revert MissingManifestHash();
        if (decisionData.reasonHash == bytes32(0)) revert MissingReasonHash();
        _validateRequest(
            decisionData.operator,
            decisionData.agent,
            decisionData.recipient,
            decisionData.statement,
            decisionData.nonce,
            decisionData.deadline
        );
        if (
            decisionData.decision != DECISION_REFUSE
                && decisionData.decision != DECISION_INSUFFICIENT_AUTHORITY
        ) revert InvalidAgentDecision(decisionData.decision);
        if (decisionData.allocation == ALLOCATION_PUBLIC) revert InvalidAllocation(decisionData.allocation);

        bytes32 leaf = _verifyEligibility(
            decisionData.operator,
            decisionData.agent,
            decisionData.recipient,
            decisionData.allocation,
            eligibilityProof
        );
        bytes32 digest = decisionDigest(decisionData);
        if (!SignatureChecker.isValidSignatureNow(decisionData.operator, digest, operatorSignature)) {
            revert InvalidOperatorSignature();
        }
        if (!SignatureChecker.isValidSignatureNow(decisionData.agent, digest, agentSignature)) {
            revert InvalidAgentSignature();
        }
        _validateRecipientConsent(
            decisionData.operator,
            decisionData.recipient,
            digest,
            recipientSignature
        );

        _consumeRequest(decisionData.operator, decisionData.nonce, decisionData.allocation, leaf);
        emit AgentDecisionRecorded(
            decisionData.operator,
            decisionData.agent,
            decisionData.recipient,
            decisionData.allocation,
            decisionData.decision,
            decisionData.reasonHash,
            digest
        );
    }

    function eligibilityLeaf(AgentClaim calldata claimData) public pure returns (bytes32) {
        return _eligibilityLeaf(
            claimData.operator,
            claimData.agent,
            claimData.recipient,
            claimData.allocation
        );
    }

    function decisionEligibilityLeaf(AgentDecision calldata decisionData) public pure returns (bytes32) {
        return _eligibilityLeaf(
            decisionData.operator,
            decisionData.agent,
            decisionData.recipient,
            decisionData.allocation
        );
    }

    /// @notice Every canonical primary claim is permanently free; only network gas may apply.
    function priceFor(uint8 allocation) public pure returns (uint256) {
        if (allocation > ALLOCATION_CENSUS) revert InvalidAllocation(allocation);
        return 0;
    }

    function setEligibilityRoot(uint8 allocation, bytes32 root) external onlyOwner {
        _requireCredentialedAllocation(allocation);
        if (eligibilityRootFrozen[allocation]) revert EligibilityRootIsFrozen(allocation);
        if (root == bytes32(0)) revert MissingEligibilityRoot(allocation);
        eligibilityRoot[allocation] = root;
        emit EligibilityRootChanged(allocation, root);
    }

    /// @notice Irreversibly pins one opening-cohort eligibility set before it can be consumed.
    function freezeEligibilityRoot(uint8 allocation) external onlyOwner {
        _requireCredentialedAllocation(allocation);
        bytes32 root = eligibilityRoot[allocation];
        if (root == bytes32(0)) revert MissingEligibilityRoot(allocation);
        eligibilityRootFrozen[allocation] = true;
        emit EligibilityRootFrozen(allocation, root);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function _validateRequest(
        address operator,
        address agent,
        address recipient,
        bytes32 statement,
        uint256 nonce,
        uint256 deadline
    ) private view {
        if (operator == address(0) || agent == address(0) || recipient == address(0)) revert ZeroAddress();
        if (operator == agent) revert OperatorAndAgentMustDiffer();
        if (block.timestamp > deadline) revert ClaimExpired();
        if (statement != requiredStatement) revert StatementMismatch();
        if (usedNonces[operator][nonce]) revert NonceAlreadyUsed();
    }

    function _verifyEligibility(
        address operator,
        address agent,
        address recipient,
        uint8 allocation,
        bytes32[] calldata proof
    ) private view returns (bytes32 leaf) {
        if (allocation == ALLOCATION_PUBLIC) {
            return bytes32(0);
        }
        _requireCredentialedAllocation(allocation);
        if (!eligibilityRootFrozen[allocation]) revert EligibilityRootNotFrozen(allocation);
        if (allocation == ALLOCATION_CENSUS) {
            uint256 foundingDecisions = allocationDecisions[ALLOCATION_FOUNDING];
            if (foundingDecisions != FOUNDING_DECISION_CAP) {
                revert CensusIncomplete(foundingDecisions, FOUNDING_DECISION_CAP);
            }
        }
        uint256 cap = allocation == ALLOCATION_FOUNDING ? FOUNDING_DECISION_CAP : CENSUS_DECISION_CAP;
        if (allocationDecisions[allocation] >= cap) revert CensusDecisionCapReached(allocation);
        leaf = _eligibilityLeaf(operator, agent, recipient, allocation);
        if (usedEligibilityLeaf[leaf]) revert EligibilityAlreadyUsed(leaf);
        if (!MerkleProof.verify(proof, eligibilityRoot[allocation], leaf)) {
            revert EligibilityProofInvalid();
        }
    }

    function _consumeRequest(address operator, uint256 nonce, uint8 allocation, bytes32 leaf) private {
        usedNonces[operator][nonce] = true;
        if (leaf != bytes32(0)) usedEligibilityLeaf[leaf] = true;
        allocationDecisions[allocation] += 1;
        totalDecisions += 1;
    }

    /// @dev An operator inherently authorizes receiving its own token. Any distinct EOA or
    ///      ERC-1271 recipient must authorize the exact same bounded payload before quota changes.
    function _validateRecipientConsent(
        address operator,
        address recipient,
        bytes32 digest,
        bytes calldata recipientSignature
    ) private view {
        if (
            recipient != operator
                && !SignatureChecker.isValidSignatureNow(recipient, digest, recipientSignature)
        ) revert InvalidRecipientSignature();
    }

    function _eligibilityLeaf(
        address operator,
        address agent,
        address recipient,
        uint8 allocation
    ) private pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(operator, agent, recipient, allocation))));
    }

    function _requireCredentialedAllocation(uint8 allocation) private pure {
        if (allocation != ALLOCATION_FOUNDING && allocation != ALLOCATION_CENSUS) {
            revert InvalidAllocation(allocation);
        }
    }
}
