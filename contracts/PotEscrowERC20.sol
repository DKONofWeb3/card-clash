// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * PotEscrowERC20
 *  - 2-player ERC-20 escrow (e.g., USDT/USDC on Base)
 *  - Players must approve this contract before create/join
 */
contract PotEscrowERC20 is Ownable, ReentrancyGuard {
    struct Match {
        address p1;
        address p2;
        uint256 stake; // per player (token units)
        bool started;
        bool settled;
    }

    IERC20  public immutable token;
    uint256 public feeBps;
    address public treasury;
    uint256 public nextId = 1;
    mapping(uint256 => Match) public matches;

    event MatchCreated(uint256 indexed id, address indexed p1, uint256 stake);
    event MatchJoined(uint256 indexed id, address indexed p2);
    event MatchCancelled(uint256 indexed id);
    event MatchResolved(uint256 indexed id, address indexed winner, uint256 pot, uint256 fee);

    error NotAllowed();
    error Invalid();
    error Already();

    constructor(address _token, address _treasury, uint256 _feeBps) Ownable(msg.sender) {
        require(_token != address(0) && _treasury != address(0), "zero");
        require(_feeBps <= 10_000, "fee");
        token = IERC20(_token);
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

    function createMatch(uint256 stake) external nonReentrant returns (uint256 id) {
        require(stake > 0, "stake");
        id = nextId++;
        matches[id] = Match({
            p1: msg.sender,
            p2: address(0),
            stake: stake,
            started: false,
            settled: false
        });
        // pull tokens from p1
        require(token.transferFrom(msg.sender, address(this), stake), "xfer p1");
        emit MatchCreated(id, msg.sender, stake);
    }

    function joinMatch(uint256 id) external nonReentrant {
        Match storage m = matches[id];
        if (m.p1 == address(0)) revert Invalid();
        if (m.started || m.settled) revert Already();
        if (msg.sender == m.p1) revert NotAllowed();

        m.p2 = msg.sender;
        m.started = true;
        // pull tokens from p2
        require(token.transferFrom(msg.sender, address(this), m.stake), "xfer p2");
        emit MatchJoined(id, msg.sender);
    }

    function cancelBeforeStart(uint256 id) external nonReentrant {
        Match storage m = matches[id];
        if (m.p1 == address(0)) revert Invalid();
        if (m.started || m.settled) revert Already();
        if (msg.sender != m.p1 && msg.sender != owner()) revert NotAllowed();

        m.settled = true;
        require(token.transfer(m.p1, m.stake), "refund p1");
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

        if (fee > 0) require(token.transfer(treasury, fee), "fee xfer");

        if (winner == address(0)) {
            require(token.transfer(m.p1, prize/2), "draw p1");
            require(token.transfer(m.p2, prize - (prize/2)), "draw p2");
        } else {
            require(token.transfer(winner, prize), "prize xfer");
        }

        emit MatchResolved(id, winner, pot, fee);
    }
}
