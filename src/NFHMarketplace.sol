// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC2981} from "@openzeppelin/contracts/interfaces/IERC2981.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Approval-based fixed-price listings and WETH offers for the NOT FOR HUMANS collection.
/// @dev Sepolia candidate only. Do not deploy to mainnet before independent audit. The seller
/// keeps custody of the token until sale; the contract never escrows an NFT. Royalty is read
/// from the token's own ERC-2981 implementation and paid automatically at settlement.
contract NFHMarketplace is Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Listing {
        address seller;
        uint256 priceWei;
        uint64 expiry;
        bool active;
    }

    struct Offer {
        uint256 priceWeth;
        uint64 expiry;
        bool active;
    }

    IERC721 public immutable token;
    IERC20 public immutable weth;

    mapping(uint256 tokenId => Listing) public listings;
    mapping(uint256 tokenId => mapping(address buyer => Offer)) public offers;

    event Listed(uint256 indexed tokenId, address indexed seller, uint256 priceWei, uint64 expiry);
    event ListingCancelled(uint256 indexed tokenId, address indexed seller);
    event Bought(
        uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 priceWei, uint256 royaltyWei
    );
    event OfferMade(uint256 indexed tokenId, address indexed buyer, uint256 priceWeth, uint64 expiry);
    event OfferCancelled(uint256 indexed tokenId, address indexed buyer);
    event OfferAccepted(
        uint256 indexed tokenId,
        address indexed seller,
        address indexed buyer,
        uint256 priceWeth,
        uint256 royaltyWeth
    );

    error ZeroAddress();
    error AddressHasNoCode(address target);
    error NotTokenOwner();
    error InvalidPrice();
    error InvalidExpiry();
    error MarketplaceNotApproved();
    error ListingNotActive();
    error ListingExpired();
    error IncorrectPayment();
    error OfferNotActive();
    error OfferExpired();
    error SelfTrade();
    error InsufficientWethBalance();
    error InsufficientWethAllowance();
    error EthPaymentRejected();

    constructor(address initialOwner, address tokenAddress, address wethAddress) Ownable(initialOwner) {
        if (tokenAddress == address(0) || wethAddress == address(0)) revert ZeroAddress();
        if (tokenAddress.code.length == 0) revert AddressHasNoCode(tokenAddress);
        if (wethAddress.code.length == 0) revert AddressHasNoCode(wethAddress);
        token = IERC721(tokenAddress);
        weth = IERC20(wethAddress);
    }

    // ---------------------------------------------------------------------
    // Fixed-price listings
    // ---------------------------------------------------------------------

    function list(uint256 tokenId, uint256 priceWei, uint64 expiry) external whenNotPaused {
        if (token.ownerOf(tokenId) != msg.sender) revert NotTokenOwner();
        if (priceWei == 0) revert InvalidPrice();
        if (expiry <= block.timestamp) revert InvalidExpiry();
        if (token.getApproved(tokenId) != address(this) && !token.isApprovedForAll(msg.sender, address(this))) {
            revert MarketplaceNotApproved();
        }
        listings[tokenId] = Listing({seller: msg.sender, priceWei: priceWei, expiry: expiry, active: true});
        emit Listed(tokenId, msg.sender, priceWei, expiry);
    }

    function cancelListing(uint256 tokenId) external {
        Listing memory listing = listings[tokenId];
        if (!listing.active) revert ListingNotActive();
        if (listing.seller != msg.sender) revert NotTokenOwner();
        delete listings[tokenId];
        emit ListingCancelled(tokenId, msg.sender);
    }

    function buy(uint256 tokenId) external payable whenNotPaused nonReentrant {
        Listing memory listing = listings[tokenId];
        if (!listing.active) revert ListingNotActive();
        if (block.timestamp > listing.expiry) revert ListingExpired();
        if (msg.sender == listing.seller) revert SelfTrade();
        if (msg.value != listing.priceWei) revert IncorrectPayment();
        if (token.ownerOf(tokenId) != listing.seller) revert NotTokenOwner();

        delete listings[tokenId];
        uint256 royaltyWei = _payEthProceeds(tokenId, listing.seller, listing.priceWei);
        token.safeTransferFrom(listing.seller, msg.sender, tokenId);
        emit Bought(tokenId, listing.seller, msg.sender, listing.priceWei, royaltyWei);
    }

    // ---------------------------------------------------------------------
    // WETH offers
    // ---------------------------------------------------------------------

    function makeOffer(uint256 tokenId, uint256 priceWeth, uint64 expiry) external whenNotPaused {
        if (priceWeth == 0) revert InvalidPrice();
        if (expiry <= block.timestamp) revert InvalidExpiry();
        if (token.ownerOf(tokenId) == msg.sender) revert SelfTrade();
        if (weth.balanceOf(msg.sender) < priceWeth) revert InsufficientWethBalance();
        if (weth.allowance(msg.sender, address(this)) < priceWeth) revert InsufficientWethAllowance();
        offers[tokenId][msg.sender] = Offer({priceWeth: priceWeth, expiry: expiry, active: true});
        emit OfferMade(tokenId, msg.sender, priceWeth, expiry);
    }

    function cancelOffer(uint256 tokenId) external {
        if (!offers[tokenId][msg.sender].active) revert OfferNotActive();
        delete offers[tokenId][msg.sender];
        emit OfferCancelled(tokenId, msg.sender);
    }

    function acceptOffer(uint256 tokenId, address buyer) external whenNotPaused nonReentrant {
        if (token.ownerOf(tokenId) != msg.sender) revert NotTokenOwner();
        if (buyer == msg.sender) revert SelfTrade();
        Offer memory offer = offers[tokenId][buyer];
        if (!offer.active) revert OfferNotActive();
        if (block.timestamp > offer.expiry) revert OfferExpired();
        if (token.getApproved(tokenId) != address(this) && !token.isApprovedForAll(msg.sender, address(this))) {
            revert MarketplaceNotApproved();
        }

        delete offers[tokenId][buyer];
        // An accepted offer changes ownership. Consume any fixed-price listing
        // at the same time so indexers and agents never observe a stale active
        // listing for the previous owner after settlement.
        delete listings[tokenId];
        uint256 royaltyWeth = _payWethProceeds(tokenId, msg.sender, buyer, offer.priceWeth);
        token.safeTransferFrom(msg.sender, buyer, tokenId);
        emit OfferAccepted(tokenId, msg.sender, buyer, offer.priceWeth, royaltyWeth);
    }

    // ---------------------------------------------------------------------
    // Settlement
    // ---------------------------------------------------------------------

    function _payEthProceeds(uint256 tokenId, address seller, uint256 salePrice) private returns (uint256 royalty) {
        address royaltyReceiver;
        (royaltyReceiver, royalty) = IERC2981(address(token)).royaltyInfo(tokenId, salePrice);
        uint256 sellerProceeds = salePrice;
        if (royalty > 0 && royaltyReceiver != address(0)) {
            sellerProceeds -= royalty;
            (bool royaltyOk,) = royaltyReceiver.call{value: royalty}("");
            if (!royaltyOk) revert EthPaymentRejected();
        }
        (bool sellerOk,) = seller.call{value: sellerProceeds}("");
        if (!sellerOk) revert EthPaymentRejected();
    }

    function _payWethProceeds(uint256 tokenId, address seller, address buyer, uint256 salePrice)
        private
        returns (uint256 royalty)
    {
        address royaltyReceiver;
        (royaltyReceiver, royalty) = IERC2981(address(token)).royaltyInfo(tokenId, salePrice);
        uint256 sellerProceeds = salePrice;
        if (royalty > 0 && royaltyReceiver != address(0)) {
            sellerProceeds -= royalty;
            weth.safeTransferFrom(buyer, royaltyReceiver, royalty);
        }
        weth.safeTransferFrom(buyer, seller, sellerProceeds);
    }

    // ---------------------------------------------------------------------
    // Admin
    // ---------------------------------------------------------------------

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }
}
