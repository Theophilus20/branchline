import { Address } from "@ton/core";
import { Buffer } from "buffer";
import { bytesToHex, keccak256 } from "viem";
import { ASSETS } from "./engine.js";
const eq = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  a.toLowerCase() === b.toLowerCase();
function binField(n, v) {
  const vi = (x) => {
    const a = [];
    do {
      a.push((x & 127) | (x > 127 ? 128 : 0));
      x >>>= 7;
    } while (x);
    return a;
  };
  const b = typeof v === "string" ? new TextEncoder().encode(v) : v;
  return [...vi(n * 8 + 2), ...vi(b.length), ...b];
}
export function validatePayload(payload, q, base, dest, hash) {
  const typed = JSON.parse(payload.typedData),
    m = typed.message,
    d = q.settlementData.value;
  const extension = bytesToHex(payload.orderExtension).toLowerCase(),
    target = Address.parse(dest).hash.toString("hex"),
    usdt = Address.parse(ASSETS.usdt).hash.toString("hex");
  const body = [
    ...binField(1, q.quoteId),
    ...binField(2, binField(50, binField(2, ASSETS.usdt))),
    ...binField(3, binField(50, dest)),
    ...binField(5, hash),
  ];
  const orderFields =
    "uint256 salt,address maker,address receiver,address makerAsset,address takerAsset,uint256 makingAmount,uint256 takingAmount,uint256 makerTraits";
  const domainFields =
    "string name,string version,uint256 chainId,address verifyingContract";
  if (
    typed.primaryType !== "Order" ||
    typed.types?.Order?.map((t) => t.type + " " + t.name).join(",") !==
      orderFields ||
    typed.types?.EIP712Domain?.map((t) => t.type + " " + t.name).join(",") !==
      domainFields ||
    Number(typed.domain.chainId) !== 8453 ||
    typed.domain.name !== "1inch Limit Order Protocol" ||
    typed.domain.version !== "4" ||
    !eq(typed.domain.verifyingContract, ASSETS.spender) ||
    !eq(m.maker, base) ||
    !eq(m.makerAsset, ASSETS.usdc) ||
    !eq(m.receiver, d.srcInitialResolverAddress.chain.value) ||
    m.makingAmount !== q.inputUnits ||
    m.takingAmount !== d.resolverSendsUnits ||
    !eq(m.takerAsset, "0xbddba5647d24c4a513f8f85e596b111b511a6e5e")
  )
    throw Error("The wallet payload differs from the reviewed order.");
  const ext = Buffer.from(payload.orderExtension);
  const end = 32 + ext.readUInt32BE(0);
  const expectedTail =
    "00" + usdt + "00" + target + "00".repeat(33) + q.quoteId;
  const expiration = Number(
    (BigInt(m.makerTraits) >> 80n) & ((1n << 40n) - 1n),
  );
  const hashBytes = Buffer.from(hash);
  const hashStart = ext.indexOf(hashBytes, 32);
  if (
    Address.parse(dest).workChain !== 0 ||
    ext.subarray(end).toString("hex") !== expectedTail
  )
    throw Error("The order destination differs from the quote. Refresh the quote and try again.");
  if (hashStart < 32 || hashStart + hashBytes.length > end ||
      ext.indexOf(hashBytes, hashStart + 1) !== -1)
    throw Error("The order security details differ from the quote. Refresh the quote and try again.");
  if (expiration < q.quoteTimestamp || expiration > d.tradeStartDeadline + 90)
    throw Error("The order expiry differs from the quote. Refresh the quote and try again.");
  if (
    bytesToHex(payload.serializedOrderDetails) !==
      bytesToHex(new Uint8Array(binField(1, body))) ||
    !extension.includes(bytesToHex(hash).slice(2)) ||
    !extension.includes(target) ||
    !extension.includes(usdt) ||
    !extension.endsWith(q.quoteId.toLowerCase()) ||
    (BigInt(m.salt) & ((1n << 160n) - 1n)) !==
      BigInt("0x" + keccak256(payload.orderExtension).slice(-40))
  )
    throw Error(
      "Destination, hash lock or order extension could not be bound to this quote.",
    );
  return typed;
}
