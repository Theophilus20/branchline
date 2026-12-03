import { sha256, concat, bytesToHex, stringToHex, keccak256 } from "viem";
import { reference } from "./invoices.js";
import { omni, once } from "./protocol.js";
import { verifyCredit } from "./evidence.js";
import { units, ASSETS } from "./engine.js";
export function derivedSecret(ref, quoteId, seed) {
  return sha256(
    concat([stringToHex(ref), stringToHex(quoteId), seed]),
    "bytes",
  );
}
export async function inspectProof(v, p) {
  if (
    !/^0x[0-9a-f]{64}$/i.test(p.seed) ||
    !/^0x[0-9a-f]{40}$/i.test(p.base) ||
    !/^([0-9a-f]{64})$/i.test(p.quoteId) ||
    v.asset !== "USDT"
  )
    throw Error("Invalid order receipt.");
  const order = await once(
    omni().orderTrack({
      quoteId: p.quoteId,
      traderAddress: { chain: { $case: "base", value: p.base } },
    }),
    (e) => e.$case === "order" && e.value,
  );
  const ex = order.executions.find((x) => x.index === 0);
  if (
    order.status !== "TRADE_STATUS_FULLY_FILLED" ||
    !ex?.outputPositionCompletionTxHash ||
    bytesToHex(ex.secretHash) !==
      keccak256(derivedSecret(await reference(v), p.quoteId, p.seed))
  )
    throw Error("The order does not prove payment for this invoice.");
  return verifyCredit(
    ex.outputPositionCompletionTxHash,
    ASSETS.usdt,
    v.to,
    String(units(v.amount)),
    ex.outputPositionAddress?.chain.value,
  );
}
