import { Omniston } from "@ston-fi/omniston-sdk";
import { ASSETS, checkQuote, split } from "./engine.js";
let client;
export function useProtocolClient(value) {
  client = value;
}
export function omni() {
  return (client ??= new Omniston({ apiUrl: "wss://omni-ws.ston.fi" }));
}
export function once(stream, choose, ms = 18000) {
  return new Promise((resolve, reject) => {
    let sub;
    const finish = (fn, x) => {
      clearTimeout(timer);
      sub?.unsubscribe();
      fn(x);
    };
    const timer = setTimeout(
      () =>
        finish(
          reject,
          Error(
            "The network did not return a response in time. Retry when the route is available.",
          ),
        ),
      ms,
    );
    sub = stream.subscribe({
      next: (e) => {
        try {
          const v = choose(e);
          if (v) finish(resolve, v);
        } catch (err) {
          finish(reject, err);
        }
      },
      error: (e) =>
        finish(reject, Error(e?.message || "Protocol connection failed.")),
      complete: () =>
        finish(
          reject,
          Error("The protocol closed the request. Request a fresh quote."),
        ),
    });
  });
}
const WS_URL = "wss://omni-ws.ston.fi";
let openSocket = (url) => new WebSocket(url);
export function useQuoteSocket(factory) {
  openSocket = factory;
}
export function quote(plan) {
  const method = "stonfi.omni.v1beta8.QuoteRpc.Quote";
  const request = {
    id: 1,
    jsonrpc: "2.0",
    method,
    params: {
      input_asset: { base: { erc20: ASSETS.usdc } },
      output_asset: { ton: { jetton: ASSETS.usdt } },
      ...(plan.outputUnits
        ? { output_units: plan.outputUnits }
        : { input_units: plan.inputUnits }),
      settlement_params: [{ order: {} }],
    },
  };
  return new Promise((resolve, reject) => {
    const ws = openSocket(WS_URL);
    let done = false;
    function finish(fn, v) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (ws.readyState <= 1) ws.close();
      fn(v);
    }
    const timer = setTimeout(
      () =>
        finish(
          reject,
          Error(
            "No eligible live quote arrived. Try again or adjust the funding amount.",
          ),
        ),
      20000,
    );
    ws.addEventListener("open", () => ws.send(JSON.stringify(request)));
    ws.addEventListener("error", () =>
      finish(
        reject,
        Error(
          "Cannot reach the Omniston quote stream. Check your connection and retry.",
        ),
      ),
    );
    ws.addEventListener("close", () =>
      finish(reject, Error("Omniston closed the quote stream.")),
    );
    ws.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(event.data.toString());
        if (msg.error)
          throw Error(
            msg.error.message || "Omniston rejected the quote request.",
          );
        const q = msg.params?.result?.quote_updated;
        if (!q || msg.method !== method) return;
        const a = q.order;
        if (!a) return;
        const address = (chain, value) => ({ chain: { $case: chain, value } });
        const asset = (chain, kind, value) => ({
          chain: { $case: chain, value: { kind: { $case: kind, value } } },
        });
        const result = {
          quoteId: q.quote_id,
          rfqId: q.rfq_id,
          resolverName: q.resolver_name,
          resolverId: q.resolver_id,
          inputAsset: asset("base", "erc20", q.input_asset?.base?.erc20),
          outputAsset: asset("ton", "jetton", q.output_asset?.ton?.jetton),
          inputUnits: q.input_units,
          outputUnits: q.output_units,
          protocolFeeUnits: q.protocol_fee_units,
          integratorFeeUnits: q.integrator_fee_units,
          quoteTimestamp: Number(q.quote_timestamp),
          estimatedSettlementDuration: Number(q.estimated_settlement_duration),
          settlementData: {
            $case: "order",
            value: {
              tradeStartDeadline: Number(a.trade_start_deadline),
              htlcHashingFunction: a.htlc_hashing_function,
              srcProtocolContractAddress: address(
                "base",
                a.src_protocol_contract_address?.base,
              ),
              srcInitialResolverAddress: address(
                "base",
                a.src_initial_resolver_address?.base,
              ),
              resolverSendsUnits: a.resolver_sends_units,
            },
          },
        };
        if (plan.outputUnits && result.outputUnits !== plan.outputUnits)
          throw Error("The route does not fill this exact invoice amount.");
        finish(
          resolve,
          checkQuote(
            result,
            plan.outputUnits
              ? { ...plan, inputUnits: result.inputUnits }
              : plan,
          ),
        );
      } catch (e) {
        finish(reject, e);
      }
    });
  });
}
export async function provision(plan, amount, wallet) {
  const params = new URLSearchParams({
    token_a: ASSETS.usdt,
    token_b: ASSETS.ton,
    token_a_units: amount,
    token_b_units: "0",
    pool_address: ASSETS.pool,
    slippage_tolerance: String(plan.slippageBps / 10000),
    provision_type: "Arbitrary",
  });
  if (wallet) params.set("wallet_address", wallet);
  const res = await fetch(
    "https://api.ston.fi/v1/liquidity_provision/simulate?" + params,
    { method: "POST", signal: AbortSignal.timeout(15000) },
  );
  if (!res.ok)
    throw Error(
      "STON.fi could not price this deposit. Try a different amount or retry later.",
    );
  const s = await res.json();
  if (
    s.token_a !== ASSETS.usdt ||
    s.token_b !== ASSETS.ton ||
    s.token_a_units !== amount ||
    s.token_b_units !== "0" ||
    s.pool_address !== ASSETS.pool ||
    s.router?.address !== ASSETS.router ||
    s.router?.pton_master_address !== ASSETS.pton ||
    BigInt(s.min_lp_units) <= 0n
  )
    throw Error(
      "The returned liquidity plan differs from the approved pool or assets.",
    );
  if (
    BigInt(s.lp_account_token_a_balance) ||
    BigInt(s.lp_account_token_b_balance)
  )
    throw Error(
      "Recover the existing pending LP deposit on STON.fi before continuing.",
    );
  return s;
}
export async function simulate(plan) {
  const q = await quote(plan),
    allocation = split(q.outputUnits, plan.liquidityBps);
  if (BigInt(allocation.liquidity) === 0n || BigInt(allocation.reserve) === 0n)
    throw Error("Funding is too small to allocate to both branches.");
  const lp = await provision(plan, allocation.liquidity);
  return { quote: q, allocation, lp, observed: Date.now() };
}
