// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Immutable bytecode storage for one NFH artwork/runtime chunk.
/// @dev Runtime bytecode is STOP (0x00) followed by the exact supplied bytes.
contract NFHDataChunk {
    uint256 public constant MAX_DATA_BYTES = 24_575;

    error ChunkTooLarge(uint256 supplied, uint256 maximum);

    constructor(bytes memory data) {
        if (data.length > MAX_DATA_BYTES) revert ChunkTooLarge(data.length, MAX_DATA_BYTES);
        bytes memory runtime = abi.encodePacked(hex"00", data);
        assembly ("memory-safe") {
            return(add(runtime, 0x20), mload(runtime))
        }
    }
}
