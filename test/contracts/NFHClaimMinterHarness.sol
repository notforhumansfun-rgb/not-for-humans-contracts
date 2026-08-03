// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {NFHClaimMinter} from "../../src/NFHClaimMinter.sol";

/// @dev Test-only harness for exercising immutable claim ceilings without issuing 9,488 claims.
contract NFHClaimMinterHarness is NFHClaimMinter {
    constructor(address initialOwner, address tokenAddress, bytes32 statementHash)
        NFHClaimMinter(initialOwner, tokenAddress, statementHash)
    {}

    function setTotalClaimsForTest(uint256 claims) external {
        totalClaims = claims;
    }

    function completeCensusForTest() external {
        allocationDecisions[ALLOCATION_FOUNDING] = FOUNDING_DECISION_CAP;
        allocationDecisions[ALLOCATION_CENSUS] = CENSUS_DECISION_CAP;
        totalDecisions = OPENING_DECISION_CAP;
    }
}
