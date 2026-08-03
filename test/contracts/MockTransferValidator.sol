// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract MockTransferValidator {
    bool public transfersAllowed = true;

    error TransferRejected();

    function setTransfersAllowed(bool allowed) external {
        transfersAllowed = allowed;
    }

    function validateTransfer(address, address, address, uint256) external view {
        if (!transfersAllowed) revert TransferRejected();
    }
}
