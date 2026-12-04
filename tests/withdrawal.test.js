import test from "node:test";
import assert from "node:assert/strict";
import { Address } from "@ton/ton";
import { DEX } from "@ston-fi/sdk";
import { withdrawalAmounts, withdrawalPayouts } from "../src/withdrawalMath.js";

const address = (digit) => Address.parseRaw("0:" + digit.repeat(64));
const usdt = address("1"), pton = address("2");
const pool = {
  totalSupplyLP: 1000n,
  reserve0: 2000000n,
  reserve1: 3000000000n,
  token0WalletAddress: usdt,
  token1WalletAddress: pton,
};

test("withdrawal estimate follows verified pool token order and LP share", () => {
  assert.deepEqual(withdrawalAmounts(100n, 50, pool, usdt, pton), {
    burn: "50", usdtEstimate: "100000", ptonEstimate: "150000000",
  });
  assert.deepEqual(withdrawalAmounts(100n, 100, {
    ...pool, reserve0: pool.reserve1, reserve1: pool.reserve0,
    token0WalletAddress: pton, token1WalletAddress: usdt,
  }, usdt, pton), {
    burn: "100", usdtEstimate: "200000", ptonEstimate: "300000000",
  });
  assert.throws(() => withdrawalAmounts(100n, 100, pool, usdt, address("3")), /Pool assets differ/);
  assert.throws(() => withdrawalAmounts(1n, 25, pool, usdt, pton), /too small/);
});

test("official STON.fi pool constructs an LP burn for the selected amount", async () => {
  const burn = await DEX.v2_2.Pool.CPI.create(address("3")).createBurnBody({
    amount: 123n, queryId: 7n,
  });
  const slice = burn.beginParse();
  assert.equal(slice.loadUint(32), 0x595f07bc);
  assert.equal(slice.loadUintBig(64), 7n);
  assert.equal(slice.loadCoins(), 123n);
});

test("withdrawal receipt requires both payouts and excludes TON gas refunds", () => {
  const wallets = {
    owner: "owner", router: "router", recipientJetton: "usdt-recipient",
    routerJetton: "usdt-router", routerPton: "pton-router",
  };
  const message = (account, source, fields, children = []) => ({
    transaction: { account: { address: account }, success: true,
      in_msg: { source: { address: source }, ...fields } },
    children,
  });
  const usd = message(wallets.recipientJetton, wallets.routerJetton, {
    op_code: "0x178d4519", decoded_body: { amount: "1001" },
  });
  const ton = message(wallets.owner, wallets.routerPton, { value: "2000" });
  const unwrap = message(wallets.routerPton, wallets.router, {
    op_code: "0x0f8a7ea5", decoded_body: { destination: wallets.owner, amount: "2000" },
  }, [ton]);
  assert.deepEqual(withdrawalPayouts([usd, unwrap, ton], wallets), {
    usdtReceived: "1001", tonReceived: "2000",
  });
  assert.equal(withdrawalPayouts([usd, ton], wallets), null);
  ton.transaction.in_msg.value = "100";
  assert.equal(withdrawalPayouts([usd, unwrap, ton], wallets), null);
});
