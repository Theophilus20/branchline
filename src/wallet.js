import { verifyCredit, tonApi } from "./evidence.js";
import { tonReadAdapter } from "./tonRpc.js";
import { watchRun } from "./runtime.js";
import { validatePayload } from "./payload.js";
import { ASSETS, checkQuote, split, display } from "./engine";
import { omni, once, provision } from "./protocol";
import { get, put, saveEvent } from "./store";
import { Address, Cell } from "@ton/core";
import {
  keccak256,
  hexToBytes,
  bytesToHex,
  parseSignature,
  signatureToCompactSignature,
  serializeCompactSignature,
  encodeAbiParameters,
  encodeFunctionData,
  erc20Abi,
  recoverTypedDataAddress,
} from "viem";
let tonUI;
export const short = (a) =>
  a ? a.slice(0, 7) + "…" + a.slice(-5) : "Disconnected";
export function formattedTon(a) {
  return Address.parse(a).toString({ bounceable: true });
}
export async function ton() {
  if (!tonUI) {
    const { TonConnectUI } = await import("@tonconnect/ui");
    tonUI = new TonConnectUI({
      manifestUrl:
        import.meta.env.VITE_TON_MANIFEST_URL ||
        location.origin + "/tonconnect-manifest.json",
    });
    await tonUI.connectionRestored;
  }
  return tonUI;
}
export {chooseBase as connectBase, disconnectBase} from "./baseProvider.js";
import {activeBase, requireOrderSigning} from "./baseProvider.js";
const addr = (chain, value) => ({ chain: { $case: chain, value } });
const eq = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  a.toLowerCase() === b.toLowerCase();
const alive = (r) => {
  if (Date.now() >= r.deadline)
    throw Error(
      "Workflow deadline reached. Start a fresh plan or review the settled step in Activity.",
    );
};
async function identities(r) {
  const p = await activeBase(),
    [account] = await p.request({ method: "eth_accounts" });
  if (
    !eq(account, r.base) ||
    Number(await p.request({ method: "eth_chainId" })) !== 8453
  )
    throw Error("Reconnect the original Base wallet on Base mainnet.");
  if (r.kind === "invoice") return p;
  const t = await ton();
  if (
    t.account?.chain !== "-239" ||
    !t.account ||
    formattedTon(t.account.address) !== r.ton
  )
    throw Error("Connect the original TON mainnet wallet for this workflow.");
  return p;
}
async function tokenRead(p, name, args) {
  const data = encodeFunctionData({ abi: erc20Abi, functionName: name, args });
  return BigInt(
    await p.request({
      method: "eth_call",
      params: [{ to: ASSETS.usdc, data }, "latest"],
    }),
  );
}
export async function prepare(r) {
  const p = await identities(r);
  alive(r);
  checkQuote(r.sim.quote, r.plan);
  if (
    (await p.request({ method: "eth_getCode", params: [r.base, "latest"] })) !==
    "0x"
  )
    throw Error(
      "This release supports standard Base EOA wallets for order signing.",
    );
  if ((await tokenRead(p, "balanceOf", [r.base])) < BigInt(r.plan.inputUnits))
    throw Error("Insufficient USDC on Base.");
  const v = await tokenRead(p, "allowance", [r.base, ASSETS.spender]);
  return saveEvent(
    r,
    v < BigInt(r.plan.inputUnits) ? "Allowance needed" : "Ready to sign",
    "Wallet balances and spending allowance checked.",
  );
}
export async function approve(r) {
  const p = await identities(r);
  alive(r);
  const data = encodeFunctionData({
    abi: erc20Abi,
    functionName: "approve",
    args: [ASSETS.spender, BigInt(r.plan.inputUnits)],
  });
  const tx = { from: r.base, to: ASSETS.usdc, data, value: "0x0" };
  await p.request({ method: "eth_call", params: [tx, "latest"] });
  let pending = await saveEvent(
    r,
    "Allowance pending",
    "Requested an exact USDC allowance in the Base wallet.",
  );
  try {
    const hash = await p.request({
      method: "eth_sendTransaction",
      params: [tx],
    });
    return saveEvent(
      pending,
      "Allowance pending",
      "Approval submitted. Waiting for the allowance to be visible.",
      { approvalHash: hash },
    );
  } catch (e) {
    if (e.code === 4001)
      await saveEvent(
        pending,
        "Allowance needed",
        "The allowance request was declined.",
      );
    throw e;
  }
}
export async function sign(r) {
  const p = await identities(r);
  requireOrderSigning(p);
  alive(r);
  const q = checkQuote(r.sim.quote, r.plan);
  if (
    (await tokenRead(p, "allowance", [r.base, ASSETS.spender])) <
    BigInt(q.inputUnits)
  )
    throw Error("USDC allowance is still pending.");
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const secret =
    r.kind === "invoice"
      ? (await import("./invoice-order.js")).derivedSecret(
          r.invoiceRef,
          q.quoteId,
          bytesToHex(seed),
        )
      : seed;
  if (
    q.settlementData.value.htlcHashingFunction !== "HASHING_FUNCTION_KECCAK256"
  )
    throw Error("Unsupported hash algorithm.");
  const hash = hexToBytes(keccak256(secret)),
    owner = addr("base", r.base);
  const payload = await omni().evmBuildOrderPayload({
    quoteId: q.quoteId,
    ownerSrcAddress: owner,
    traderDstAddress: addr("ton", r.ton),
    htlcSecrets: {
      secretMode: { $case: "provided", value: { hashes: [hash] } },
    },
  });
  const typed = validatePayload(payload, q, r.base, r.ton, hash);
  checkQuote(q, r.plan);
  alive(r);
  if (
    Number((BigInt(typed.message.makerTraits) >> 80n) & ((1n << 40n) - 1n)) *
      1000 >
    r.deadline
  )
    throw Error(
      "Order expiry exceeds the workflow deadline. Refresh the plan with a longer deadline.",
    );
  let sig;
  try {
    sig = await p.request({
      method: "eth_signTypedData_v4",
      params: [r.base, JSON.stringify(typed)],
    });
  } catch (e) {
    if (/request filter settings|method not supported|unsupported method|unauthorized method/i.test(e?.message || ""))
      throw Error("This Base wallet connection cannot sign the swap order. Reconnect your Base wallet and try again.");
    throw e;
  }
  if (!eq(await recoverTypedDataAddress({ ...typed, signature: sig }), r.base))
    throw Error("Signature did not match the approved wallet.");
  checkQuote(q, r.plan);
  alive(r);
  await identities(r);
  const fields = typed.types.Order,
    encodedOrder = hexToBytes(
      encodeAbiParameters(
        fields,
        fields.map((f) => typed.message[f.name]),
      ),
    );
  const signature = hexToBytes(
    serializeCompactSignature(signatureToCompactSignature(parseSignature(sig))),
  );
  const registration = {
    quoteId: q.quoteId,
    ownerSrcAddress: owner,
    signedOrder: {
      order: {
        $case: "evmV1",
        value: {
          encodedOrder,
          signature,
          orderExtension: payload.orderExtension,
        },
      },
    },
    serializedOrderDetails: payload.serializedOrderDetails,
  };
  await put("secrets", r.id, {
    secret,
    registration,
    ...(r.kind === "invoice" ? { seed: bytesToHex(seed) } : {}),
  });
  const waiting = await saveEvent(
    r,
    "Registering order",
    "Signed order checkpointed before registration.",
    { quoteId: q.quoteId },
  );
  return register(waiting);
}
export async function register(r) {
  const saved = await get("secrets", r.id);
  if (!saved?.registration)
    throw Error("The signed order is unavailable in this browser.");
  if (
    Date.now() > r.deadline ||
    Date.now() / 1000 > r.sim.quote.settlementData.value.tradeStartDeadline
  )
    return saveEvent(
      r,
      "Review settlement",
      "Registration window expired. Check the original order for settlement.",
    );
  await watchRun(r).catch(() => {});
  await omni().orderRegisterSignedOrder(saved.registration);
  return saveEvent(r, "Settling", "Omniston registered the signed order.");
}
export async function track(r) {
  const order = await once(
    omni().orderTrack({
      quoteId: r.quoteId,
      traderAddress: addr("base", r.base),
    }),
    (e) => e.$case === "order" && e.value,
  );
  const ex = order.executions.find((x) => x.index === 0);
  if (
    order.status === "TRADE_STATUS_FULLY_FILLED" &&
    ex?.outputPositionCompletionTxHash
  ) {
    const evidence = await verifyCredit(
      ex.outputPositionCompletionTxHash,
      ASSETS.usdt,
      r.ton,
      r.sim.quote.outputUnits,
      ex.outputPositionAddress?.chain.value,
    );
    return saveEvent(
      r,
      r.kind === "invoice" ? "Paid" : "Swap verified",
      "TON trace confirms USD₮ in the destination wallet.",
      { evidence, allocation: split(evidence.units, r.plan.liquidityBps) },
    );
  }
  const ready = [
    "EXECUTION_PHASE_READY_FOR_PRIVATE_COMPLETION",
    "EXECUTION_PHASE_READY_FOR_PUBLIC_COMPLETION",
  ];
  if (
    ex &&
    ready.includes(ex.inputPositionPhase) &&
    ready.includes(ex.outputPositionPhase)
  ) {
    if (
      ex.inputUnits !== r.plan.inputUnits ||
      BigInt(ex.outputUnits) < BigInt(r.sim.quote.outputUnits) ||
      !ex.outputPositionCreationTxHash
    )
      throw Error("Waiting for a matching funded destination position.");
    const saved = await get("secrets", r.id);
    const secret = saved?.secret ?? saved;
    if (!secret || bytesToHex(ex.secretHash || []) !== keccak256(secret))
      throw Error("Order recovery secret does not match this browser.");
    await omni().orderDiscloseHtlcSecret({
      quoteId: r.quoteId,
      executionIndex: ex.index,
      secret,
    });
    return saveEvent(
      r,
      "Settling",
      "Both execution positions are ready. Disclosure delivered.",
    );
  }
  return saveEvent(
    r,
    ["TRADE_STATUS_CANCELLED", "TRADE_STATUS_FAILED"].includes(order.status)
      ? "Review settlement"
      : "Settling",
    "Omniston reports " +
      order.status.replace("TRADE_STATUS_", "").toLowerCase() +
      ".",
  );
}
export async function prepareLP(r) {
  alive(r);
  const t = await ton();
  if (
    !t.account ||
    t.account.chain !== "-239" ||
    formattedTon(t.account.address) !== r.ton
  )
    throw Error("Reconnect the receiving TON wallet.");
  const s = await provision(r.plan, r.allocation.liquidity, r.ton);
  const [{ DEX }, { TonClient }] = await Promise.all([
    import("@ston-fi/sdk"),
    import("@ton/ton"),
  ]);
  const client = new TonClient({
    endpoint: "https://toncenter.com/api/v2/jsonRPC",
    httpAdapter: tonReadAdapter,
  });
  const router = client.open(DEX.v2_2.Router.CPI.create(ASSETS.router));
  const queryId = String(
    BigInt("0x" + crypto.randomUUID().replaceAll("-", "").slice(0, 12)),
  );
  const validUntil = Math.min(
    Math.floor(r.deadline / 1000),
    Math.floor(Date.now() / 1000) + 90,
  );
  const tx = await router.getSingleSideProvideLiquidityJettonTxParams({
    userWalletAddress: r.ton,
    receiverAddress: r.ton,
    refundAddress: r.ton,
    otherTokenAddress: ASSETS.pton,
    sendTokenAddress: ASSETS.usdt,
    sendAmount: r.allocation.liquidity,
    minLpOut: s.min_lp_units,
    deadline: validUntil,
    queryId: BigInt(queryId),
  });
  const balance = await client.getBalance(Address.parse(r.ton));
  if (balance < BigInt(tx.value) + 20000000n)
    throw Error(
      "The receiving wallet needs more TON for the liquidity message and network fees.",
    );
  return saveEvent(
    r,
    "Review deposit",
    "Fresh STON.fi deposit bounds prepared.",
    {
      lpRequest: {
        queryId,
        validUntil,
        min: s.min_lp_units,
        gas: String(tx.value),
        message: {
          address: tx.to.toString(),
          amount: String(tx.value),
          payload: tx.body.toBoc().toString("base64"),
        },
      },
    },
  );
}
export async function sendLP(r) {
  alive(r);
  const t = await ton();
  if (t.account?.chain !== "-239" || formattedTon(t.account.address) !== r.ton)
    throw Error("Reconnect the original TON wallet.");
  if (Date.now() / 1000 + 5 > r.lpRequest.validUntil)
    throw Error("The deposit estimate expired. Refresh it before signing.");
  const pending = await saveEvent(
    r,
    "Deposit pending",
    "Wallet request opened. Reconcile the message before retrying.",
  );
  try {
    const result = await t.sendTransaction({
      validUntil: r.lpRequest.validUntil,
      network: "-239",
      from: t.account.address,
      messages: [r.lpRequest.message],
    });
    const messageHash = Cell.fromBase64(result.boc).hash().toString("hex");
    return saveEvent(
      pending,
      "Deposit pending",
      "Wallet returned a signed message.",
      { messageHash },
    );
  } catch (e) {
    if (/user rejects|user rejected|declined/i.test(e.message))
      await saveEvent(
        pending,
        "Swap verified",
        "Deposit declined. The confirmed swap is preserved.",
      );
    throw e;
  }
}
export async function verifyLP(r, hash) {
  let reference = hash;
  if (!reference && r.messageHash) {
    const transaction = await tonApi(
      "blockchain/messages/" + r.messageHash + "/transaction",
    );
    reference = transaction.hash;
  }
  const evidence = await verifyCredit(
    reference || "",
    ASSETS.pool,
    r.ton,
    r.lpRequest.min,
    ASSETS.pool,
    {
      asset: ASSETS.usdt,
      router: ASSETS.router,
      units: r.allocation.liquidity,
      queryId: r.lpRequest.queryId,
    },
  );
  return saveEvent(
    r,
    "Completed",
    "Verified the LP mint. The reserve remained in the receiving wallet.",
    { lpEvidence: evidence },
  );
}
