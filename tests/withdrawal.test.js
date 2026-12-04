import test from "node:test";
import assert from "node:assert/strict";
import { Address } from "@ton/ton";
import { DEX } from "@ston-fi/sdk";
import { withdrawalAmounts } from "../src/withdrawalMath.js";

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
