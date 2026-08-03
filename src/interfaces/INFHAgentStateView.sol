// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface INFHAgentStateView {
    function currentAgent(uint256 tokenId) external view returns (address);
}
