import { Address } from "@ton/core";
export const tonApi = async (path) => {
  const res = await fetch("https://tonapi.io/v2/" + path, {
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok)
    throw Error("TON evidence is not available yet. Refresh settlement later.");
  return res.json();
};
const raw = (a) => Address.parse(a).toRawString();
const flat = (t) => [t, ...(t.children || []).flatMap(flat)];
export async function verifyCredit(
  hash,
  master,
  owner,
  minimum,
  position,
  deposit,
) {
  if (!/^[0-9a-f]{64}$/i.test(hash))
    throw Error("Invalid TON evidence reference.");
  const [trace, derived] = await Promise.all([
    tonApi("traces/" + hash),
    tonApi(
      "blockchain/accounts/" +
        raw(master) +
        "/methods/get_wallet_address?args=" +
        raw(owner),
    ),
  ]);
  const wallet = raw(derived.decoded.jetton_wallet_address);
  const all = flat(trace);
  if (
    all.some((n) => n.emulated) ||
    !all.some(
      (n) => n.transaction.hash === hash || n.transaction.in_msg?.hash === hash,
    ) ||
    (position &&
      !all.some((n) => n.transaction.account.address === raw(position)))
  )
    throw Error(
      "Trace is pending or does not contain the expected settlement.",
    );
  if (deposit) {
    const inputWallet = await tonApi(
      "blockchain/accounts/" +
        raw(deposit.asset) +
        "/methods/get_wallet_address?args=" +
        raw(owner),
    );
    const source = raw(inputWallet.decoded.jetton_wallet_address);
    const approved = all.some(
      ({ transaction: t }) =>
        t.account.address === source &&
        t.success &&
        !t.aborted &&
        t.in_msg?.op_code === "0x0f8a7ea5" &&
        String(t.in_msg.decoded_body?.query_id) === deposit.queryId &&
        String(t.in_msg.decoded_body?.amount) === deposit.units &&
        t.in_msg.decoded_body?.destination === raw(deposit.router),
    );
    if (!approved)
      throw Error("Waiting for the approved USD₮ deposit leg in this trace.");
  }
  const credit = all
    .map((n) => n.transaction)
    .find(
      (t) =>
        t.success &&
        !t.aborted &&
        t.account.address === wallet &&
        t.in_msg?.op_code === "0x178d4519" &&
        BigInt(t.in_msg.decoded_body?.amount || 0) >= BigInt(minimum),
    );
  if (!credit)
    throw Error(
      "Waiting for the verified token credit in the receiving wallet.",
    );
  return {
    hash: credit.hash,
    trace: hash,
    master,
    recipient: owner,
    units: String(credit.in_msg.decoded_body.amount),
    at: Date.now(),
  };
}
