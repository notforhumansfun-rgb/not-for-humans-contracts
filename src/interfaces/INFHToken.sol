// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface INFHToken {
    function CLAIM_SUPPLY() external view returns (uint256);
    function activeClaimCap() external view returns (uint256);
    function activeWalletClaimLimit() external view returns (uint256);
    function claimMinted() external view returns (uint256);
    function walletClaimMinted(address wallet) external view returns (uint256);

    function mintFromClaim(
        address operator,
        address agent,
        address recipient,
        bytes32 manifestHash,
        bytes32 claimStatement,
        uint8 allocation
    ) external returns (uint256 tokenId);

    function ownerOf(uint256 tokenId) external view returns (address);
    function originAgent(uint256 tokenId) external view returns (address);
    function originRecipient(uint256 tokenId) external view returns (address);
    function transferCount(uint256 tokenId) external view returns (uint256);
    function notifyMetadataUpdate(
        uint256 tokenId,
        address activeAgent,
        uint256 interactionCount,
        uint256 lastInteractionBlock
    ) external;
}
