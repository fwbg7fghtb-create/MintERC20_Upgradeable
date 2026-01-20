// contracts/MintableERC20WithBlacklistAndFeeV2.sol
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import "./MintableERC20WithBlacklistAndFeeV1.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";

/**
 * @custom:oz-upgrades-unsafe-allow state-variable-immutable
 * @custom:oz-upgrades-unsafe-allow constructor
 */
contract MintableERC20WithBlacklistAndFeeV2 is
    MintableERC20WithBlacklistAndFeeV1,
    PausableUpgradeable
{
    constructor() {
        _disableInitializers();
    }

    // 自定义错误
    error ContractPaused();
    error ContractNotPaused();

    /// @custom:oz-upgrades-validate-as-initializer
    function initializeV2() external reinitializer(2) onlyOwner {
        // solhint-disable-next-line no-empty-blocks
        __ERC20_init_unchained("", "");
        // solhint-disable-next-line no-empty-blocks
        __Ownable_init_unchained(msg.sender);
        // solhint-disable-next-line no-empty-blocks
        __ReentrancyGuard_init_unchained();
        __Pausable_init();
    }

    function pause() external onlyOwner {
        if (paused()) revert ContractPaused();
        _pause();
    }

    function unpause() external onlyOwner {
        if (!paused()) revert ContractNotPaused();
        _unpause();
    }

    function _update(
        address from,
        address to,
        uint256 amount
    ) internal override whenNotPaused {
        super._update(from, to, amount);
    }

    function isPaused() external view returns (bool) {
        return paused();
    }
}
