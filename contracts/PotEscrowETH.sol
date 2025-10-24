// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * PotEscrowETH
 *  - 2-player ETH escrow (Base mainnet/Sepolia)
 *  - Owner (your backend key) resolves the match and pays winner
 *  - Fee to treasury in BPS
 */
contract PotEscrowETH is Ownable, ReentrancyGuard {
    struct Match {
        address p1;
        address p2;
        uint256 stake;      // per player (wei)
        bool started;
        bool settled;
    }

    uint256 public feeBps;          // e.g. 500 = 5%
    address public treasury;        // fee receiver
    uint256 public nextId = 1;
    mapping(uint256 => Match) public matches;

    event MatchCreated(uint256 indexed id, address indexed p1, uint256 stake);
    event MatchJoined(uint256 indexed id, address indexed p2);
    event MatchCancelled(uint256 indexed id);
    event MatchResolved(uint256 indexed id, address indexed winner, uint256 pot, uint256 fee);

    error NotAllowed();
    error WrongValue();
    error Invalid();
    error Already();

    constructor(address _treasury, uint256 _feeBps) Ownable(msg.sender) {
        require(_treasury != address(0), "treasury");
        require(_feeBps <= 10_000, "fee");
        treasury = _treasury;
        feeBps = _feeBps;
    }

    function setTreasury(address _treasury) external onlyOwner {
        require(_treasury != address(0), "treasury");
        treasury = _treasury;
    }

    function setFeeBps(uint256 _feeBps) external onlyOwner {
        require(_feeBps <= 10_000, "fee");
        feeBps = _feeBps;
    }

    function createMatch(uint256 stakeWei) external payable nonReentrant returns (uint256 id) {
        if (stakeWei == 0) revert Invalid();
        if (msg.value != stakeWei) revert WrongValue();

        id = nextId++;
        matches[id] = Match({
            p1: msg.sender,
            p2: address(0),
            stake: stakeWei,
            started: false,
            settled: false
        });
        emit MatchCreated(id, msg.sender, stakeWei);
    }

    function joinMatch(uint256 id) external payable nonReentrant {
        Match storage m = matches[id];
        if (m.p1 == address(0)) revert Invalid();
        if (m.started || m.settled) revert Already();
        if (msg.sender == m.p1) revert NotAllowed();
        if (msg.value != m.stake) revert WrongValue();

        m.p2 = msg.sender;
        m.started = true;
        emit MatchJoined(id, msg.sender);
    }

    function cancelBeforeStart(uint256 id) external nonReentrant {
        Match storage m = matches[id];
        if (m.p1 == address(0)) revert Invalid();
        if (m.started || m.settled) revert Already();
        if (msg.sender != m.p1 && msg.sender != owner()) revert NotAllowed();

        m.settled = true;
        (bool ok, ) = m.p1.call{value: m.stake}("");
        require(ok, "refund failed");
        emit MatchCancelled(id);
    }

    function resolveMatch(uint256 id, address winner) external nonReentrant onlyOwner {
        Match storage m = matches[id];
        if (!m.started || m.settled) revert Invalid();
        if (winner != m.p1 && winner != m.p2 && winner != address(0)) revert Invalid();

        uint256 pot = m.stake * 2;
        m.settled = true;

        uint256 fee = (pot * feeBps) / 10_000;
        uint256 prize = pot - fee;

        if (fee > 0) {
            (bool okF, ) = treasury.call{value: fee}("");
            require(okF, "fee xfer");
        }
        if (winner == address(0)) {
            (bool ok1, ) = m.p1.call{value: prize / 2}("");
            (bool ok2, ) = m.p2.call{value: prize - (prize/2)}("");
            require(ok1 && ok2, "draw refund");
        } else {
            (bool okW, ) = winner.call{value: prize}("");
            require(okW, "winner xfer");
        }

        emit MatchResolved(id, winner, pot, fee);
    }

    function sweep(address payable to) external onlyOwner {
        require(to != address(0), "to");
        to.transfer(address(this).balance);
    }

    receive() external payable {}
}
