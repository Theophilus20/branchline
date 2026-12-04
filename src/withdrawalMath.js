export function withdrawalAmounts(balance, percent, pool, usdtWallet, ptonWallet) {
  if (![25, 50, 100].includes(percent)) throw Error("Choose 25%, 50% or 100%.");
  const supply = BigInt(pool.totalSupplyLP);
  const held = BigInt(balance);
  if (supply <= 0n || held <= 0n) throw Error("No active liquidity position was found.");
  const burn = held * BigInt(percent) / 100n;
  if (burn <= 0n) throw Error("This position is too small for a partial withdrawal.");
  const a = pool.token0WalletAddress.toRawString();
  const b = pool.token1WalletAddress.toRawString();
  const u = usdtWallet.toRawString();
  const p = ptonWallet.toRawString();
  if (!((a === u && b === p) || (a === p && b === u)))
    throw Error("Pool assets differ from the expected USD₮ and TON pair.");
  const usdtReserve = a === u ? BigInt(pool.reserve0) : BigInt(pool.reserve1);
  const ptonReserve = a === p ? BigInt(pool.reserve0) : BigInt(pool.reserve1);
  return {
    burn: String(burn),
    usdtEstimate: String(burn * usdtReserve / supply),
    ptonEstimate: String(burn * ptonReserve / supply),
  };
}
