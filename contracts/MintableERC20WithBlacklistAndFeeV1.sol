// contracts/MintableERC20WithBlacklistAndFeeV1.sol
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import "@openzeppelin/contracts-upgradeable/token/ERC20/ERC20Upgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";

contract MintableERC20WithBlacklistAndFeeV1 is
    ERC20Upgradeable,
    OwnableUpgradeable,
    ReentrancyGuardUpgradeable,
    UUPSUpgradeable
{
    // define errors,less gas than strings.
    error Blacklisted(address account);
    error InvalidFeeBasisPoints(uint256 fee, uint256 max);
    error ZeroAddress();
    error NotEnoughBalance(uint256 balance, uint256 required);
    error InvalidAmount();

    // internal for easy v2
    mapping(address => bool) internal _blacklisted;
    uint256 internal _feeBasisPoints;
    address internal _feeRecipient;

    // event definitions.
    event BlacklistAdded(address indexed account);
    event BlacklistRemoved(address indexed account);
    event FeeBasisPointsUpdated(uint256 oldFee, uint256 newFee);
    event FeeRecipientUpdated(address oldRecipient, address newRecipient);

    // constant fee, less gas for checks since itis in internal.
    uint256 internal constant MAX_FEE_BASIS_POINTS = 10000;

    // constructor in upgreadble mode.
    function initialize(
        string memory name_,
        string memory symbol_,
        uint256 initialFeeBasisPoints_,
        address feeRecipient_
    ) external initializer {
        __ERC20_init(name_, symbol_);
        __Ownable_init(msg.sender); // 5.x必须传初始owner
        __ReentrancyGuard_init();

        // fees checks
        if (initialFeeBasisPoints_ > MAX_FEE_BASIS_POINTS) {
            revert InvalidFeeBasisPoints(
                initialFeeBasisPoints_,
                MAX_FEE_BASIS_POINTS
            );
        }
        if (feeRecipient_ == address(0)) revert ZeroAddress();

        _feeBasisPoints = initialFeeBasisPoints_;
        _feeRecipient = feeRecipient_;
    }

    // UUPS upgrade authorization
    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyOwner {}

    modifier notBlacklisted(address account) {
        if (_blacklisted[account]) revert Blacklisted(account);
        _;
    }

    modifier validAddress(address account) {
        if (account == address(0)) revert ZeroAddress();
        _;
    }

    modifier validAmount(uint256 amount) {
        if (amount == 0) revert InvalidAmount();
        _;
    }

    function transfer(
        address to,
        uint256 amount
    ) public virtual override validAmount(amount) returns (bool) {
        address from = _msgSender();
        if (to == address(0)) revert ZeroAddress();
        _update(from, to, amount);
        return true;
    }

    function transferFrom(
        address from,
        address to,
        uint256 amount
    ) public virtual override validAmount(amount) returns (bool) {
        address spender = _msgSender();
        _spendAllowance(from, spender, amount);
        if (to == address(0)) revert ZeroAddress();
        _update(from, to, amount);
        return true;
    }

    function mint(
        address to,
        uint256 amount
    )
        external
        onlyOwner
        notBlacklisted(to)
        validAddress(to)
        validAmount(amount)
        nonReentrant
    {
        _mint(to, amount);
    }

    function addToBlacklist(
        address account
    ) external onlyOwner validAddress(account) {
        bool isBlacklisted2 = _blacklisted[account];
        if (isBlacklisted2) return;
        _blacklisted[account] = true;
        emit BlacklistAdded(account);
    }

    function removeFromBlacklist(
        address account
    ) external onlyOwner validAddress(account) {
        bool isBlacklisted1 = _blacklisted[account];
        if (!isBlacklisted1) return;
        _blacklisted[account] = false;
        emit BlacklistRemoved(account);
    }

    function setFeeBasisPoints(uint256 newFeeBasisPoints) external onlyOwner {
        if (newFeeBasisPoints > MAX_FEE_BASIS_POINTS) {
            revert InvalidFeeBasisPoints(
                newFeeBasisPoints,
                MAX_FEE_BASIS_POINTS
            );
        }
        uint256 oldFee = _feeBasisPoints;
        _feeBasisPoints = newFeeBasisPoints;
        emit FeeBasisPointsUpdated(oldFee, newFeeBasisPoints);
    }

    // receipient setter
    function setFeeRecipient(
        address newFeeRecipient
    ) external onlyOwner validAddress(newFeeRecipient) {
        address oldRecipient = _feeRecipient;
        _feeRecipient = newFeeRecipient;
        emit FeeRecipientUpdated(oldRecipient, newFeeRecipient);
    }

    //view functions.
    function isBlacklisted(address account) external view returns (bool) {
        return _blacklisted[account];
    }

    function getFeeBasisPoints() external view returns (uint256) {
        return _feeBasisPoints;
    }

    function getFeeRecipient() external view returns (address) {
        return _feeRecipient;
    }

    function _update(
        address from,
        address to,
        uint256 amount
    ) internal virtual override {
        // 1. ONLY receive from (trasnfer and transferom)to check fees and blacklist and transfer logic
        if (from != address(0)) {
            if (_blacklisted[from]) revert Blacklisted(from);
            if (_blacklisted[to]) revert Blacklisted(to);
            uint256 fromBalance = balanceOf(from);
            if (fromBalance < amount)
                revert NotEnoughBalance(fromBalance, amount);
            uint256 feeBasisPoints = _feeBasisPoints;
            address feeRecipient = _feeRecipient;

            // fees culculation.
            uint256 fee = 0;
            uint256 transferToAmount = amount;
            if (feeBasisPoints > 0 && feeRecipient != address(0)) {
                unchecked {
                    fee = (amount * feeBasisPoints) / 10000; // 500=5% → 100*5%=5
                    transferToAmount = amount - fee; // 100-5=95
                }
            }

            // 2. born from then transfer to address and receive of fee.
            super._update(from, address(0), amount); // burn frist
            if (transferToAmount > 0) {
                super._update(address(0), to, transferToAmount); // transfer
            }
            if (fee > 0) {
                super._update(address(0), feeRecipient, fee); // receive fees
            }
            return;
        }

        super._update(from, to, amount);
    }
}
