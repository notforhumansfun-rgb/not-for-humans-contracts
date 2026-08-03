// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface INFHTraitOracle {
    function attributesJSON(bytes32 seed, bool live, uint256 transfers, uint256 interactions)
        external
        pure
        returns (string memory);
}
