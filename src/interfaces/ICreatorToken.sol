// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice OpenSea/Seaport creator-fee transfer validation discovery interface.
interface ICreatorToken {
    event TransferValidatorUpdated(address oldValidator, address newValidator);

    function getTransferValidator() external view returns (address validator);

    function getTransferValidationFunction()
        external
        pure
        returns (bytes4 functionSignature, bool isViewFunction);

    function setTransferValidator(address validator) external;
}

interface ICreatorTokenTransferValidator {
    function validateTransfer(address caller, address from, address to, uint256 tokenId) external view;
}
