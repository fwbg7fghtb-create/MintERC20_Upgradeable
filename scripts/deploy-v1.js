// scripts/deploy-v1.js
const { ethers, upgrades } = require("hardhat");

async function main() {
  const [deployer, feeRecipient] = await ethers.getSigners();
  console.log("部署V1合约的账户地址：", deployer.address);

  const MintableERC20V1 = await ethers.getContractFactory("MintableERC20WithBlacklistAndFeeV1");
  console.log("正在部署V1 UUPS代理合约...");

  const proxyContract = await upgrades.deployProxy(
    MintableERC20V1,
    [
      "TestToken",
      "TT",
      500,
      feeRecipient.address
    ],
    { initializer: "initialize", kind: "uups" }
  );

  // 4. 等待部署完成
  await proxyContract.waitForDeployment();
  const proxyAddress = await proxyContract.getAddress();
  const implementationAddress = await upgrades.erc1967.getImplementationAddress(proxyAddress);

  console.log("✅ V1 UUPS代理合约部署完成！");
  console.log("代理地址：", proxyAddress);
  console.log("V1合约逻辑地址：", implementationAddress);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("部署失败：", error);
    process.exit(1);
  });