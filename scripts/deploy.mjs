import pkg from "hardhat";
const { ethers, run, network } = pkg;

const TREASURY_ADDR = process.env.TREASURY_ADDR;
const FEE_BPS = parseInt(process.env.FEE_BPS || "500", 10);
const TOKEN_ADDRESS = process.env.TOKEN_ADDRESS || ""; // optional ERC20 escrow

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function withRetry(fn, tries = 3, delayMs = 3000) {
  let lastErr;
  for (let i = 1; i <= tries; i++) {
    try { return await fn(); }
    catch (e) {
      lastErr = e;
      console.log(`Attempt ${i} failed: ${(e && e.message) || e}`);
      if (i < tries) { console.log(`Retrying in ${delayMs}ms…`); await sleep(delayMs); }
    }
  }
  throw lastErr;
}

async function main() {
  if (!TREASURY_ADDR) throw new Error("Missing TREASURY_ADDR env");
  if (!Number.isFinite(FEE_BPS)) throw new Error("Invalid FEE_BPS env");

  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);
  console.log("Network:", network.name);
  console.log("Fee (bps):", FEE_BPS);
  console.log("Treasury:", TREASURY_ADDR);

  let factory, contract, ctorArgs;

  if (TOKEN_ADDRESS) {
    console.log("Deploying PotEscrowUSDC (ERC20) with token:", TOKEN_ADDRESS);
    factory = await ethers.getContractFactory("PotEscrowUSDC");
    ctorArgs = [TREASURY_ADDR, FEE_BPS, TOKEN_ADDRESS];

    contract = await withRetry(() => factory.deploy(...ctorArgs));
  } else {
    console.log("Deploying PotEscrowETH (native)");
    factory = await ethers.getContractFactory("PotEscrowETH");
    ctorArgs = [TREASURY_ADDR, FEE_BPS];

    contract = await withRetry(() => factory.deploy(...ctorArgs));
  }

  await withRetry(() => contract.waitForDeployment());
  const addr = await contract.getAddress();
  console.log("Deployed at:", addr);

  // Confirm the tx (helps avoid RPC flickers)
  const deployTx = contract.deploymentTransaction();
  if (deployTx) {
    console.log("Confirming deploy tx…");
    await withRetry(() => deployTx.wait(2));
  }

  if (!["hardhat", "localhost"].includes(network.name)) {
    try {
      console.log("Verifying…");
      await withRetry(() => run("verify:verify", { address: addr, constructorArguments: ctorArgs }), 2, 5000);
      console.log("Verified ✅");
    } catch (err) {
      console.log("Verify skipped/failed:", (err && err.message) || err);
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
