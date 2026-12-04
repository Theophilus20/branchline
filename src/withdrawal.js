import { Address, Cell, JettonMaster, TonClient } from "@ton/ton";
import { DEX } from "@ston-fi/sdk";
import { ASSETS } from "./engine.js";
import { ton, formattedTon } from "./wallet.js";
import { tonApi } from "./evidence.js";
import { tonReadAdapter } from "./tonRpc.js";
import { withdrawalAmounts } from "./withdrawalMath.js";

const addr = (value) => Address.parse(value);
const same = (a, b) => addr(a).equals(addr(b));
const rpc = () => new TonClient({
  endpoint: "https://toncenter.com/api/v2/jsonRPC",
  httpAdapter: tonReadAdapter,
});
const poolContract = () => DEX.v2_2.Pool.CPI.create(ASSETS.pool);

export async function connectedTonAddress() {
  const ui = await ton();
  if (!ui.account) throw Error("Connect your TON wallet first.");
  if (ui.account.chain !== "-239") throw Error("Select TON mainnet in your wallet.");
  return formattedTon(ui.account.address);
}

export async function readLiquidityPosition(owner, percent = 100) {
  const client = rpc();
  const pool = client.open(poolContract());
  const ownerAddress = addr(owner);
  const wallet = await pool.getJettonWallet({ ownerAddress });
  if (!(await client.isContractDeployed(wallet.address))) return null;
  const walletData = await wallet.getWalletData();
  if (!walletData.ownerAddress.equals(ownerAddress) ||
      !walletData.jettonMasterAddress.equals(addr(ASSETS.pool)))
    throw Error("The liquidity wallet does not match this owner and pool.");
  if (walletData.balance <= 0n) return null;
  const data = await pool.getPoolData();
  if (!data.routerAddress.equals(addr(ASSETS.router)))
    throw Error("The pool router has changed. Withdrawal is paused for review.");
  const router = addr(ASSETS.router);
  const usdtWallet = await client.open(JettonMaster.create(addr(ASSETS.usdt)))
    .getWalletAddress(router);
  const ptonWallet = await client.open(JettonMaster.create(addr(ASSETS.pton)))
    .getWalletAddress(router);
  return {
    owner,
    lpWallet: wallet.address.toString(),
    lpBalance: String(walletData.balance),
    ...withdrawalAmounts(walletData.balance, percent, data, usdtWallet, ptonWallet),
    percent,
    observed: Date.now(),
  };
}

export async function prepareWithdrawal(owner, percent) {
  if (!same(await connectedTonAddress(), owner))
    throw Error("Connect the TON wallet that holds this liquidity position.");
  const position = await readLiquidityPosition(owner, percent);
  if (!position) throw Error("No active liquidity position was found for this wallet.");
  const client = rpc();
  const pool = client.open(poolContract());
  const queryId = String(BigInt("0x" + crypto.randomUUID().replaceAll("-", "").slice(0, 12)));
  const tx = await pool.getBurnTxParams({
    amount: position.burn,
    userWalletAddress: owner,
    queryId: BigInt(queryId),
  });
  if (!same(tx.to, position.lpWallet))
    throw Error("The withdrawal destination differs from the verified LP wallet.");
  const tonBalance = await client.getBalance(addr(owner));
  if (tonBalance < BigInt(tx.value) + 20000000n)
    throw Error("This wallet needs more TON to approve the withdrawal message and fees.");
  return {
    ...position,
    queryId,
    attachedTon: String(tx.value),
    expires: Date.now() + 90000,
    message: {
      address: tx.to.toString(),
      amount: String(tx.value),
      payload: tx.body.toBoc().toString("base64"),
    },
  };
}

export async function sendWithdrawal(quote, beforeWallet) {
  if (!quote || Date.now() + 5000 >= quote.expires)
    throw Error("Withdrawal estimate expired. Refresh the position.");
  const ui = await ton();
  if (!same(await connectedTonAddress(), quote.owner))
    throw Error("Reconnect the wallet that holds this liquidity position.");
  const current = await readLiquidityPosition(quote.owner, quote.percent);
  if (!current || current.lpBalance !== quote.lpBalance || current.burn !== quote.burn)
    throw Error("Your LP balance changed. Refresh the withdrawal estimate.");
  if (Date.now() + 5000 >= quote.expires)
    throw Error("Withdrawal estimate expired. Refresh the position.");
  await beforeWallet?.();
  const result = await ui.sendTransaction({
    validUntil: Math.floor(quote.expires / 1000),
    network: "-239",
    from: ui.account.address,
    messages: [quote.message],
  });
  return Cell.fromBase64(result.boc).hash().toString("hex");
}

const flat = (node) => [node, ...(node.children || []).flatMap(flat)];
export async function verifyWithdrawal(quote, messageHash) {
  if (!/^[0-9a-f]{64}$/i.test(messageHash))
    throw Error("Enter the 64-character TON transaction hash.");
  let transactionHash = messageHash;
  try {
    const tx = await tonApi("blockchain/messages/" + messageHash + "/transaction");
    transactionHash = tx.hash;
  } catch {
    // A wallet may show the transaction hash rather than the outgoing message hash.
  }
  const trace = await tonApi("traces/" + transactionHash);
  const nodes = flat(trace);
  const wallet = addr(quote.lpWallet).toRawString();
  const pool = addr(ASSETS.pool).toRawString();
  if (nodes.some((n) => n.emulated) ||
      !nodes.some((n) => n.transaction.hash === transactionHash || n.transaction.in_msg?.hash === messageHash) ||
      !nodes.some(({ transaction: t }) =>
        t.account.address === wallet && t.success && !t.aborted &&
        t.in_msg?.op_code === "0x595f07bc" &&
        String(t.in_msg.decoded_body?.query_id) === quote.queryId &&
        String(t.in_msg.decoded_body?.amount) === quote.burn) ||
      !nodes.some(({ transaction: t }) =>
        t.account.address === pool && t.success && !t.aborted &&
        t.in_msg?.op_code === "0x297437cf" &&
        String(t.in_msg.decoded_body?.query_id) === quote.queryId))
    throw Error("Waiting for a confirmed withdrawal from the expected LP wallet.");
  const remaining = await readLiquidityPosition(quote.owner);
  if (BigInt(remaining?.lpBalance || 0) > BigInt(quote.lpBalance) - BigInt(quote.burn))
    throw Error("The LP balance has not updated yet. Check again shortly.");
  return { hash: transactionHash, messageHash, burn: quote.burn,
    balanceAfter: remaining?.lpBalance || "0", at: Date.now() };
}
