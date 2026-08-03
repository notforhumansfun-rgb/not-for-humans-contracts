// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {NFHToken} from "../../src/NFHToken.sol";

/// @dev Test-only harness for exercising the reserve ceiling without issuing 1,000 gifts.
contract NFHTokenHarness is NFHToken {
    constructor(
        address initialOwner,
        address initialRoyaltyReceiver,
        address initialRenderer,
        address initialTransferValidator,
        string memory initialCollectionURI
    ) NFHToken(
        initialOwner,
        initialRoyaltyReceiver,
        initialRenderer,
        initialTransferValidator,
        initialCollectionURI
    ) {}

    function setReserveMintedForTest(uint256 minted) external {
        reserveMinted = minted;
    }

    function setClaimMintedForTest(uint256 minted) external {
        claimMinted = minted;
    }
}
