// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {INFHRenderer} from "./interfaces/INFHRenderer.sol";

/// @notice Minimal on-chain renderer used to test metadata integration. Not final collection art.
contract NFHPreviewRenderer is INFHRenderer {
    using Strings for uint256;
    using Strings for address;

    function tokenURI(
        uint256 tokenId,
        address originAgent,
        bytes32 manifestHash,
        uint8 allocation,
        bytes32 artSeed,
        bool seedFinalized
    ) external pure returns (string memory) {
        return _metadata(
            tokenId,
            originAgent,
            manifestHash,
            allocation,
            seedFinalized ? "seed finalized" : "awaiting seed",
            0,
            address(0),
            address(0),
            0,
            0,
            artSeed,
            seedFinalized
        );
    }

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
    ) external view returns (string memory) {
        return _metadata(
            tokenId,
            originAgent,
            manifestHash,
            allocation,
            string.concat("live at block ", block.number.toString()),
            transferCount,
            currentOwner,
            activeAgent,
            interactionCount,
            lastInteractionBlock,
            artSeed,
            seedFinalized
        );
    }

    function _metadata(
        uint256 tokenId,
        address originAgent,
        bytes32 manifestHash,
        uint8 allocation,
        string memory viewLabel,
        uint256 transferCount,
        address currentOwner,
        address activeAgent,
        uint256 interactionCount,
        uint256 lastInteractionBlock,
        bytes32 artSeed,
        bool seedFinalized
    ) private pure returns (string memory) {
        string memory svg = _svg(tokenId, allocation, viewLabel);
        string memory allocationName = _allocationName(allocation);
        bytes memory json = abi.encodePacked(
            '{"name":"NOT FOR HUMANS #', tokenId.toString(),
            '","description":"An on-chain portrait with immutable proof-of-agency origin. Prototype renderer; final art is not frozen.",',
            '"image":"data:image/svg+xml;base64,', Base64.encode(bytes(svg)), '",',
            '"external_url":"https://notforhumans.fun/agents/', tokenId.toString(), '",',
            '"attributes":[{"trait_type":"Allocation","value":"', allocationName,
            '"},{"trait_type":"View","value":"', viewLabel,
            '"},{"trait_type":"Seed Status","value":"', seedFinalized ? "Finalized" : "Awaiting future block",
            '"},{"display_type":"number","trait_type":"Transfers","value":', transferCount.toString(), '}],',
            '"properties":{"origin_agent":"', originAgent.toHexString(),
            '","manifest_hash":"', Strings.toHexString(uint256(manifestHash), 32),
            '","art_seed":"', Strings.toHexString(uint256(artSeed), 32),
            '","seed_finalized":', seedFinalized ? "true" : "false",
            ',"current_owner":"', currentOwner.toHexString(),
            '","active_agent":"', activeAgent.toHexString(),
            '","interaction_count":', interactionCount.toString(),
            ',"last_interaction_block":', lastInteractionBlock.toString(), '}}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(json));
    }

    function _svg(uint256 tokenId, uint8 allocation, string memory viewLabel) private pure returns (string memory) {
        string memory signal = allocation == 1
            ? "#e9b44d"
            : allocation == 2
                ? "#a46cff"
                : allocation == 3 ? "#df5e5e" : "#50c8b1";
        uint256 eyeShift = tokenId % 8;
        return string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" shape-rendering="crispEdges">',
            '<rect width="320" height="320" fill="#050606"/>',
            '<rect x="60" y="48" width="200" height="210" fill="', signal, '"/>',
            '<rect x="60" y="218" width="200" height="40" fill="#151817"/>',
            '<rect x="88" y="112" width="54" height="44" fill="#020303"/>',
            '<rect x="178" y="112" width="54" height="44" fill="#020303"/>',
            '<rect x="', (104 + eyeShift).toString(), '" y="126" width="20" height="16" fill="#e8e4d9"/>',
            '<rect x="', (194 + eyeShift).toString(), '" y="126" width="20" height="16" fill="#e8e4d9"/>',
            '<text x="18" y="296" fill="#96978f" font-family="monospace" font-size="12">NFH #',
            tokenId.toString(), ' / ', viewLabel, '</text></svg>'
        );
    }

    function _allocationName(uint8 allocation) private pure returns (string memory) {
        if (allocation == 0) return "Public";
        if (allocation == 1) return "Punk-sponsored Founding";
        if (allocation == 2) return "Credentialed Census";
        if (allocation == 3) return "NFH Reserve";
        return "Unknown";
    }
}
