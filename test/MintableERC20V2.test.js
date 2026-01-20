const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("MintableERC20", function () {
  let owner, user1, user2, feeRecipient, attacker;
  let v1Factory, v2Factory;
  let proxyContract;
  let proxyAddressV1;
  const MAX_FEE = 10000n;
  const ZERO_ADDR = ethers.ZeroAddress;

  before(async function () {
    [owner, user1, user2, feeRecipient, attacker] = await ethers.getSigners();

    // Deploy V1 proxy
    v1Factory = await ethers.getContractFactory("MintableERC20WithBlacklistAndFeeV1");
    proxyContract = await upgrades.deployProxy(
      v1Factory,
      ["TestToken", "TT", 500, feeRecipient.address],
      { initializer: "initialize", kind: "uups" }
    );
    await proxyContract.waitForDeployment();
    proxyAddressV1 = await proxyContract.getAddress();

    // Mint initial tokens to user1
    await proxyContract.mint(user1.address, ethers.parseEther("1000"));

    // Upgrade to V2
    v2Factory = await ethers.getContractFactory("MintableERC20WithBlacklistAndFeeV2");
    proxyContract = await upgrades.upgradeProxy(proxyAddressV1, v2Factory);
    await proxyContract.initializeV2();
  });

  describe("V1 Initialization", function () {
    it("Revert when fee basis points exceed max", async function () {
      const v1Factory = await ethers.getContractFactory("MintableERC20WithBlacklistAndFeeV1");
      await expect(
        upgrades.deployProxy(
          v1Factory,
          ["TestToken", "TT", 10001, feeRecipient.address],
          { initializer: "initialize", kind: "uups" }
        )
      ).to.be.revertedWithCustomError(proxyContract, "InvalidFeeBasisPoints");
    });

    it("Revert when fee recipient is zero address", async function () {
      const v1Factory = await ethers.getContractFactory("MintableERC20WithBlacklistAndFeeV1");
      await expect(
        upgrades.deployProxy(
          v1Factory,
          ["TestToken", "TT", 500, ZERO_ADDR],
          { initializer: "initialize", kind: "uups" }
        )
      ).to.be.revertedWithCustomError(proxyContract, "ZeroAddress");
    });
  });

  describe("V1 Blacklist Operations", function () {
    it("Add account to blacklist successfully", async function () {
      await expect(proxyContract.addToBlacklist(user1.address))
        .to.emit(proxyContract, "BlacklistAdded")
        .withArgs(user1.address);
      expect(await proxyContract.isBlacklisted(user1.address)).to.equal(true);
    });

    it("No emission when adding already blacklisted account", async function () {
      await expect(proxyContract.addToBlacklist(user1.address)).to.not.emit(proxyContract, "BlacklistAdded");
    });

    it("Revert when adding zero address to blacklist", async function () {
      await expect(proxyContract.addToBlacklist(ZERO_ADDR))
        .to.be.revertedWithCustomError(proxyContract, "ZeroAddress");
    });

    it("Remove account from blacklist successfully", async function () {
      await expect(proxyContract.removeFromBlacklist(user1.address))
        .to.emit(proxyContract, "BlacklistRemoved")
        .withArgs(user1.address);
      expect(await proxyContract.isBlacklisted(user1.address)).to.equal(false);
    });

    it("No emission when removing non-blacklisted account", async function () {
      await expect(proxyContract.removeFromBlacklist(user1.address)).to.not.emit(proxyContract, "BlacklistRemoved");
    });

    it("Revert when removing zero address from blacklist", async function () {
      await expect(proxyContract.removeFromBlacklist(ZERO_ADDR))
        .to.be.revertedWithCustomError(proxyContract, "ZeroAddress");
    });

    it("Revert when non-owner modifies blacklist", async function () {
      await expect(proxyContract.connect(attacker).addToBlacklist(user1.address))
        .to.be.revertedWithCustomError(proxyContract, "OwnableUnauthorizedAccount");
    });
  });

  describe("V1 Fee Configuration", function () {
    it("Set fee basis points to 0 successfully", async function () {
      await expect(proxyContract.setFeeBasisPoints(0))
        .to.emit(proxyContract, "FeeBasisPointsUpdated")
        .withArgs(500, 0);
      expect(await proxyContract.getFeeBasisPoints()).to.equal(0);
    });

    it("Set fee basis points to max successfully", async function () {
      await expect(proxyContract.setFeeBasisPoints(Number(MAX_FEE)))
        .to.emit(proxyContract, "FeeBasisPointsUpdated")
        .withArgs(0, Number(MAX_FEE));
      expect(await proxyContract.getFeeBasisPoints()).to.equal(Number(MAX_FEE));
    });

    it("Revert when fee basis points exceed max", async function () {
      await expect(proxyContract.setFeeBasisPoints(Number(MAX_FEE) + 1))
        .to.be.revertedWithCustomError(proxyContract, "InvalidFeeBasisPoints");
    });

    it("Set fee recipient to valid address successfully", async function () {
      await expect(proxyContract.setFeeRecipient(owner.address))
        .to.emit(proxyContract, "FeeRecipientUpdated")
        .withArgs(feeRecipient.address, owner.address);
      expect(await proxyContract.getFeeRecipient()).to.equal(owner.address);
    });

    it("Revert when fee recipient is zero address", async function () {
      await expect(proxyContract.setFeeRecipient(ZERO_ADDR))
        .to.be.revertedWithCustomError(proxyContract, "ZeroAddress");
    });

    it("Revert when non-owner modifies fee configuration", async function () {
      await expect(proxyContract.connect(attacker).setFeeBasisPoints(1000))
        .to.be.revertedWithCustomError(proxyContract, "OwnableUnauthorizedAccount");
    });
  });

  describe("V1 Mint Function", function () {
    it("Mint tokens successfully with valid parameters", async function () {
      await expect(proxyContract.mint(user2.address, ethers.parseEther("100")))
        .to.not.be.reverted;
      expect(await proxyContract.balanceOf(user2.address)).to.equal(ethers.parseEther("100"));
    });

    it("Revert when non-owner tries to mint", async function () {
      await expect(proxyContract.connect(attacker).mint(user2.address, ethers.parseEther("100")))
        .to.be.revertedWithCustomError(proxyContract, "OwnableUnauthorizedAccount");
    });

    it("Revert when minting to blacklisted account", async function () {
      await proxyContract.addToBlacklist(user2.address);
      await expect(proxyContract.mint(user2.address, ethers.parseEther("100")))
        .to.be.revertedWithCustomError(proxyContract, "Blacklisted");
      await proxyContract.removeFromBlacklist(user2.address);
    });

    it("Revert when minting to zero address", async function () {
      await expect(proxyContract.mint(ZERO_ADDR, ethers.parseEther("100")))
        .to.be.revertedWithCustomError(proxyContract, "ZeroAddress");
    });

    it("Revert when mint amount is zero", async function () {
      await expect(proxyContract.mint(user2.address, 0))
        .to.be.revertedWithCustomError(proxyContract, "InvalidAmount");
    });
  });

  describe("V1 _update Function", function () {
    before(async function () {
      await proxyContract.setFeeBasisPoints(500);
      await proxyContract.setFeeRecipient(feeRecipient.address);
    });

    it("Minting scenario with valid parameters", async function () {
      await expect(proxyContract.mint(user2.address, ethers.parseEther("100")))
        .to.not.be.reverted;
    });

    it("Transfer with valid parameters and fee deduction", async function () {
      const transferAmt = ethers.parseEther("100");
      const fee = (transferAmt * 500n) / 10000n;
      const user1Before = await proxyContract.balanceOf(user1.address);
      const user2Before = await proxyContract.balanceOf(user2.address);
      const feeRecipientBefore = await proxyContract.balanceOf(feeRecipient.address);

      await proxyContract.connect(user1).transfer(user2.address, transferAmt);

      expect(await proxyContract.balanceOf(user1.address)).to.equal(user1Before - transferAmt);
      expect(await proxyContract.balanceOf(user2.address)).to.equal(user2Before + (transferAmt - fee));
      expect(await proxyContract.balanceOf(feeRecipient.address)).to.equal(feeRecipientBefore + fee);
    });

    it("Revert when sender is blacklisted", async function () {
      await proxyContract.addToBlacklist(user1.address);
      await expect(proxyContract.connect(user1).transfer(user2.address, ethers.parseEther("100")))
        .to.be.revertedWithCustomError(proxyContract, "Blacklisted");
      await proxyContract.removeFromBlacklist(user1.address);
    });

    it("Revert when recipient is blacklisted", async function () {
      await proxyContract.addToBlacklist(user2.address);
      await expect(proxyContract.connect(user1).transfer(user2.address, ethers.parseEther("100")))
        .to.be.revertedWithCustomError(proxyContract, "Blacklisted");
      await proxyContract.removeFromBlacklist(user2.address);
    });

    it("Revert when transferring to zero address", async function () {
      await expect(proxyContract.connect(user1).transfer(ZERO_ADDR, ethers.parseEther("100")))
        .to.be.revertedWithCustomError(proxyContract, "ZeroAddress");
    });

    it("Revert when transfer amount is zero", async function () {
      await expect(proxyContract.connect(user1).transfer(user2.address, 0))
        .to.be.revertedWithCustomError(proxyContract, "InvalidAmount");
    });

    it("Revert when insufficient balance", async function () {
      const user1Balance = await proxyContract.balanceOf(user1.address);
      await expect(proxyContract.connect(user1).transfer(user2.address, user1Balance + 1n))
        .to.be.revertedWithCustomError(proxyContract, "NotEnoughBalance");
    });

    it("Transfer with zero fee basis points", async function () {
      await proxyContract.setFeeBasisPoints(0);
      const transferAmt = ethers.parseEther("100");
      const user1Before = await proxyContract.balanceOf(user1.address);
      const user2Before = await proxyContract.balanceOf(user2.address);
      const feeRecipientBefore = await proxyContract.balanceOf(feeRecipient.address);

      await proxyContract.connect(user1).transfer(user2.address, transferAmt);

      expect(await proxyContract.balanceOf(user1.address)).to.equal(user1Before - transferAmt);
      expect(await proxyContract.balanceOf(user2.address)).to.equal(user2Before + transferAmt);
      expect(await proxyContract.balanceOf(feeRecipient.address)).to.equal(feeRecipientBefore);
      await proxyContract.setFeeBasisPoints(500);
    });
  });

  describe("V2 Pause/Unpause Functions", function () {
    it("Pause contract successfully", async function () {
      await expect(proxyContract.pause()).to.not.be.reverted;
      expect(await proxyContract.isPaused()).to.equal(true);
    });

    it("Revert when pausing already paused contract", async function () {
      await expect(proxyContract.pause()).to.be.revertedWithCustomError(proxyContract, "ContractPaused");
    });

    it("Revert when non-owner tries to pause", async function () {
      await expect(proxyContract.connect(attacker).pause()).to.be.revertedWithCustomError(proxyContract, "OwnableUnauthorizedAccount");
    });

    it("Unpause contract successfully", async function () {
      await expect(proxyContract.unpause()).to.not.be.reverted;
      expect(await proxyContract.isPaused()).to.equal(false);
    });

    it("Revert when unpausing non-paused contract", async function () {
      await expect(proxyContract.unpause()).to.be.revertedWithCustomError(proxyContract, "ContractNotPaused");
    });

    it("Revert when non-owner tries to unpause", async function () {
      await expect(proxyContract.connect(attacker).unpause()).to.be.revertedWithCustomError(proxyContract, "OwnableUnauthorizedAccount");
    });
  });

  describe("V2 _update Function (Pause State)", function () {
    it("Revert when transferring with paused contract", async function () {
      await proxyContract.pause();
      await expect(proxyContract.connect(user1).transfer(user2.address, ethers.parseEther("100")))
        .to.be.revertedWithCustomError(proxyContract, "EnforcedPause");
      await proxyContract.unpause();
    });

    it("Transfer successfully with unpaused contract", async function () {
      await expect(proxyContract.connect(user1).transfer(user2.address, ethers.parseEther("100")))
        .to.not.be.reverted;
    });
  });

  describe("Edge Case Security Tests", function () {
    it("Transfer full balance without underflow", async function () {
      const user1Balance = await proxyContract.balanceOf(user1.address);
      await expect(proxyContract.connect(user1).transfer(user2.address, user1Balance))
        .to.not.be.reverted;
      expect(await proxyContract.balanceOf(user1.address)).to.equal(0);
    });

    it("Revert when calling V2 initializer repeatedly", async function () {
      await expect(proxyContract.initializeV2()).to.be.reverted;
    });
  });
});