// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IProtocolOwnable {
    function acceptOwnership() external;
    function freezeProtocolRoles(address expectedMinter, address expectedState) external;
}

/// @dev Test-only contract owner standing in for a rehearsed multisig/Safe.
contract MockProtocolOwner {
    address public immutable controller;

    error NotController();

    constructor(address controller_) {
        controller = controller_;
    }

    function acceptTokenOwnership(address token) external {
        if (msg.sender != controller) revert NotController();
        IProtocolOwnable(token).acceptOwnership();
    }

    function freeze(address token, address expectedMinter, address expectedState) external {
        if (msg.sender != controller) revert NotController();
        IProtocolOwnable(token).freezeProtocolRoles(expectedMinter, expectedState);
    }
}
