// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";

interface IReserveRecordToken {
    function reserveRecord(uint256 tokenId) external view returns (string memory);
}

contract MockReserveReceiver is IERC1271, IERC721Receiver {
    bytes4 private constant MAGICVALUE = 0x1626ba7e;
    IReserveRecordToken public immutable token;
    bytes32 public observedRecordHash;

    constructor(address token_) {
        token = IReserveRecordToken(token_);
    }

    function isValidSignature(bytes32, bytes memory) external pure returns (bytes4) {
        return MAGICVALUE;
    }

    function onERC721Received(address, address, uint256 tokenId, bytes calldata) external returns (bytes4) {
        require(msg.sender == address(token), "unexpected token");
        observedRecordHash = keccak256(bytes(token.reserveRecord(tokenId)));
        return IERC721Receiver.onERC721Received.selector;
    }
}
