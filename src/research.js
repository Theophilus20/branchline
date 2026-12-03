export const marketApi = "https://api.geckoterminal.com/api/v2";
const validAddr = (v) =>
  typeof v === "string" &&
  /^(?:[A-Za-z0-9_-]{48}|(?:0|-1):[a-fA-F0-9]{64})$/.test(v);
export async function readJson(url, signal) {
  const r = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
  });
  if (!r.ok)
    throw Error(
      r.status === 429
        ? "Source rate limit reached. Please retry shortly."
        : "Source unavailable (HTTP " + r.status + ").",
    );
  return r.json();
}
export function poolFrom(row) {
  const a = row?.attributes,
    rels = row?.relationships,
    base = rels?.base_token?.data?.id?.replace(/^ton_/, "");
  if (!a || !validAddr(a.address) || !validAddr(base)) return null;
  return {
    pair: a.name,
    exchange: rels.dex?.data?.id,
    pool: a.address,
    token: base,
    created: a.pool_created_at || null,
    liquidity: a.reserve_in_usd ?? null,
    volume: a.volume_usd?.h24 ?? null,
    price: a.base_token_price_usd ?? null,
    change: a.price_change_percentage?.h24 ?? null,
    buys: a.transactions?.h24?.buys ?? null,
    sells: a.transactions?.h24?.sells ?? null,
  };
}
export function sourceList(pool) {
  const ston = /^stonfi(?:-|$)/i.test(pool.exchange);
  return [
    {
      name: "Market activity",
      source: "GeckoTerminal",
      url: marketApi + "/networks/ton/pools/" + pool.pool,
      async parse(x) {
        const m = poolFrom(x.data);
        if (!m || m.pool !== pool.pool || m.token !== pool.token)
          throw Error("Pool identity could not be confirmed.");
        return {
          priceUSD: m.price,
          liquidityUSD: m.liquidity,
          volume24hUSD: m.volume,
          change24hPercent: m.change,
          buys24h: m.buys,
          sells24h: m.sells,
          poolCreated: m.created,
        };
      },
    },
    {
      name: "Token contract",
      source: "TonAPI",
      url: "https://tonapi.io/v2/jettons/" + pool.token,
      async parse(x) {
        if (!x.metadata?.address) throw Error("Contract details missing.");
        return {
          totalSupplyRaw: x.total_supply ?? null,
          name: x.metadata.name,
          symbol: x.metadata.symbol,
          contract: x.metadata.address,
          holders: x.holders_count ?? null,
          mintable: x.mintable ?? null,
          verification: x.verification ?? null,
        };
      },
    },
    {
      name: "Protocol registry",
      source: "STON.fi",
      url: ston ? "https://api.ston.fi/v1/pools/" + pool.pool : null,
      async parse(x) {
        if (!x.pool?.address || x.pool.address !== pool.pool)
          throw Error("Pool address could not be confirmed.");
        return {
          pool: x.pool.address,
          router: x.pool.router_address ?? null,
          deprecated: x.pool.deprecated ?? null,
          lpFee: x.pool.lp_fee ?? null,
        };
      },
    },
    {
      name: "Holder distribution",
      source: "TonAPI",
      url: "https://tonapi.io/v2/jettons/" + pool.token + "/holders?limit=10",
      async parse(x) {
        if (
          !Array.isArray(x.addresses) ||
          !x.addresses.length ||
          x.addresses.some((h) => !/^\d+$/.test(h.balance))
        )
          throw Error("Holder balances unavailable.");
        return {
          sampleAccounts: x.addresses.length,
          sampleBalanceRaw: x.addresses
            .reduce((n, h) => n + BigInt(h.balance), 0n)
            .toString(),
        };
      },
    },
  ];
}

export function holdingNotes(checks, now = Date.now()) {
  const [market, jetton, registry, distribution] = checks.map((c) => c.facts || {});
  const { concentration, age } = evidenceSummary(checks, now);
  const notes = [];
  if (jetton?.verification === "blacklist")
    notes.push("TonAPI flags this token on its blacklist. Verify the contract address before interacting.");
  if (registry?.deprecated === true)
    notes.push("STON.fi marks this pool as deprecated. Compare other pools for the same token.");
  if (measured(market?.liquidityUSD) === 0)
    notes.push("GeckoTerminal reports zero USD liquidity for this pool.");
  if (jetton?.mintable === true)
    notes.push("TonAPI reports that additional supply can be minted. Review who controls minting before assessing dilution.");
  if (checks.some((c) => c.status === "Unavailable"))
    notes.push("At least one source could not be verified. Review the missing checks below.");
  if (concentration !== null)
    notes.push(
      "The " + distribution.sampleAccounts +
        " returned holder accounts represent " + concentration.toFixed(2) +
        "% of reported supply. Exchanges and pools may represent many users.",
    );
  if (age !== null && age < 7)
    notes.push("This pool was created less than seven days ago. Check for older pools before drawing conclusions about the token.");
  return notes;
}

function measured(value) {
  return typeof value === "number" || (typeof value === "string" && value.trim())
    ? Number.isFinite(Number(value)) ? Number(value) : null
    : null;
}

export function evidenceSummary(checks, now = Date.now()) {
  const [market = {}, contract = {}, registry = {}, holders = {}] =
    checks.map((check) => check.facts || {});
  const liquidity = measured(market.liquidityUSD);
  const volume = measured(market.volume24hUSD);
  const buys = measured(market.buys24h);
  const sells = measured(market.sells24h);
  const trades = buys >= 0 && sells >= 0 && buys !== null && sells !== null
    ? buys + sells
    : null;
  const age = Math.floor((now - Date.parse(market.poolCreated)) / 86400000);
  const supply = /^[0-9]+$/.test(contract.totalSupplyRaw) ? BigInt(contract.totalSupplyRaw) : 0n;
  const sampled = /^[0-9]+$/.test(holders.sampleBalanceRaw) ? BigInt(holders.sampleBalanceRaw) : null;
  const concentration = supply && sampled !== null && sampled <= supply
    ? Number(sampled * 10000n / supply) / 100
    : null;
  const dimensions = [
    { name: "Trading activity", measured: liquidity >= 0 && volume >= 0 && liquidity !== null && volume !== null && trades !== null },
    { name: "Token contract", measured: Boolean(contract.contract) && typeof contract.mintable === "boolean" },
    { name: "Holder concentration", measured: concentration !== null },
  ];
  if (checks[2]?.url)
    dimensions.push({ name: "STON.fi registry", measured: Boolean(registry.pool) && typeof registry.deprecated === "boolean" });
  const verified = dimensions.filter((dimension) => dimension.measured).length;
  const complete = checks.length > 0 && checks.every((check) => check.status !== "Checking");
  return {
    verified,
    dimensions,
    complete,
    trades,
    buyShare: trades > 0 ? (buys / trades) * 100 : null,
    buys,
    sells,
    turnover: liquidity > 0 && volume !== null && volume >= 0 ? volume / liquidity : null,
    concentration,
    age: Number.isFinite(age) && age >= 0 ? age : null,
  };
}
