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

export function withdrawalPayouts(poolNodes, { owner, router, recipientJetton, routerJetton, routerPton }) {
  const succeeded = (tx) => tx.success && !tx.aborted && !tx.in_msg?.bounced;
  const payouts = poolNodes.map(({ transaction }) => transaction);
  const usd = payouts.find((tx) => succeeded(tx) &&
    tx.account.address === recipientJetton &&
    tx.in_msg?.source?.address === routerJetton &&
    tx.in_msg.op_code === "0x178d4519" &&
    BigInt(tx.in_msg.decoded_body?.amount || 0) > 0n);
  const unwrap = poolNodes.find(({ transaction: tx }) => succeeded(tx) &&
    tx.account.address === routerPton &&
    tx.in_msg?.source?.address === router &&
    tx.in_msg.op_code === "0x0f8a7ea5" &&
    tx.in_msg.decoded_body?.destination === owner &&
    BigInt(tx.in_msg.decoded_body?.amount || 0) > 0n);
  const native = unwrap?.children?.map(({ transaction }) => transaction).find((tx) =>
    succeeded(tx) && tx.account.address === owner &&
    tx.in_msg?.source?.address === routerPton &&
    BigInt(tx.in_msg.value || 0) >= BigInt(unwrap.transaction.in_msg.decoded_body.amount));
  return usd && native ? {
    usdtReceived: String(usd.in_msg.decoded_body.amount),
    tonReceived: String(native.in_msg.value),
  } : null;
}
