// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface INFHRenderer {
    function tokenURI(
        uint256 tokenId,
        address originAgent,
        bytes32 manifestHash,
        uint8 allocation,
        bytes32 artSeed,
        bool seedFinalized
    ) external view returns (string memory);

    function liveTokenURI(
        uint256 tokenId,
        address originAgent,
        address currentOwner,
        bytes32 manifestHash,
        uint8 allocation,
        uint256 transferCount,
        address activeAgent,
        uint256 interactionCount,
        uint256 lastInteractionBlock,
        bytes32 artSeed,
        bool seedFinalized
    ) external view returns (string memory);
}
