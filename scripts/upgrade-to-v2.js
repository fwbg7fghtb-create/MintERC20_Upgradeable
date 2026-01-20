// scripts/upgrade-to-v2.js
const { ethers, upgrades } = require("hardhat");

async function main() {
    const proxyAddress = "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512";

    const [deployer] = await ethers.getSigners();
    console.log("升级账户地址：", deployer.address);

    console.log("正在加载V2合约逻辑...");
    const MintableERC20V2 = await ethers.getContractFactory("MintableERC20WithBlacklistAndFeeV2");

    console.log("正在升级代理到V2...");
    const upgradedProxy = await upgrades.upgradeProxy(proxyAddress, MintableERC20V2);

    await upgradedProxy.waitForDeployment();
    await upgradedProxy.initializeV2();

    console.log("✅ 代理合约成功升级到V2！");
    console.log("代理地址：", proxyAddress);
    console.log("V2合约逻辑地址：", await upgrades.erc1967.getImplementationAddress(proxyAddress));
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error("升级V2失败：", error);
        process.exit(1);
    });