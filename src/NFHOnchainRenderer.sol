// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {INFHRenderer} from "./interfaces/INFHRenderer.sol";
import {INFHTraitOracle} from "./interfaces/INFHTraitOracle.sol";

/// @notice Candidate permanent NFH renderer assembled only from immutable contract bytecode.
/// @dev Pins p5.js bytecode chunks directly; it never performs a registry or network lookup.
contract NFHOnchainRenderer is INFHRenderer {
    using Strings for uint256;
    using Strings for address;

    bytes32 public constant P5_SOURCE_HASH =
        0xc311e628c1cbdca448a5e088519a5981cefc3fa5e405b70fc3cab8f56c54a1b4;
    uint256 public constant P5_SOURCE_BYTES = 623_012;
    bytes32 public constant P5_ETHEREUM_PAYLOAD_HASH =
        0x981730505f929ce3c55135826de851eea82ccdfff26af5dfa4e01766105dc14b;
    bytes32 public constant P5_SEPOLIA_PAYLOAD_HASH =
        0x54c6d82809df1edadddb0651987e261be7a2fe5ee879d956f3fe9d424810d7a0;
    bytes32 public constant GUNZIP_SCRIPT_HASH =
        0x0523f59130234cb595c129f28cbe442c61ed5d814df9cb2ed0e0c2cca5a37c92;

    struct ChunkInput {
        address pointer;
        bytes32 codeHash;
        uint32 codeSize;
        uint8 dataOffset;
    }

    struct Chunk {
        address pointer;
        bytes32 codeHash;
        uint32 codeSize;
        uint8 dataOffset;
    }

    struct RenderContext {
        uint256 tokenId;
        address originAgent;
        address currentOwner;
        address activeAgent;
        bytes32 manifestHash;
        uint8 allocation;
        uint256 transferCount;
        uint256 interactionCount;
        uint256 lastInteractionBlock;
        bytes32 artSeed;
        bool live;
    }

    Chunk[] private _p5Chunks;
    Chunk[] private _artChunks;
    Chunk private _gunzipChunk;

    bytes32 public immutable p5PayloadHash;
    bytes32 public immutable gunzipScriptHash;
    bytes32 public immutable artRuntimeHash;
    address public immutable traitOracle;
    bytes32 public immutable traitOracleCodeHash;
    bytes32 public immutable rendererManifestHash;

    error AddressHasNoCode(address target);
    error ChunkCodeChanged(address target);
    error ChunkCodeSizeChanged(address target, uint256 expected, uint256 actual);
    error ChunkOffsetInvalid(address target, uint256 offset, uint256 size);
    error EmptyChunkSet();
    error PayloadHashMismatch(bytes32 expected, bytes32 actual);
    error TraitOracleCodeChanged();
    error UnexpectedP5PayloadHash(bytes32 supplied);
    error UnexpectedGunzipScriptHash(bytes32 supplied);
    error ZeroAddress();

    constructor(
        ChunkInput[] memory p5Chunks_,
        bytes32 p5PayloadHash_,
        ChunkInput memory gunzipChunk_,
        bytes32 gunzipScriptHash_,
        ChunkInput[] memory artChunks_,
        bytes32 artRuntimeHash_,
        address traitOracle_
    ) {
        if (p5Chunks_.length == 0 || artChunks_.length == 0) revert EmptyChunkSet();
        if (traitOracle_ == address(0)) revert ZeroAddress();
        if (traitOracle_.code.length == 0) revert AddressHasNoCode(traitOracle_);
        if (
            p5PayloadHash_ != P5_ETHEREUM_PAYLOAD_HASH
                && p5PayloadHash_ != P5_SEPOLIA_PAYLOAD_HASH
        ) revert UnexpectedP5PayloadHash(p5PayloadHash_);
        if (gunzipScriptHash_ != GUNZIP_SCRIPT_HASH) {
            revert UnexpectedGunzipScriptHash(gunzipScriptHash_);
        }

        for (uint256 i = 0; i < p5Chunks_.length; i++) _store(_p5Chunks, p5Chunks_[i]);
        _gunzipChunk = _validated(gunzipChunk_);
        for (uint256 i = 0; i < artChunks_.length; i++) _store(_artChunks, artChunks_[i]);

        p5PayloadHash = p5PayloadHash_;
        gunzipScriptHash = gunzipScriptHash_;
        artRuntimeHash = artRuntimeHash_;
        traitOracle = traitOracle_;
        traitOracleCodeHash = traitOracle_.codehash;

        _requirePayloadHash(_read(_p5Chunks), p5PayloadHash_);
        _requirePayloadHash(_readOne(_gunzipChunk), gunzipScriptHash_);
        _requirePayloadHash(_read(_artChunks), artRuntimeHash_);
        rendererManifestHash = keccak256(
            abi.encode(
                "NFH_ONCHAIN_RENDERER_V1",
                P5_SOURCE_HASH,
                P5_SOURCE_BYTES,
                p5PayloadHash_,
                gunzipScriptHash_,
                artRuntimeHash_,
                traitOracle_,
                traitOracle_.codehash
            )
        );
    }

    function p5ChunkCount() external view returns (uint256) {
        return _p5Chunks.length;
    }

    function artChunkCount() external view returns (uint256) {
        return _artChunks.length;
    }

    function p5Chunk(uint256 index) external view returns (Chunk memory) {
        return _p5Chunks[index];
    }

    function artChunk(uint256 index) external view returns (Chunk memory) {
        return _artChunks[index];
    }

    function gunzipChunk() external view returns (Chunk memory) {
        return _gunzipChunk;
    }

    function p5Payload() external view returns (bytes memory payload) {
        payload = _read(_p5Chunks);
        _requirePayloadHash(payload, p5PayloadHash);
    }

    function artRuntime() external view returns (bytes memory runtime) {
        runtime = _read(_artChunks);
        _requirePayloadHash(runtime, artRuntimeHash);
    }

    function verifyIntegrity() external view returns (bool) {
        _requirePayloadHash(_read(_p5Chunks), p5PayloadHash);
        _requirePayloadHash(_readOne(_gunzipChunk), gunzipScriptHash);
        _requirePayloadHash(_read(_artChunks), artRuntimeHash);
        if (traitOracle.codehash != traitOracleCodeHash) revert TraitOracleCodeChanged();
        return true;
    }

    function tokenURI(
        uint256 tokenId,
        address originAgent,
        bytes32 manifestHash,
        uint8 allocation,
        bytes32 artSeed,
        bool seedFinalized
    ) external view returns (string memory) {
        RenderContext memory context = RenderContext({
            tokenId: tokenId,
            originAgent: originAgent,
            currentOwner: address(0),
            activeAgent: address(0),
            manifestHash: manifestHash,
            allocation: allocation,
            transferCount: 0,
            interactionCount: 0,
            lastInteractionBlock: 0,
            artSeed: artSeed,
            live: false
        });
        return _metadata(context, seedFinalized);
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
        RenderContext memory context = RenderContext({
            tokenId: tokenId,
            originAgent: originAgent,
            currentOwner: currentOwner,
            activeAgent: activeAgent,
            manifestHash: manifestHash,
            allocation: allocation,
            transferCount: transferCount,
            interactionCount: interactionCount,
            lastInteractionBlock: lastInteractionBlock,
            artSeed: artSeed,
            live: true
        });
        return _metadata(context, seedFinalized);
    }

    function animationHTML(RenderContext calldata context) external view returns (string memory) {
        return _animationHTML(context);
    }

    function _metadata(RenderContext memory context, bool seedFinalized) private view returns (string memory) {
        string memory svg = _fallbackSVG(context.tokenId, context.artSeed, seedFinalized);
        string memory attributes = seedFinalized
            ? INFHTraitOracle(traitOracle).attributesJSON(
                context.artSeed,
                context.live,
                context.transferCount,
                context.interactionCount
            )
            : string.concat(
                '[{"trait_type":"Seed Status","value":"Awaiting future block"},',
                '{"trait_type":"Allocation","value":"', _allocationName(context.allocation), '"}]'
            );

        bytes memory json;
        if (seedFinalized) {
            string memory html = _animationHTML(context);
            json = abi.encodePacked(
                '{"name":"NOT FOR HUMANS #', context.tokenId.toString(),
                '","description":"A permanent interactive onchain portrait of a language-model agent. The canonical animation includes deterministic motion, gesture-gated sound, replay, fullscreen, PNG, and inert Markdown controls.",',
                '"image":"data:image/svg+xml;base64,', Base64.encode(bytes(svg)), '",',
                '"animation_url":"data:text/html;base64,', Base64.encode(bytes(html)), '",',
                '"external_url":"https://notforhumans.fun/agents/', context.tokenId.toString(), '",',
                '"attributes":', attributes, ',',
                '"properties":', _properties(context, true), '}'
            );
        } else {
            json = abi.encodePacked(
                '{"name":"NOT FOR HUMANS #', context.tokenId.toString(),
                ' - AWAITING SEED","description":"The claim is final. Its permanent portrait seed is waiting for permissionless future-block finalization.",',
                '"image":"data:image/svg+xml;base64,', Base64.encode(bytes(svg)), '",',
                '"external_url":"https://notforhumans.fun/agents/', context.tokenId.toString(), '",',
                '"attributes":', attributes, ',',
                '"properties":', _properties(context, false), '}'
            );
        }
        return string.concat("data:application/json;base64,", Base64.encode(json));
    }

    function _animationHTML(RenderContext memory context) private view returns (string memory) {
        bytes memory p5 = _read(_p5Chunks);
        bytes memory gunzip = _readOne(_gunzipChunk);
        bytes memory art = _read(_artChunks);
        _requirePayloadHash(p5, p5PayloadHash);
        _requirePayloadHash(gunzip, gunzipScriptHash);
        _requirePayloadHash(art, artRuntimeHash);
        if (traitOracle.codehash != traitOracleCodeHash) revert TraitOracleCodeChanged();

        return string(
            abi.encodePacked(
                '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
                '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' data:; style-src \'unsafe-inline\'; img-src data: blob:; media-src data: blob:; connect-src \'none\'; font-src \'none\'; object-src \'none\'; base-uri \'none\'">',
                '<link rel="icon" href="data:,">',
                '<style>html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#030503;color:#c8c6bd;font:10px monospace}body{display:grid;place-items:center}#nfh-canvas{width:min(100vw,100vh);height:min(100vw,100vh)}canvas{display:block;width:100%!important;height:100%!important;image-rendering:pixelated}#nfh-status,#nfh-help{position:fixed;left:10px;padding:5px 7px;background:#030503cc;border:1px solid #20231f}#nfh-status{top:10px}#nfh-help{bottom:10px;color:#7f8279}</style>',
                '<script type="text/javascript+gzip" src="data:text/javascript;base64,', p5, '"></script>',
                '<script src="data:text/javascript;base64,', gunzip, '"></script></head><body>',
                '<div id="nfh-canvas"></div><div id="nfh-status"></div><div id="nfh-help">SPACE replay | M sound | S PNG | F fullscreen | D Markdown</div>',
                '<script>window.NFH_TOKEN={"tokenId":"', context.tokenId.toString(),
                '","seed":"', Strings.toHexString(uint256(context.artSeed), 32),
                '","originAgent":"', context.originAgent.toHexString(),
                '","manifestHash":"', Strings.toHexString(uint256(context.manifestHash), 32),
                '","currentOwner":"', context.currentOwner.toHexString(),
                '","activeAgent":"', context.activeAgent.toHexString(),
                '","live":', context.live ? "true" : "false",
                ',"transfers":', context.transferCount.toString(),
                ',"interactionCount":', context.interactionCount.toString(),
                ',"lastInteractionBlock":', context.lastInteractionBlock.toString(),
                '};</script><script>', art, '</script></body></html>'
            )
        );
    }

    function _properties(RenderContext memory context, bool seedFinalized)
        private
        view
        returns (string memory)
    {
        return string(
            abi.encodePacked(
                '{"origin_agent":"', context.originAgent.toHexString(),
                '","manifest_hash":"', Strings.toHexString(uint256(context.manifestHash), 32),
                '","art_seed":"', Strings.toHexString(uint256(context.artSeed), 32),
                '","seed_finalized":', seedFinalized ? "true" : "false",
                ',"renderer_manifest_hash":"', Strings.toHexString(uint256(rendererManifestHash), 32),
                '","p5_source_hash":"', Strings.toHexString(uint256(P5_SOURCE_HASH), 32),
                '","art_runtime_hash":"', Strings.toHexString(uint256(artRuntimeHash), 32),
                '","current_owner":"', context.currentOwner.toHexString(),
                '","active_agent":"', context.activeAgent.toHexString(),
                '","interaction_count":', context.interactionCount.toString(),
                ',"last_interaction_block":', context.lastInteractionBlock.toString(), '}'
            )
        );
    }

    function _fallbackSVG(uint256 tokenId, bytes32 seed, bool finalized) private pure returns (string memory) {
        uint256 raw = uint256(seed);
        uint256 eyeShift = finalized ? (raw >> 224) % 10 : 0;
        string memory signal = finalized ? _hexColor(uint24(raw >> 208)) : "777777";
        string memory status = finalized ? "PERMANENT INTERACTIVE PORTRAIT" : "AWAITING FUTURE-BLOCK SEED";
        return string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" shape-rendering="crispEdges"><style>@keyframes b{0%,46%,54%,100%{transform:scaleY(1)}50%{transform:scaleY(.08)}}.e{animation:b 4s steps(1) infinite;transform-origin:center}</style>',
            '<rect width="512" height="512" fill="#030503"/><rect x="96" y="72" width="320" height="336" fill="#', signal, '"/>',
            '<rect x="96" y="344" width="320" height="64" fill="#111511"/><g class="e">',
            '<rect x="', (150 + eyeShift).toString(), '" y="184" width="72" height="56" fill="#020302"/>',
            '<rect x="', (290 + eyeShift).toString(), '" y="184" width="72" height="56" fill="#020302"/>',
            '<rect x="', (174 + eyeShift).toString(), '" y="201" width="24" height="22" fill="#f2f0df"/>',
            '<rect x="', (314 + eyeShift).toString(), '" y="201" width="24" height="22" fill="#f2f0df"/></g>',
            '<text x="24" y="466" fill="#c8c6bd" font-family="monospace" font-size="18">NFH #', tokenId.toString(), '</text>',
            '<text x="24" y="491" fill="#7f8279" font-family="monospace" font-size="12">', status, '</text></svg>'
        );
    }

    function _hexColor(uint24 value) private pure returns (string memory) {
        bytes16 symbols = "0123456789abcdef";
        bytes memory output = new bytes(6);
        for (uint256 i = 0; i < 6; i++) output[5 - i] = symbols[value >> (i * 4) & 0xf];
        return string(output);
    }

    function _allocationName(uint8 allocation) private pure returns (string memory) {
        if (allocation == 0) return "Public";
        if (allocation == 1) return "Punk-sponsored Founding";
        if (allocation == 2) return "Credentialed Census";
        if (allocation == 3) return "NFH Reserve";
        return "Unknown";
    }

    function _store(Chunk[] storage destination, ChunkInput memory input) private {
        destination.push(_validated(input));
    }

    function _validated(ChunkInput memory input) private view returns (Chunk memory) {
        if (input.pointer == address(0)) revert ZeroAddress();
        uint256 size = input.pointer.code.length;
        if (size == 0) revert AddressHasNoCode(input.pointer);
        if (size != input.codeSize) revert ChunkCodeSizeChanged(input.pointer, input.codeSize, size);
        if (input.dataOffset >= size) revert ChunkOffsetInvalid(input.pointer, input.dataOffset, size);
        if (input.pointer.codehash != input.codeHash) revert ChunkCodeChanged(input.pointer);
        return Chunk(input.pointer, input.codeHash, input.codeSize, input.dataOffset);
    }

    function _read(Chunk[] storage chunks) private view returns (bytes memory output) {
        uint256 total;
        for (uint256 i = 0; i < chunks.length; i++) {
            _requireChunk(chunks[i]);
            total += uint256(chunks[i].codeSize) - chunks[i].dataOffset;
        }
        output = new bytes(total);
        uint256 cursor;
        for (uint256 i = 0; i < chunks.length; i++) {
            Chunk storage chunk = chunks[i];
            address pointer = chunk.pointer;
            uint256 offset = chunk.dataOffset;
            uint256 length = uint256(chunk.codeSize) - offset;
            assembly ("memory-safe") {
                extcodecopy(pointer, add(add(output, 0x20), cursor), offset, length)
            }
            cursor += length;
        }
    }

    function _readOne(Chunk storage chunk) private view returns (bytes memory output) {
        _requireChunk(chunk);
        address pointer = chunk.pointer;
        uint256 offset = chunk.dataOffset;
        uint256 length = uint256(chunk.codeSize) - offset;
        output = new bytes(length);
        assembly ("memory-safe") {
            extcodecopy(pointer, add(output, 0x20), offset, length)
        }
    }

    function _requireChunk(Chunk storage chunk) private view {
        uint256 size = chunk.pointer.code.length;
        if (size != chunk.codeSize) revert ChunkCodeSizeChanged(chunk.pointer, chunk.codeSize, size);
        if (chunk.pointer.codehash != chunk.codeHash) revert ChunkCodeChanged(chunk.pointer);
    }

    function _requirePayloadHash(bytes memory payload, bytes32 expected) private pure {
        bytes32 actual = keccak256(payload);
        if (actual != expected) revert PayloadHashMismatch(expected, actual);
    }
}
