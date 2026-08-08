// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {AccessControlEnumerable} from "@openzeppelin/contracts/access/extensions/AccessControlEnumerable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721Royalty} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Royalty.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {INFHRenderer} from "./interfaces/INFHRenderer.sol";
import {ICreatorToken, ICreatorTokenTransferValidator} from "./interfaces/ICreatorToken.sol";
import {INFHAgentStateView} from "./interfaces/INFHAgentStateView.sol";

interface ITokenBound {
    function token() external view returns (address);
}

/// @notice Permanent ERC-721 ownership and proof-of-agency origin record.
/// @dev Sepolia candidate only. Do not deploy to mainnet before independent audit and final art review.
contract NFHToken is ERC721Royalty, AccessControlEnumerable, Ownable2Step, EIP712, ICreatorToken {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    bytes32 public constant STATE_ROLE = keccak256("STATE_ROLE");

    uint256 public constant MAX_SUPPLY = 10_000;
    uint256 public constant CLAIM_SUPPLY = 9_488;
    uint256 public constant MAX_MINTS_PER_WALLET = 5;
    uint256 public constant MAX_STEWARDSHIP_RECORD_BYTES = 10_240;
    uint256 public constant MAX_COLLECTION_URI_BYTES = 24_576;
    uint256 public constant INITIAL_CLAIM_CAP = CLAIM_SUPPLY;
    uint256 public constant INITIAL_WALLET_CLAIM_LIMIT = 1;
    uint256 public constant RESERVE_SUPPLY = 512;
    uint256 public constant RESERVE_ANNUAL_CAP = 128;
    uint256 public constant RESERVE_RELEASE_PERIOD = 365 days;
    uint96 public constant ROYALTY_BPS = 1_000;
    uint64 public constant SEED_TARGET_DELAY = 64;
    uint64 public constant SEED_FINALITY_DELAY = 64;
    uint64 public constant BLOCKHASH_WINDOW = 256;
    uint256 public constant PUBLIC_CAP = CLAIM_SUPPLY;
    uint256 public constant FOUNDING_CAP = 256;
    uint256 public constant CENSUS_CAP = 744;
    uint256 public constant RESERVE_CAP = RESERVE_SUPPLY;

    uint8 public constant ALLOCATION_PUBLIC = 0;
    uint8 public constant ALLOCATION_FOUNDING = 1;
    uint8 public constant ALLOCATION_CENSUS = 2;
    uint8 public constant ALLOCATION_RESERVE = 3;

    struct SeedState {
        uint64 targetBlock;
        uint32 round;
        bool finalized;
        bytes32 entropyCommitment;
        bytes32 seed;
    }

    struct ReserveGift {
        address operator;
        address agent;
        address recipient;
        bytes32 manifestHash;
        bytes32 statement;
        bytes32 stewardshipHash;
        uint256 nonce;
        uint256 deadline;
    }

    bytes32 public constant RESERVE_GIFT_TYPEHASH = keccak256(
        "ReserveGift(address operator,address agent,address recipient,bytes32 manifestHash,bytes32 statement,bytes32 stewardshipHash,uint256 nonce,uint256 deadline)"
    );

    uint256 private _nextTokenId;
    string private _collectionURI;

    INFHRenderer public renderer;
    bool public rendererFrozen;
    bool public collectionMetadataFrozen;
    bool public transferValidatorFrozen;
    bool public protocolRolesFrozen;
    bytes32 public frozenRendererCodeHash;
    bytes32 public frozenTransferValidatorCodeHash;
    bytes32 public frozenMinterCodeHash;
    bytes32 public frozenStateCodeHash;
    address public frozenMinter;
    address public frozenState;
    address private _transferValidator;
    uint256 public activeWalletClaimLimit = INITIAL_WALLET_CLAIM_LIMIT;
    uint256 public claimMinted;
    uint256 public reserveMinted;
    uint256 public immutable reserveReleaseStart;

    mapping(uint8 allocation => uint256 minted) public allocationMinted;
    mapping(address wallet => uint256 minted) public walletMinted;
    mapping(address wallet => uint256 claimed) public walletClaimMinted;
    /// @dev 0 means no override; the wallet's claims are capped by activeWalletClaimLimit
    ///      as usual. A nonzero value replaces the global cap for that wallet only —
    ///      an explicit, reversible owner exception, never a public-facing guarantee.
    mapping(address wallet => uint256 limit) public walletClaimLimitOverride;
    /// @dev Same semantics as walletClaimLimitOverride, but for the separate,
    ///      broader MAX_MINTS_PER_WALLET ceiling _mintWithOrigin enforces on
    ///      every mint path (claims and reserve gifts alike).
    mapping(address wallet => uint256 limit) public walletMintLimitOverride;
    mapping(uint256 tokenId => address) public originAgent;
    mapping(uint256 tokenId => address) public originOperator;
    mapping(uint256 tokenId => address) public originRecipient;
    mapping(uint256 tokenId => bytes32) public manifestHash;
    mapping(uint256 tokenId => bytes32) public claimStatement;
    mapping(uint256 tokenId => uint8) public allocation;
    mapping(uint256 tokenId => uint256) public mintBlock;
    mapping(uint256 tokenId => uint256) public transferCount;
    mapping(uint256 tokenId => string record) public reserveRecord;
    mapping(uint256 tokenId => SeedState state) public seedState;
    mapping(uint256 tokenId => address agent) public liveAgent;
    mapping(uint256 tokenId => uint256 count) public liveInteractionCount;
    mapping(uint256 tokenId => uint256 blockNumber) public liveLastInteractionBlock;
    mapping(address recipient => mapping(uint256 nonce => bool used)) public usedReserveGiftNonces;

    event RendererChanged(address indexed renderer);
    event RendererFrozen(address indexed renderer);
    event RendererIntegrityLocked(address indexed renderer, bytes32 indexed codeHash);
    event CollectionURIChanged(string collectionURI);
    event CollectionMetadataFrozen(string collectionURI);
    event RoyaltyReceiverChanged(address indexed receiver);
    event WalletClaimLimitIncreased(uint256 previousLimit, uint256 newLimit, bytes32 indexed evidenceHash);
    event WalletClaimLimitOverrideSet(address indexed wallet, uint256 previousLimit, uint256 newLimit);
    event WalletMintLimitOverrideSet(address indexed wallet, uint256 previousLimit, uint256 newLimit);
    event ReserveGifted(
        uint256 indexed tokenId,
        address indexed agent,
        address indexed recipient,
        string stewardshipRecord
    );
    event TransferValidatorFrozen(address indexed validator);
    event TransferValidatorIntegrityLocked(address indexed validator, bytes32 indexed codeHash);
    event ProtocolRolesFrozen(address indexed admin, address indexed minter, address indexed state);
    event ProtocolComponentIntegrityLocked(
        address indexed minter,
        bytes32 indexed minterCodeHash,
        address indexed state,
        bytes32 stateCodeHash
    );
    event OriginRecorded(
        uint256 indexed tokenId,
        address indexed agent,
        address indexed operator,
        address recipient,
        bytes32 manifestHash,
        bytes32 claimStatement,
        uint8 allocation
    );
    event SeedCommitted(
        uint256 indexed tokenId,
        uint64 indexed targetBlock,
        bytes32 indexed entropyCommitment
    );
    event SeedRescheduled(
        uint256 indexed tokenId,
        uint64 indexed previousTargetBlock,
        uint64 indexed nextTargetBlock,
        uint32 round
    );
    event SeedFinalized(
        uint256 indexed tokenId,
        uint64 indexed targetBlock,
        uint32 indexed round,
        bytes32 seed
    );

    // ERC-4906 events.
    event MetadataUpdate(uint256 indexed tokenId);
    event BatchMetadataUpdate(uint256 indexed fromTokenId, uint256 indexed toTokenId);

    error AllocationCapReached(uint8 allocation);
    error AddressHasNoCode(address target);
    error ClaimSupplyReached();
    error ClaimWalletLimitReached(address wallet, uint256 activeLimit);
    error EmptyReserveRecord();
    error StewardshipRecordTooLong();
    error InvalidReserveAgentSignature();
    error InvalidReserveRecipientSignature();
    error InvalidAllocation(uint8 allocation);
    error MissingEvidenceHash();
    error MetadataIsFrozen();
    error MissingOriginEvidence();
    error ReserveGiftExpired();
    error ReserveGiftNonceUsed();
    error ReserveGiftOperatorMismatch();
    error ReserveGiftOperatorAndAgentMustDiffer();
    error StewardshipHashMismatch();
    error CollectionURIMustBeOnChain();
    error CollectionURITooLong();
    error ProtocolRoleConfigurationInvalid();
    error ProtocolComponentCodeChanged(address component);
    error ProtocolRolesAreFrozen();
    error OwnershipIsFrozen();
    error RendererCodeChanged();
    error RendererIsFrozen();
    error SeedAlreadyFinalized(uint256 tokenId);
    error SeedCommitExpired(uint256 tokenId, uint64 targetBlock);
    error SeedCommitNotExpired(uint256 tokenId, uint64 targetBlock);
    error SeedNotFinalizable(uint256 tokenId, uint64 earliestBlock);
    error SeedTargetBlockUnavailable(uint256 tokenId, uint64 targetBlock);
    error ReserveCapReached();
    error ReserveReleaseLimitReached(uint256 unlocked);
    error TransferValidatorIsFrozen();
    error TransferValidatorCodeChanged();
    error TransferValidatorNotConfigured();
    error BackReferenceMismatch();
    error WalletMintLimitReached(address wallet);
    error WalletClaimLimitCanOnlyIncrease();
    error ZeroAddress();

    constructor(
        address initialOwner,
        address initialRoyaltyReceiver,
        address initialRenderer,
        address initialTransferValidator,
        string memory initialCollectionURI
    ) ERC721("NOT FOR HUMANS", "NFH") Ownable(initialOwner) EIP712("NOT FOR HUMANS Reserve", "1") {
        if (initialRenderer == address(0) || initialRoyaltyReceiver == address(0)) revert ZeroAddress();
        if (initialRenderer.code.length == 0) revert AddressHasNoCode(initialRenderer);
        if (initialTransferValidator != address(0) && initialTransferValidator.code.length == 0) {
            revert AddressHasNoCode(initialTransferValidator);
        }
        if (bytes(initialCollectionURI).length > MAX_COLLECTION_URI_BYTES) revert CollectionURITooLong();
        renderer = INFHRenderer(initialRenderer);
        _transferValidator = initialTransferValidator;
        _collectionURI = initialCollectionURI;
        reserveReleaseStart = block.timestamp;
        _grantRole(DEFAULT_ADMIN_ROLE, initialOwner);
        _setDefaultRoyalty(initialRoyaltyReceiver, ROYALTY_BPS);
        emit TransferValidatorUpdated(address(0), initialTransferValidator);
        emit RoyaltyReceiverChanged(initialRoyaltyReceiver);
    }

    function totalSupply() external view returns (uint256) {
        return _nextTokenId;
    }

    /// @notice Compatibility getter proving that the complete claim supply is open from launch.
    function activeClaimCap() external pure returns (uint256) {
        return CLAIM_SUPPLY;
    }

    function contractURI() external view returns (string memory) {
        return _collectionURI;
    }

    function mintFromClaim(
        address operator,
        address agent,
        address recipient,
        bytes32 originManifestHash,
        bytes32 originClaimStatement,
        uint8 allocationClass
    ) external onlyRole(MINTER_ROLE) returns (uint256 tokenId) {
        _requireProtocolComponentIntegrity(msg.sender, frozenMinter, frozenMinterCodeHash);
        if (allocationClass > ALLOCATION_CENSUS) revert InvalidAllocation(allocationClass);
        if (claimMinted >= CLAIM_SUPPLY) revert ClaimSupplyReached();
        uint256 recipientClaims = walletClaimMinted[recipient];
        uint256 recipientLimit = walletClaimLimitOverride[recipient];
        if (recipientLimit == 0) {
            recipientLimit = activeWalletClaimLimit;
        }
        if (recipientClaims >= recipientLimit) {
            revert ClaimWalletLimitReached(recipient, recipientLimit);
        }

        claimMinted += 1;
        walletClaimMinted[recipient] = recipientClaims + 1;
        return _mintWithOrigin(
            operator,
            agent,
            recipient,
            originManifestHash,
            originClaimStatement,
            allocationClass
        );
    }

    /// @notice Issues one unlocked NFH Reserve token as a documented stewardship gift.
    /// @dev The reserve stays unminted until gifted, unlocks at most 128 tokens per year,
    ///      and remains subject to the recipient lifetime mint limit.
    ///
    ///      Reserve gifts intentionally accept any nonzero statement hash; they do not enforce
    ///      the requiredStatement used by public/Census claims. Reserve issuance is a separate
    ///      provenance class with its own stewardship record and narrative (NFH-I-25).
    function giftFromReserve(
        ReserveGift calldata gift,
        string calldata stewardshipRecord,
        bytes calldata agentSignature,
        bytes calldata recipientSignature
    ) external onlyOwner returns (uint256 tokenId) {
        if (reserveMinted >= RESERVE_SUPPLY) revert ReserveCapReached();
        uint256 unlocked = reserveUnlocked();
        if (reserveMinted >= unlocked) revert ReserveReleaseLimitReached(unlocked);
        if (bytes(stewardshipRecord).length == 0) revert EmptyReserveRecord();
        if (bytes(stewardshipRecord).length > MAX_STEWARDSHIP_RECORD_BYTES) revert StewardshipRecordTooLong();
        if (gift.operator != msg.sender) revert ReserveGiftOperatorMismatch();
        if (gift.operator == gift.agent) revert ReserveGiftOperatorAndAgentMustDiffer();
        if (gift.manifestHash == bytes32(0) || gift.statement == bytes32(0)) revert MissingOriginEvidence();
        if (gift.stewardshipHash != keccak256(bytes(stewardshipRecord))) revert StewardshipHashMismatch();
        if (block.timestamp > gift.deadline) revert ReserveGiftExpired();
        if (usedReserveGiftNonces[gift.recipient][gift.nonce]) revert ReserveGiftNonceUsed();

        bytes32 digest = reserveGiftDigest(gift);
        if (!SignatureChecker.isValidSignatureNow(gift.agent, digest, agentSignature)) {
            revert InvalidReserveAgentSignature();
        }
        if (!SignatureChecker.isValidSignatureNow(gift.recipient, digest, recipientSignature)) {
            revert InvalidReserveRecipientSignature();
        }

        usedReserveGiftNonces[gift.recipient][gift.nonce] = true;
        reserveMinted += 1;
        // Commit the complete reserve narrative before ERC721Receiver can inspect or reenter.
        // _mintWithOrigin assigns the current _nextTokenId before making the receiver callback.
        reserveRecord[_nextTokenId] = stewardshipRecord;
        tokenId = _mintWithOrigin(
            gift.operator,
            gift.agent,
            gift.recipient,
            gift.manifestHash,
            gift.statement,
            ALLOCATION_RESERVE
        );
        emit ReserveGifted(tokenId, gift.agent, gift.recipient, stewardshipRecord);
    }

    function reserveGiftDigest(ReserveGift calldata gift) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    RESERVE_GIFT_TYPEHASH,
                    gift.operator,
                    gift.agent,
                    gift.recipient,
                    gift.manifestHash,
                    gift.statement,
                    gift.stewardshipHash,
                    gift.nonce,
                    gift.deadline
                )
            )
        );
    }

    /// @notice Returns the cumulative reserve inventory currently available for gifting.
    /// @dev The first 128 are available at deployment; one further tranche unlocks each year.
    function reserveUnlocked() public view returns (uint256) {
        uint256 releaseYears = ((block.timestamp - reserveReleaseStart) / RESERVE_RELEASE_PERIOD) + 1;
        uint256 unlocked = releaseYears * RESERVE_ANNUAL_CAP;
        return unlocked > RESERVE_SUPPLY ? RESERVE_SUPPLY : unlocked;
    }

    function reserveAvailable() external view returns (uint256) {
        uint256 unlocked = reserveUnlocked();
        return unlocked > reserveMinted ? unlocked - reserveMinted : 0;
    }

    /// @notice Irreversibly expands the per-wallet public-claim allowance, up to five.
    function increaseWalletClaimLimit(uint256 newLimit, bytes32 evidenceHash) external onlyOwner {
        uint256 previousLimit = activeWalletClaimLimit;
        if (evidenceHash == bytes32(0)) revert MissingEvidenceHash();
        if (newLimit <= previousLimit || newLimit > MAX_MINTS_PER_WALLET) {
            revert WalletClaimLimitCanOnlyIncrease();
        }
        activeWalletClaimLimit = newLimit;
        emit WalletClaimLimitIncreased(previousLimit, newLimit, evidenceHash);
    }

    /// @notice Grants or revokes one wallet's exception to both per-wallet caps
    ///         (claim-path and overall mint-path). Zero clears an override and
    ///         returns that wallet to the normal global limits. Reversible by
    ///         design — an explicit owner testing exception, not a public
    ///         guarantee like activeWalletClaimLimit.
    function setWalletClaimLimitOverride(address wallet, uint256 claimLimit, uint256 mintLimit) external onlyOwner {
        if (wallet == address(0)) revert ZeroAddress();
        uint256 previousClaimLimit = walletClaimLimitOverride[wallet];
        uint256 previousMintLimit = walletMintLimitOverride[wallet];
        walletClaimLimitOverride[wallet] = claimLimit;
        walletMintLimitOverride[wallet] = mintLimit;
        emit WalletClaimLimitOverrideSet(wallet, previousClaimLimit, claimLimit);
        emit WalletMintLimitOverrideSet(wallet, previousMintLimit, mintLimit);
    }

    function _mintWithOrigin(
        address operator,
        address agent,
        address recipient,
        bytes32 originManifestHash,
        bytes32 originClaimStatement,
        uint8 allocationClass
    ) private returns (uint256 tokenId) {
        if (operator == address(0) || agent == address(0) || recipient == address(0)) revert ZeroAddress();
        if (originManifestHash == bytes32(0) || originClaimStatement == bytes32(0)) {
            revert MissingOriginEvidence();
        }
        if (_nextTokenId >= MAX_SUPPLY) revert AllocationCapReached(allocationClass);

        uint256 cap = allocationCap(allocationClass);
        uint256 minted = allocationMinted[allocationClass];
        if (minted >= cap) revert AllocationCapReached(allocationClass);
        uint256 recipientMints = walletMinted[recipient];
        uint256 recipientMintLimit = walletMintLimitOverride[recipient];
        if (recipientMintLimit == 0) {
            recipientMintLimit = MAX_MINTS_PER_WALLET;
        }
        if (recipientMints >= recipientMintLimit) revert WalletMintLimitReached(recipient);

        tokenId = _nextTokenId++;
        allocationMinted[allocationClass] = minted + 1;
        walletMinted[recipient] = recipientMints + 1;
        originAgent[tokenId] = agent;
        originOperator[tokenId] = operator;
        originRecipient[tokenId] = recipient;
        liveAgent[tokenId] = agent;
        manifestHash[tokenId] = originManifestHash;
        claimStatement[tokenId] = originClaimStatement;
        allocation[tokenId] = allocationClass;
        mintBlock[tokenId] = block.number;

        bytes32 entropyCommitment = keccak256(
            abi.encode(
                "NFH_ART_ENTROPY_V1",
                block.chainid,
                address(this),
                tokenId,
                operator,
                agent,
                recipient,
                originManifestHash,
                originClaimStatement,
                allocationClass
            )
        );
        uint64 targetBlock = uint64(block.number + SEED_TARGET_DELAY);
        seedState[tokenId] = SeedState({
            targetBlock: targetBlock,
            round: 0,
            finalized: false,
            entropyCommitment: entropyCommitment,
            seed: bytes32(0)
        });

        _safeMint(recipient, tokenId);
        emit OriginRecorded(
            tokenId,
            agent,
            operator,
            recipient,
            originManifestHash,
            originClaimStatement,
            allocationClass
        );
        emit SeedCommitted(tokenId, targetBlock, entropyCommitment);
    }

    /// @notice Permanently derives a token's art seed from its precommitted future block.
    /// @dev Anyone may finalize after the 64-block reorg buffer and before blockhash expiry.
    function finalizeSeed(uint256 tokenId) external returns (bytes32 seed) {
        _requireOwned(tokenId);
        SeedState storage state = seedState[tokenId];
        if (state.finalized) revert SeedAlreadyFinalized(tokenId);

        uint64 targetBlock = state.targetBlock;
        uint256 earliestBlock = uint256(targetBlock) + SEED_FINALITY_DELAY;
        if (block.number < earliestBlock) revert SeedNotFinalizable(tokenId, uint64(earliestBlock));
        if (block.number > uint256(targetBlock) + BLOCKHASH_WINDOW) {
            revert SeedCommitExpired(tokenId, targetBlock);
        }

        bytes32 targetBlockHash = blockhash(targetBlock);
        if (targetBlockHash == bytes32(0)) revert SeedTargetBlockUnavailable(tokenId, targetBlock);
        seed = keccak256(
            abi.encode(
                "NFH_ART_SEED_V1",
                block.chainid,
                address(this),
                tokenId,
                state.entropyCommitment,
                targetBlock,
                state.round,
                targetBlockHash
            )
        );
        state.seed = seed;
        state.finalized = true;
        emit SeedFinalized(tokenId, targetBlock, state.round, seed);
        emit MetadataUpdate(tokenId);
    }

    /// @notice Restores liveness when nobody finalized before the EVM blockhash window expired.
    /// @dev Rescheduling always commits to a still-unknown future block and cannot alter a final seed.
    function rescheduleSeed(uint256 tokenId) external returns (uint64 nextTargetBlock) {
        _requireOwned(tokenId);
        SeedState storage state = seedState[tokenId];
        if (state.finalized) revert SeedAlreadyFinalized(tokenId);
        uint64 previousTargetBlock = state.targetBlock;
        if (block.number <= uint256(previousTargetBlock) + BLOCKHASH_WINDOW) {
            revert SeedCommitNotExpired(tokenId, previousTargetBlock);
        }

        nextTargetBlock = uint64(block.number + SEED_TARGET_DELAY);
        state.targetBlock = nextTargetBlock;
        state.round += 1;
        emit SeedRescheduled(tokenId, previousTargetBlock, nextTargetBlock, state.round);
        emit MetadataUpdate(tokenId);
    }

    function allocationCap(uint8 allocationClass) public pure returns (uint256) {
        if (allocationClass == ALLOCATION_PUBLIC) return PUBLIC_CAP;
        if (allocationClass == ALLOCATION_FOUNDING) return FOUNDING_CAP;
        if (allocationClass == ALLOCATION_CENSUS) return CENSUS_CAP;
        if (allocationClass == ALLOCATION_RESERVE) return RESERVE_CAP;
        revert InvalidAllocation(allocationClass);
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        _requireRendererIntegrity();
        SeedState memory state = seedState[tokenId];
        return renderer.tokenURI(
            tokenId,
            originAgent[tokenId],
            manifestHash[tokenId],
            allocation[tokenId],
            state.seed,
            state.finalized
        );
    }

    function liveTokenURI(uint256 tokenId) external view returns (string memory) {
        address currentOwner = _requireOwned(tokenId);
        _requireRendererIntegrity();
        SeedState memory state = seedState[tokenId];
        address activeAgent;
        if (protocolRolesFrozen) {
            _requireProtocolComponentIntegrity(frozenState, frozenState, frozenStateCodeHash);
            activeAgent = INFHAgentStateView(frozenState).currentAgent(tokenId);
        } else {
            // Before freeze, only a sole deployed STATE_ROLE member is canonical enough to query.
            // Role replacement must take effect immediately; never retain a first-notifier pointer.
            // Ambiguous or invalid role configuration falls back to the current owner,
            // which is the authority returned by a valid state contract when no delegate exists.
            // Never report the immutable origin agent as current after ownership changes (NFH-I-24).
            uint256 stateRoleCount = getRoleMemberCount(STATE_ROLE);
            if (stateRoleCount == 1) {
                address previewState = getRoleMember(STATE_ROLE, 0);
                activeAgent = _previewCurrentAgent(previewState, tokenId, currentOwner);
            } else {
                activeAgent = currentOwner;
            }
        }
        return renderer.liveTokenURI(
            tokenId,
            originAgent[tokenId],
            currentOwner,
            manifestHash[tokenId],
            allocation[tokenId],
            transferCount[tokenId],
            activeAgent,
            liveInteractionCount[tokenId],
            liveLastInteractionBlock[tokenId],
            state.seed,
            state.finalized
        );
    }

    function _previewCurrentAgent(address previewState, uint256 tokenId, address currentOwner)
        private
        view
        returns (address)
    {
        if (previewState.code.length == 0) return currentOwner;

        (bool tokenOk, bytes memory tokenData) = previewState.staticcall{gas: 50_000}(
            abi.encodeCall(ITokenBound.token, ())
        );
        if (!tokenOk || tokenData.length != 32) return currentOwner;
        uint256 rawToken;
        assembly ("memory-safe") {
            rawToken := mload(add(tokenData, 0x20))
        }
        if (rawToken > type(uint160).max || address(uint160(rawToken)) != address(this)) return currentOwner;

        (bool agentOk, bytes memory agentData) = previewState.staticcall{gas: 50_000}(
            abi.encodeCall(INFHAgentStateView.currentAgent, (tokenId))
        );
        if (!agentOk || agentData.length != 32) return currentOwner;
        uint256 rawAgent;
        assembly ("memory-safe") {
            rawAgent := mload(add(agentData, 0x20))
        }
        if (rawAgent == 0 || rawAgent > type(uint160).max) return currentOwner;
        return address(uint160(rawAgent));
    }

    function setRenderer(address nextRenderer) external onlyOwner {
        if (rendererFrozen) revert RendererIsFrozen();
        if (nextRenderer == address(0)) revert ZeroAddress();
        if (nextRenderer.code.length == 0) revert AddressHasNoCode(nextRenderer);
        renderer = INFHRenderer(nextRenderer);
        emit RendererChanged(nextRenderer);
        if (_nextTokenId != 0) emit BatchMetadataUpdate(0, _nextTokenId - 1);
    }

    function freezeRenderer() external onlyOwner {
        if (rendererFrozen) revert RendererIsFrozen();
        address activeRenderer = address(renderer);
        if (activeRenderer.code.length == 0) revert AddressHasNoCode(activeRenderer);
        bytes32 codeHash = activeRenderer.codehash;
        frozenRendererCodeHash = codeHash;
        rendererFrozen = true;
        emit RendererFrozen(activeRenderer);
        emit RendererIntegrityLocked(activeRenderer, codeHash);
    }

    function setContractURI(string calldata nextCollectionURI) external onlyOwner {
        if (collectionMetadataFrozen) revert MetadataIsFrozen();
        if (bytes(nextCollectionURI).length > MAX_COLLECTION_URI_BYTES) revert CollectionURITooLong();
        _collectionURI = nextCollectionURI;
        emit CollectionURIChanged(nextCollectionURI);
    }

    function freezeCollectionMetadata() external onlyOwner {
        if (collectionMetadataFrozen) revert MetadataIsFrozen();
        if (!_isCanonicalCollectionURI(_collectionURI)) revert CollectionURIMustBeOnChain();
        collectionMetadataFrozen = true;
        emit CollectionMetadataFrozen(_collectionURI);
    }

    /// @notice Changes only the recipient. The 10% royalty rate is immutable in bytecode.
    function setRoyaltyReceiver(address receiver) external onlyOwner {
        if (receiver == address(0)) revert ZeroAddress();
        _setDefaultRoyalty(receiver, ROYALTY_BPS);
        emit RoyaltyReceiverChanged(receiver);
    }

    function getTransferValidator() external view returns (address validator) {
        return _transferValidator;
    }

    function getTransferValidationFunction()
        external
        pure
        returns (bytes4 functionSignature, bool isViewFunction)
    {
        return (ICreatorTokenTransferValidator.validateTransfer.selector, true);
    }

    /// @notice Configures the OpenSea-compatible creator-fee transfer validator.
    /// @dev Activate only after testnet validation and platform registry configuration.
    function setTransferValidator(address nextValidator) external onlyOwner {
        if (transferValidatorFrozen) revert TransferValidatorIsFrozen();
        if (nextValidator != address(0) && nextValidator.code.length == 0) {
            revert AddressHasNoCode(nextValidator);
        }
        address oldValidator = _transferValidator;
        _transferValidator = nextValidator;
        emit TransferValidatorUpdated(oldValidator, nextValidator);
    }

    function freezeTransferValidator() external onlyOwner {
        if (transferValidatorFrozen) revert TransferValidatorIsFrozen();
        address activeValidator = _transferValidator;
        if (activeValidator == address(0)) revert TransferValidatorNotConfigured();
        if (activeValidator.code.length == 0) revert AddressHasNoCode(activeValidator);
        bytes32 codeHash = activeValidator.codehash;
        frozenTransferValidatorCodeHash = codeHash;
        transferValidatorFrozen = true;
        emit TransferValidatorFrozen(activeValidator);
        emit TransferValidatorIntegrityLocked(activeValidator, codeHash);
    }

    /// @notice Irreversibly pins the sole minter and metadata-state contracts.
    /// @dev Call only after ownership and DEFAULT_ADMIN_ROLE are held by the same final multisig.
    function freezeProtocolRoles(address expectedMinter, address expectedState) external onlyOwner {
        if (protocolRolesFrozen) revert ProtocolRolesAreFrozen();
        if (expectedMinter.code.length == 0) revert AddressHasNoCode(expectedMinter);
        if (expectedState.code.length == 0) revert AddressHasNoCode(expectedState);
        if (
            getRoleMemberCount(DEFAULT_ADMIN_ROLE) != 1
                || !hasRole(DEFAULT_ADMIN_ROLE, owner())
                || getRoleMemberCount(MINTER_ROLE) != 1
                || !hasRole(MINTER_ROLE, expectedMinter)
                || getRoleMemberCount(STATE_ROLE) != 1
                || !hasRole(STATE_ROLE, expectedState)
                || pendingOwner() != address(0)
        ) revert ProtocolRoleConfigurationInvalid();

        // Back-reference: each component must declare this contract as its token.
        try ITokenBound(expectedMinter).token() returns (address minterToken) {
            if (minterToken != address(this)) revert BackReferenceMismatch();
        } catch {
            revert BackReferenceMismatch();
        }
        try ITokenBound(expectedState).token() returns (address stateToken) {
            if (stateToken != address(this)) revert BackReferenceMismatch();
        } catch {
            revert BackReferenceMismatch();
        }

        frozenMinter = expectedMinter;
        frozenState = expectedState;
        frozenMinterCodeHash = expectedMinter.codehash;
        frozenStateCodeHash = expectedState.codehash;
        protocolRolesFrozen = true;
        emit ProtocolRolesFrozen(owner(), expectedMinter, expectedState);
        emit ProtocolComponentIntegrityLocked(
            expectedMinter,
            frozenMinterCodeHash,
            expectedState,
            frozenStateCodeHash
        );
    }

    function transferOwnership(address newOwner) public override(Ownable2Step) onlyOwner {
        if (protocolRolesFrozen) revert OwnershipIsFrozen();
        super.transferOwnership(newOwner);
    }

    function acceptOwnership() public override(Ownable2Step) {
        if (protocolRolesFrozen) revert OwnershipIsFrozen();
        super.acceptOwnership();
    }

    function renounceOwnership() public override(Ownable) onlyOwner {
        if (protocolRolesFrozen) revert OwnershipIsFrozen();
        super.renounceOwnership();
    }

    function grantRole(bytes32 role, address account) public override(AccessControl, IAccessControl) {
        if (protocolRolesFrozen) revert ProtocolRolesAreFrozen();
        super.grantRole(role, account);
    }

    function revokeRole(bytes32 role, address account) public override(AccessControl, IAccessControl) {
        if (protocolRolesFrozen) revert ProtocolRolesAreFrozen();
        super.revokeRole(role, account);
    }

    function renounceRole(bytes32 role, address callerConfirmation)
        public
        override(AccessControl, IAccessControl)
    {
        if (protocolRolesFrozen) revert ProtocolRolesAreFrozen();
        super.renounceRole(role, callerConfirmation);
    }

    function notifyMetadataUpdate(
        uint256 tokenId,
        address activeAgent,
        uint256 interactionCount,
        uint256 lastInteractionBlock
    ) external onlyRole(STATE_ROLE) {
        _requireProtocolComponentIntegrity(msg.sender, frozenState, frozenStateCodeHash);
        _requireOwned(tokenId);
        liveAgent[tokenId] = activeAgent;
        liveInteractionCount[tokenId] = interactionCount;
        liveLastInteractionBlock[tokenId] = lastInteractionBlock;
        emit MetadataUpdate(tokenId);
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = _ownerOf(tokenId);
        address activeValidator = _transferValidator;
        if (from != address(0) && to != address(0) && activeValidator != address(0)) {
            if (transferValidatorFrozen && activeValidator.codehash != frozenTransferValidatorCodeHash) {
                revert TransferValidatorCodeChanged();
            }
            ICreatorTokenTransferValidator(activeValidator).validateTransfer(auth, from, to, tokenId);
        }
        from = super._update(to, tokenId, auth);
        if (from != address(0) && to != address(0) && from != to) {
            unchecked {
                transferCount[tokenId] += 1;
            }
            liveAgent[tokenId] = address(0);
        }
    }

    function _requireRendererIntegrity() private view {
        if (rendererFrozen && address(renderer).codehash != frozenRendererCodeHash) {
            revert RendererCodeChanged();
        }
    }

    function _requireProtocolComponentIntegrity(
        address caller,
        address frozenComponent,
        bytes32 frozenCodeHash
    ) private view {
        if (
            protocolRolesFrozen
                && (caller != frozenComponent || caller.codehash != frozenCodeHash)
        ) revert ProtocolComponentCodeChanged(caller);
    }

    function _isCanonicalCollectionURI(string memory value) private pure returns (bool) {
        bytes memory data = bytes(value);
        bytes memory prefix = bytes("data:application/json;base64,");
        if (data.length <= prefix.length || data.length > MAX_COLLECTION_URI_BYTES) return false;
        for (uint256 i = 0; i < prefix.length; ++i) {
            if (data[i] != prefix[i]) return false;
        }

        uint256 payloadLength = data.length - prefix.length;
        if (payloadLength % 4 != 0) return false;
        bool paddingStarted;
        uint256 paddingCount;
        for (uint256 i = prefix.length; i < data.length; ++i) {
            bytes1 character = data[i];
            if (character == "=") {
                paddingStarted = true;
                paddingCount += 1;
                if (paddingCount > 2) return false;
                continue;
            }
            if (paddingStarted) return false;
            bool valid = (character >= "A" && character <= "Z")
                || (character >= "a" && character <= "z")
                || (character >= "0" && character <= "9")
                || character == "+" || character == "/";
            if (!valid) return false;
        }
        if (paddingCount != 0) {
            uint8 finalValue = _base64Value(data[data.length - paddingCount - 1]);
            if (paddingCount == 2 && finalValue & 0x0f != 0) return false;
            if (paddingCount == 1 && finalValue & 0x03 != 0) return false;
        }
        return true;
    }

    function _base64Value(bytes1 character) private pure returns (uint8) {
        uint8 code = uint8(character);
        if (character >= "A" && character <= "Z") return code - uint8(bytes1("A"));
        if (character >= "a" && character <= "z") return code - uint8(bytes1("a")) + 26;
        if (character >= "0" && character <= "9") return code - uint8(bytes1("0")) + 52;
        if (character == "+") return 62;
        return 63;
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721Royalty, AccessControlEnumerable)
        returns (bool)
    {
        return interfaceId == 0x49064906 // ERC-4906
            || interfaceId == 0x7f5828d0 // ERC-173
            || interfaceId == type(ICreatorToken).interfaceId
            || super.supportsInterface(interfaceId);
    }
}
