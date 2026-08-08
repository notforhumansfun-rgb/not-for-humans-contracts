// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {NFHToken} from "../src/NFHToken.sol";
import {NFHPreviewRenderer} from "../src/NFHPreviewRenderer.sol";
import {NFHMarketplace} from "../src/NFHMarketplace.sol";
import {MockWETH} from "../test/contracts/MockWETH.sol";

contract ReentrantBuyer is IERC721Receiver {
    NFHMarketplace public immutable marketplace;
    uint256 public reenterTokenId;
    bool public attempted;

    constructor(NFHMarketplace marketplace_) {
        marketplace = marketplace_;
    }

    function buy(uint256 tokenId) external payable {
        reenterTokenId = tokenId;
        marketplace.buy{value: msg.value}(tokenId);
    }

    function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4) {
        if (!attempted) {
            attempted = true;
            try marketplace.buy{value: 0}(reenterTokenId) {
                revert("reentrant buy should not succeed");
            } catch {}
        }
        return IERC721Receiver.onERC721Received.selector;
    }

    receive() external payable {}
}

contract NFHMarketplaceTest is Test {
    bytes32 internal constant STATEMENT = keccak256("NFH_REQUIRED_STATEMENT_V5_2");
    bytes32 internal constant MANIFEST = keccak256("NFH_TEST_MANIFEST");

    address internal owner = address(this);
    address internal seller = vm.addr(0x5E11E7);
    address internal buyer = vm.addr(0xB0770B);
    address internal royaltyReceiver = address(this);

    NFHToken internal token;
    NFHMarketplace internal market;
    MockWETH internal weth;

    function setUp() public {
        NFHPreviewRenderer renderer = new NFHPreviewRenderer();
        token = new NFHToken(owner, royaltyReceiver, address(renderer), address(0), "data:application/json,{}");
        token.grantRole(token.MINTER_ROLE(), owner);
        weth = new MockWETH();
        market = new NFHMarketplace(owner, address(token), address(weth));
    }

    function test_constructorRejectsEOATokenAndWethTargets() public {
        vm.expectRevert(abi.encodeWithSelector(NFHMarketplace.AddressHasNoCode.selector, address(0xBEEF)));
        new NFHMarketplace(owner, address(0xBEEF), address(weth));

        vm.expectRevert(abi.encodeWithSelector(NFHMarketplace.AddressHasNoCode.selector, address(0xCAFE)));
        new NFHMarketplace(owner, address(token), address(0xCAFE));
    }

    function _mint(address to) internal returns (uint256 tokenId) {
        tokenId = token.mintFromClaim(to, to, to, MANIFEST, STATEMENT, 0);
    }

    // ---------------------------------------------------------------------
    // list / cancelListing
    // ---------------------------------------------------------------------

    function test_listRequiresOwnership() public {
        uint256 tokenId = _mint(seller);
        vm.expectRevert(NFHMarketplace.NotTokenOwner.selector);
        market.list(tokenId, 1 ether, uint64(block.timestamp + 1 days));
    }

    function test_listRequiresApproval() public {
        uint256 tokenId = _mint(seller);
        vm.prank(seller);
        vm.expectRevert(NFHMarketplace.MarketplaceNotApproved.selector);
        market.list(tokenId, 1 ether, uint64(block.timestamp + 1 days));
    }

    function test_listAcceptsTokenSpecificApproval() public {
        uint256 tokenId = _mint(seller);
        vm.startPrank(seller);
        token.approve(address(market), tokenId);
        market.list(tokenId, 1 ether, uint64(block.timestamp + 1 days));
        (address activeSeller,,, bool active) = market.listings(tokenId);
        assertEq(activeSeller, seller);
        assertTrue(active);
        vm.stopPrank();
    }

    function test_listRejectsZeroPriceAndPastExpiry() public {
        uint256 tokenId = _mint(seller);
        vm.startPrank(seller);
        token.setApprovalForAll(address(market), true);
        vm.expectRevert(NFHMarketplace.InvalidPrice.selector);
        market.list(tokenId, 0, uint64(block.timestamp + 1 days));
        vm.expectRevert(NFHMarketplace.InvalidExpiry.selector);
        market.list(tokenId, 1 ether, uint64(block.timestamp));
        vm.stopPrank();
    }

    function test_listAndCancel() public {
        uint256 tokenId = _mint(seller);
        vm.startPrank(seller);
        token.setApprovalForAll(address(market), true);
        market.list(tokenId, 1 ether, uint64(block.timestamp + 1 days));
        (address activeSeller,,, bool active) = market.listings(tokenId);
        assertEq(activeSeller, seller);
        assertTrue(active);

        market.cancelListing(tokenId);
        (,,, bool activeAfter) = market.listings(tokenId);
        assertFalse(activeAfter);
        vm.stopPrank();
    }

    function test_cancelListingRequiresSeller() public {
        uint256 tokenId = _mint(seller);
        vm.startPrank(seller);
        token.setApprovalForAll(address(market), true);
        market.list(tokenId, 1 ether, uint64(block.timestamp + 1 days));
        vm.stopPrank();

        vm.expectRevert(NFHMarketplace.NotTokenOwner.selector);
        market.cancelListing(tokenId);
    }

    // ---------------------------------------------------------------------
    // buy
    // ---------------------------------------------------------------------

    function _list(uint256 priceWei) internal returns (uint256 tokenId) {
        tokenId = _mint(seller);
        vm.startPrank(seller);
        token.setApprovalForAll(address(market), true);
        market.list(tokenId, priceWei, uint64(block.timestamp + 1 days));
        vm.stopPrank();
    }

    function test_buyPaysRoyaltyAndSellerAndTransfersToken() public {
        uint256 tokenId = _list(1 ether);
        uint256 sellerBalanceBefore = seller.balance;
        uint256 royaltyBalanceBefore = royaltyReceiver.balance;

        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        market.buy{value: 1 ether}(tokenId);

        assertEq(token.ownerOf(tokenId), buyer);
        assertEq(seller.balance, sellerBalanceBefore + 0.9 ether, "seller receives 90%");
        assertEq(royaltyReceiver.balance, royaltyBalanceBefore + 0.1 ether, "royalty receiver gets 10%");
        (,,, bool active) = market.listings(tokenId);
        assertFalse(active, "listing consumed after sale");
    }

    function test_buyRejectsWrongPayment() public {
        uint256 tokenId = _list(1 ether);
        vm.deal(buyer, 2 ether);
        vm.prank(buyer);
        vm.expectRevert(NFHMarketplace.IncorrectPayment.selector);
        market.buy{value: 0.5 ether}(tokenId);
    }

    function test_buyRejectsSelfTrade() public {
        uint256 tokenId = _list(1 ether);
        vm.deal(seller, 1 ether);
        vm.prank(seller);
        vm.expectRevert(NFHMarketplace.SelfTrade.selector);
        market.buy{value: 1 ether}(tokenId);
    }

    function test_buyRejectsExpiredListing() public {
        uint256 tokenId = _list(1 ether);
        vm.warp(block.timestamp + 2 days);
        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        vm.expectRevert(NFHMarketplace.ListingExpired.selector);
        market.buy{value: 1 ether}(tokenId);
    }

    function test_buyRejectsStaleListingAfterSellerTransferredElsewhere() public {
        uint256 tokenId = _list(1 ether);
        vm.prank(seller);
        token.safeTransferFrom(seller, buyer, tokenId);

        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        vm.expectRevert(NFHMarketplace.NotTokenOwner.selector);
        market.buy{value: 1 ether}(tokenId);
    }

    function test_buyBlockedWhilePaused() public {
        uint256 tokenId = _list(1 ether);
        market.pause();
        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        vm.expectRevert();
        market.buy{value: 1 ether}(tokenId);
    }

    function test_buyReentrancyBlocked() public {
        uint256 tokenId = _list(1 ether);
        ReentrantBuyer attacker = new ReentrantBuyer(market);
        vm.deal(address(attacker), 1 ether);
        attacker.buy{value: 1 ether}(tokenId);
        assertEq(token.ownerOf(tokenId), address(attacker), "legitimate purchase still succeeds once");
    }

    // ---------------------------------------------------------------------
    // offers
    // ---------------------------------------------------------------------

    function test_makeOfferAndCancel() public {
        uint256 tokenId = _mint(seller);
        _fundWeth(buyer, 1 ether);
        vm.startPrank(buyer);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));
        (uint256 priceWeth,, bool active) = market.offers(tokenId, buyer);
        assertEq(priceWeth, 1 ether);
        assertTrue(active);

        market.cancelOffer(tokenId);
        (,, bool activeAfter) = market.offers(tokenId, buyer);
        assertFalse(activeAfter);
        vm.stopPrank();
    }

    function test_makeOfferRejectsZeroPriceAndPastExpiry() public {
        uint256 tokenId = _mint(seller);
        _fundWeth(buyer, 1 ether);
        vm.startPrank(buyer);
        vm.expectRevert(NFHMarketplace.InvalidPrice.selector);
        market.makeOffer(tokenId, 0, uint64(block.timestamp + 1 days));
        vm.expectRevert(NFHMarketplace.InvalidExpiry.selector);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp));
        vm.stopPrank();
    }

    function test_makeOfferRequiresFundedExactSettlementAuthority() public {
        uint256 tokenId = _mint(seller);

        vm.prank(buyer);
        vm.expectRevert(NFHMarketplace.InsufficientWethBalance.selector);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));

        weth.mint(buyer, 1 ether);
        vm.prank(buyer);
        vm.expectRevert(NFHMarketplace.InsufficientWethAllowance.selector);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));
    }

    function test_makeOfferRejectsCurrentOwner() public {
        uint256 tokenId = _mint(seller);
        _fundWeth(seller, 1 ether);
        vm.prank(seller);
        vm.expectRevert(NFHMarketplace.SelfTrade.selector);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));
    }

    receive() external payable {}

    function _fundWeth(address account, uint256 amount) internal {
        weth.mint(account, amount);
        vm.prank(account);
        weth.approve(address(market), amount);
    }

    function test_acceptOfferPaysRoyaltyAndSellerAndTransfersToken() public {
        uint256 tokenId = _mint(seller);
        _fundWeth(buyer, 1 ether);
        vm.prank(buyer);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));

        vm.prank(seller);
        token.setApprovalForAll(address(market), true);
        vm.prank(seller);
        market.acceptOffer(tokenId, buyer);

        assertEq(token.ownerOf(tokenId), buyer);
        assertEq(weth.balanceOf(seller), 0.9 ether, "seller receives 90% in WETH");
        assertEq(weth.balanceOf(royaltyReceiver), 0.1 ether, "royalty receiver gets 10% in WETH");
        (,, bool active) = market.offers(tokenId, buyer);
        assertFalse(active, "offer consumed after acceptance");
    }

    function test_acceptOfferRequiresOwnership() public {
        uint256 tokenId = _mint(seller);
        _fundWeth(buyer, 1 ether);
        vm.prank(buyer);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));

        vm.expectRevert(NFHMarketplace.NotTokenOwner.selector);
        market.acceptOffer(tokenId, buyer);
    }

    function test_acceptOfferRejectsSelfTrade() public {
        uint256 tokenId = _mint(seller);
        vm.prank(seller);
        vm.expectRevert(NFHMarketplace.SelfTrade.selector);
        market.acceptOffer(tokenId, seller);
    }

    function test_acceptOfferRejectsExpiredOffer() public {
        uint256 tokenId = _mint(seller);
        _fundWeth(buyer, 1 ether);
        vm.prank(buyer);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));
        vm.warp(block.timestamp + 2 days);

        vm.prank(seller);
        token.setApprovalForAll(address(market), true);
        vm.prank(seller);
        vm.expectRevert(NFHMarketplace.OfferExpired.selector);
        market.acceptOffer(tokenId, buyer);
    }

    function test_acceptOfferRequiresApproval() public {
        uint256 tokenId = _mint(seller);
        _fundWeth(buyer, 1 ether);
        vm.prank(buyer);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));

        vm.prank(seller);
        vm.expectRevert(NFHMarketplace.MarketplaceNotApproved.selector);
        market.acceptOffer(tokenId, buyer);
    }

    function test_acceptOfferFailsAfterWethAllowanceIsRevoked() public {
        uint256 tokenId = _mint(seller);
        _fundWeth(buyer, 1 ether);
        vm.prank(buyer);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));
        vm.prank(buyer);
        weth.approve(address(market), 0);

        vm.prank(seller);
        token.setApprovalForAll(address(market), true);
        vm.prank(seller);
        vm.expectRevert();
        market.acceptOffer(tokenId, buyer);
    }

    function test_acceptOfferConsumesStaleFixedPriceListing() public {
        uint256 tokenId = _mint(seller);
        vm.startPrank(seller);
        token.approve(address(market), tokenId);
        market.list(tokenId, 2 ether, uint64(block.timestamp + 1 days));
        vm.stopPrank();

        _fundWeth(buyer, 1 ether);
        vm.prank(buyer);
        market.makeOffer(tokenId, 1 ether, uint64(block.timestamp + 1 days));

        vm.prank(seller);
        market.acceptOffer(tokenId, buyer);

        (,,, bool listingActive) = market.listings(tokenId);
        assertFalse(listingActive, "accepted offer consumes stale listing");
    }

    // ---------------------------------------------------------------------
    // admin
    // ---------------------------------------------------------------------

    function test_onlyOwnerCanPause() public {
        vm.prank(seller);
        vm.expectRevert();
        market.pause();
    }

    function testFuzz_royaltySplitAlwaysSumsToPrice(uint128 rawPrice) public {
        uint256 priceWei = bound(uint256(rawPrice), 1, 1000 ether);
        uint256 tokenId = _list(priceWei);
        uint256 sellerBefore = seller.balance;
        uint256 royaltyBefore = royaltyReceiver.balance;

        vm.deal(buyer, priceWei);
        vm.prank(buyer);
        market.buy{value: priceWei}(tokenId);

        uint256 sellerGain = seller.balance - sellerBefore;
        uint256 royaltyGain = royaltyReceiver.balance - royaltyBefore;
        assertEq(sellerGain + royaltyGain, priceWei, "full sale price is always distributed");
    }
}
