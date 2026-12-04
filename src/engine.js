export const ASSETS = Object.freeze({
  usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  usdt: "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs",
  ton: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c",
  pool: "EQCGScrZe1xbyWqWDvdI6mzP-GAcAWFv6ZXuaJOuSqemxku4",
  router: "EQCS4UEa5UaJLzOyyKieqQOQ2P9M-7kXpkO5HnP3Bv250cN3",
  pton: "EQBnGWMCf3-FZZq1W4IWcWiGAc3PHuZ0_H-7sad2oY00o83S",
  spender: "0xe7405fAcDEDB2512e91F2886BDff13231343aF5E",
});
export const defaults = {
  name: "Treasury allocation",
  amount: "100",
  liquidity: "70",
  slippage: "0.5",
  deadline: "20",
  fee: "1",
};
export function withFundingAmount(plan, amount) {
  const next = { ...plan, amount };
  if (/^\d+(?:\.\d+)?$/.test(amount) && Number(amount) > 0 &&
      Number(plan.fee) > Number(amount)) next.fee = amount;
  return next;
}
export function units(value, precision = 6) {
  if (!/^\d{1,15}(\.\d+)?$/.test(String(value)))
    throw Error("Enter a positive decimal amount.");
  const [a, b = ""] = String(value).split(".");
  if (b.length > precision)
    throw Error("Too many decimal places for this asset.");
  return (
    BigInt(a) * 10n ** BigInt(precision) +
    BigInt(b.padEnd(precision, "0") || "0")
  );
}
export function display(value, precision = 6) {
  const n = BigInt(value),
    scale = 10n ** BigInt(precision);
  return (
    (n / scale).toLocaleString("en-US") +
    (n % scale
      ? "." + (n % scale).toString().padStart(precision, "0").replace(/0+$/, "")
      : "")
  );
}
export function split(value, bps) {
  const lp = (BigInt(value) * BigInt(bps)) / 10000n;
  return { liquidity: lp.toString(), reserve: (BigInt(value) - lp).toString() };
}
export function sourceFor(p) {
  return `workflow "${p.name}" {
  fund ${p.amount} USDC on Base;
  swap via Omniston into TON.USDT;
  provide ${p.liquidity}% to STON.TON_USDT;
  reserve remainder in wallet;
  slippage ${p.slippage}%;
  fee_limit ${p.fee} USDT;
  deadline ${p.deadline} min;
  verify settlement;
}`;
}
export function compile(source) {
  const lines = source
    .trim()
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter((x) => x && !x.startsWith("//"));
  const grammar = [
    /^workflow "([^"\\<>\x00-\x1f]{1,60})" \{$/,
    /^fund ([\d.]+) USDC on Base;$/,
    /^swap via Omniston into TON\.USDT;$/,
    /^provide ([\d.]+)% to STON\.TON_USDT;$/,
    /^reserve remainder in wallet;$/,
    /^slippage ([\d.]+)%;$/,
    /^fee_limit ([\d.]+) USDT;$/,
    /^deadline (\d+) min;$/,
    /^verify settlement;$/,
    /^\}$/,
  ];
  if (lines.length !== grammar.length)
    throw Error(
      "The workflow requires one source, swap, provision, reserve, policy and verification block.",
    );
  const tokens = grammar.map((p, i) => {
    const m = p.exec(lines[i]);
    if (!m)
      throw Error(
        "Statement " +
          (i + 1) +
          " is invalid or unsupported: " +
          lines[i].slice(0, 60),
      );
    return m[1];
  });
  const p = {
    name: tokens[0],
    amount: tokens[1],
    liquidity: tokens[3],
    slippage: tokens[5],
    fee: tokens[6],
    deadline: tokens[7],
  };
  const amount = units(p.amount),
    bps = Number(units(p.liquidity, 2)),
    slippage = Number(units(p.slippage, 2));
  if (!amount || amount > 1000000000000n)
    throw Error("Funding must be above zero and at most 1,000,000 USDC.");
  if (bps < 1 || bps > 9999)
    throw Error("Both allocations need a positive share.");
  if (!slippage || slippage > 500)
    throw Error("Slippage must be between 0.01% and 5%.");
  if (+p.deadline < 1 || +p.deadline > 60)
    throw Error("Choose a deadline between 1 and 60 minutes.");
  const fee = units(p.fee);
  if (fee > amount) throw Error("Fee limit exceeds the funding amount.");
  return {
    version: 1,
    program: p,
    inputUnits: String(amount),
    liquidityBps: bps,
    slippageBps: slippage,
    feeLimitUnits: String(fee),
    nodes: [
      {
        id: "source",
        op: "FUND",
        asset: ASSETS.usdc,
        chain: 8453,
        depends: [],
      },
      {
        id: "swap",
        op: "SWAP",
        protocol: "Omniston",
        output: ASSETS.usdt,
        depends: ["source"],
      },
      {
        id: "split",
        op: "SPLIT",
        weights: [bps, 10000 - bps],
        depends: ["swap"],
      },
      {
        id: "liquidity",
        op: "PROVIDE_LP",
        pool: ASSETS.pool,
        depends: ["split"],
      },
      { id: "reserve", op: "RESERVE", asset: ASSETS.usdt, depends: ["split"] },
      { id: "verify", op: "VERIFY", depends: ["liquidity", "reserve"] },
    ],
  };
}
export function checkQuote(q, plan, now = Date.now()) {
  const a = q.inputAsset?.chain,
    b = q.outputAsset?.chain,
    d = q.settlementData;
  if (
    a?.$case !== "base" ||
    a.value.kind.$case !== "erc20" ||
    a.value.kind.value.toLowerCase() !== ASSETS.usdc.toLowerCase() ||
    b?.$case !== "ton" ||
    b.value.kind.$case !== "jetton" ||
    b.value.kind.value !== ASSETS.usdt ||
    d?.$case !== "order"
  )
    throw Error(
      "Quote assets or settlement method do not match this workflow.",
    );
  if (q.inputUnits !== plan.inputUnits || BigInt(q.outputUnits) <= 0n)
    throw Error("Quote amount does not match the program.");
  if (
    q.quoteTimestamp * 1000 < now - 90000 ||
    q.quoteTimestamp * 1000 > now + 15000 ||
    d.value.tradeStartDeadline * 1000 <= now + 3000
  )
    throw Error("Quote expired. Select Refresh quote to continue.");
  if (
    BigInt(q.protocolFeeUnits || 0) + BigInt(q.integratorFeeUnits || 0) >
    BigInt(plan.feeLimitUnits)
  )
    throw Error("The quoted protocol fee exceeds your limit.");
  if (
    d.value.srcProtocolContractAddress?.chain?.value?.toLowerCase() !==
    ASSETS.spender.toLowerCase()
  )
    throw Error("Unrecognized Base settlement contract.");
  return q;
}
export async function digest(obj) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(obj)),
  );
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
