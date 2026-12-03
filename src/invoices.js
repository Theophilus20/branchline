import { Address, beginCell } from "@ton/core";
import { ASSETS, units } from "./engine.js";
export function invoiceSpec(v) {
  if (
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.id) ||
    !["TON", "USDT"].includes(v.asset) ||
    !v.label?.trim() ||
    v.label.length > 80 ||
    !Number.isSafeInteger(v.created) ||
    v.created < 1
  )
    throw Error("Invalid payment link.");
  const quantity = units(v.amount, v.asset === "TON" ? 9 : 6);
  if (
    quantity <= 0n ||
    quantity > 1000000n * 10n ** BigInt(v.asset === "TON" ? 9 : 6)
  )
    throw Error("Enter a positive amount up to one million.");
  if (Address.isFriendly(v.to) && Address.parseFriendly(v.to).isTestOnly)
    throw Error("Enter a TON mainnet address.");
  const to = Address.parse(v.to);
  if (to.workChain !== 0) throw Error("Use a basechain receiving wallet.");
  return {
    id: v.id,
    label: v.label.trim(),
    asset: v.asset,
    to: to.toString(),
    amount: String(v.amount),
    created: v.created,
  };
}
export const invoiceUrl = (v) =>
  location.origin +
  location.pathname +
  "#pay?" +
  new URLSearchParams(invoiceSpec(v));
export const fromLink = (h) =>
  invoiceSpec(
    Object.assign(Object.fromEntries(new URLSearchParams(h.split("?")[1])), {
      created: Number(new URLSearchParams(h.split("?")[1]).get("created")),
    }),
  );
export async function reference(v) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(invoiceSpec(v))),
  );
  return (
    "BL-" +
    Array.from(new Uint8Array(bytes).slice(0, 16), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("")
  );
}
const raw = (a) => Address.parse(a).toRawString();
export function sumPayments(v, memo, events) {
  let total = 0n;
  const credits = [],
    seen = new Set();
  for (const e of events) {
    if (e.in_progress || seen.has(e.event_id)) continue;
    seen.add(e.event_id);
    for (const action of e.actions || []) {
      const t = v.asset === "TON" ? action.TonTransfer : action.JettonTransfer;
      if (
        action.status !== "ok" ||
        !t ||
        t.comment !== memo ||
        t.recipient?.address !== raw(v.to)
      )
        continue;
      if (v.asset === "USDT" && t.jetton?.address !== raw(ASSETS.usdt))
        continue;
      total += BigInt(t.amount);
      credits.push({
        event: e.event_id,
        amount: String(t.amount),
        timestamp: e.timestamp,
      });
    }
  }
  return { total: String(total), credits };
}
export async function reconcile(v) {
  const r = await reference(v),
    events = [];
  let before;
  for (let page = 0; page < 50; page++) {
    const q = new URLSearchParams({
      limit: "100",
      start_date: String(Math.floor(v.created / 1000) - 120),
    });
    if (before) q.set("before_lt", before);
    const res = await fetch(
      "https://tonapi.io/v2/accounts/" + raw(v.to) + "/events?" + q,
      { signal: AbortSignal.timeout(12000) },
    );
    if (!res.ok)
      throw Error(
        "TON history is temporarily unavailable. Try checking again.",
      );
    const data = await res.json();
    events.push(...data.events);
    if (data.events.length < 100 || !data.next_from)
      return sumPayments(v, r, events);
    const next = String(data.next_from);
    if (next === before) break;
    before = next;
  }
  throw Error(
    "Wallet history exceeds the scan limit. Use a dedicated receiving wallet for new invoices.",
  );
}
export async function payInvoice(v, onSubmit) {
  const { ton, formattedTon } = await import("./wallet.js"),
    ui = await ton();
  if (!ui.account) {
    await ui.openModal();
    return false;
  }
  if (ui.account.chain !== "-239") throw Error("Switch to TON mainnet.");
  const state = await reconcile(v),
    amount = units(v.amount, v.asset === "TON" ? 9 : 6) - BigInt(state.total);
  if (amount <= 0n) throw Error("This request is already paid.");
  const sender = formattedTon(ui.account.address),
    memo = beginCell()
      .storeUint(0, 32)
      .storeStringTail(await reference(v))
      .endCell();
  let message = {
    address: v.to,
    amount: String(amount),
    payload: memo.toBoc().toString("base64"),
  };
  if (v.asset === "USDT") {
    const res = await fetch(
      "https://tonapi.io/v2/blockchain/accounts/" +
        raw(ASSETS.usdt) +
        "/methods/get_wallet_address?args=" +
        raw(sender),
    );
    if (!res.ok) throw Error("Unable to resolve the USD₮ wallet.");
    const jw = (await res.json()).decoded.jetton_wallet_address;
    const body = beginCell()
      .storeUint(0xf8a7ea5, 32)
      .storeUint(BigInt("0x" + v.id.replaceAll("-", "").slice(0, 14)), 64)
      .storeCoins(amount)
      .storeAddress(Address.parse(v.to))
      .storeAddress(Address.parse(sender))
      .storeBit(0)
      .storeCoins(1n)
      .storeBit(1)
      .storeRef(memo)
      .endCell();
    message = {
      address: Address.parse(jw).toString(),
      amount: "80000000",
      payload: body.toBoc().toString("base64"),
    };
  }
  await onSubmit();
  await ui.sendTransaction({
    network: "-239",
    from: ui.account.address,
    validUntil: Math.floor(Date.now() / 1000) + 180,
    messages: [message],
  });
  return true;
}

export function isCreatedHere(invoice, saved) {
  const expected = invoiceSpec(invoice);
  return (saved || []).some((row) =>
    Object.keys(expected).every((k) => row[k] === expected[k]),
  );
}
export const managementUrl = (v) => invoiceUrl(v).replace("#pay?", "#request?");
