// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract MockAgentStateView {
    address public immutable token;
    address private immutable reportedAgent;
    bool private immutable shouldRevert;

    constructor(address token_, address reportedAgent_, bool shouldRevert_) {
        token = token_;
        reportedAgent = reportedAgent_;
        shouldRevert = shouldRevert_;
    }

    function currentAgent(uint256) external view returns (address) {
        if (shouldRevert) revert("mock currentAgent failure");
        return reportedAgent;
    }
}
