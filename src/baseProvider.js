import { translate } from "./preferences.js";

const discovered = new Map();
let selected, session, connection, accountChange, disconnectHandler;
function clearBase(provider) {
  if (selected !== provider) return;
  provider.removeListener?.("accountsChanged", accountChange);
  provider.removeListener?.("disconnect", disconnectHandler);
  provider.removeListener?.("session_delete", disconnectHandler);
  selected = undefined;
  sessionStorage.removeItem("base-provider");
  window.dispatchEvent(new CustomEvent("branchline:base-account", { detail: "" }));
}
async function syncBase() {
  const provider = selected;
  if (!provider) return;
  if (provider === session && !session.session) return clearBase(provider);
  try {
    const accounts = await provider.request({ method: "eth_accounts" });
    if (provider !== selected) return;
    if (!accounts?.[0]) clearBase(provider);
    else accountChange(accounts);
  } catch {
    if (provider === session && !session.session) clearBase(provider);
  }
}
window.addEventListener("focus", syncBase);
document.addEventListener?.("visibilitychange", () => {
  if (!document.hidden) syncBase();
});
export const canSignOrders = (provider) =>
  provider?.session?.namespaces?.eip155?.methods?.includes("eth_signTypedData_v4") === true;
export async function discardRestoredSession(provider, activeProvider) {
  if (!provider.session || provider === activeProvider) return false;
  await provider.disconnect();
  sessionStorage.removeItem("base-provider");
  return true;
}
window.addEventListener("eip6963:announceProvider", ({ detail }) => {
  if (detail?.provider?.request && detail.info?.uuid)
    discovered.set(detail.info.uuid, {
      name: detail.info.name,
      provider: detail.provider,
      id: detail.info.rdns || detail.info.uuid,
    });
});
window.dispatchEvent(new Event("eip6963:requestProvider"));
function wallets() {
  const list = [...discovered.values()];
  for (const p of window.ethereum?.providers || [window.ethereum]) {
    if (!p?.request || list.some((w) => w.provider === p)) continue;
    const name = p.isCoinbaseWallet
      ? "Coinbase Wallet"
      : p.isMetaMask
        ? "MetaMask"
        : "Browser wallet";
    list.push({ name, id: name, provider: p });
  }
  return list;
}
function select(p) {
  selected?.removeListener?.("accountsChanged", accountChange);
  selected?.removeListener?.("disconnect", disconnectHandler);
  selected?.removeListener?.("session_delete", disconnectHandler);
  selected = p;
  disconnectHandler = () => clearBase(p);
  accountChange = (a) => {
    if (!a?.[0]) return clearBase(p);
    window.dispatchEvent(
      new CustomEvent("branchline:base-account", { detail: a[0] }),
    );
  };
  p.on?.("accountsChanged", accountChange);
  p.on?.("disconnect", disconnectHandler);
  p.on?.("session_delete", disconnectHandler);
  return p;
}
const pairId = async () => {
  const r = await fetch("/wallet-config.json");
  if (!r.ok) return "";
  return (await r.json()).projectId || "";
};
function picker(options, enabled) {
  return new Promise((resolve, reject) => {
    const d = document.createElement("dialog");
    d.className = "prefDialog walletPicker";
    document.body.appendChild(d);
    const title = document.createElement("h2");
    title.textContent = translate("Choose a wallet");
    d.appendChild(title);
    d.setAttribute("aria-label", title.textContent);
    function done(v) {
      d.close();
      d.remove();
      if (v) resolve(v);
      else reject(Error(translate("Connection cancelled.")));
    }
    function button(label, value, disabled = false) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = translate(label);
      b.disabled = disabled;
      b.onclick = () => done(value);
      d.appendChild(b);
    }
    options.forEach((w) => button(w.name, w));
    button("WalletConnect", "pair", !enabled);
    if (!enabled) {
      const hint = document.createElement("small");
      hint.textContent = translate(
        "WalletConnect pairing is currently unavailable.",
      );
      d.appendChild(hint);
    }
    if (!options.length) {
      for (const [label, link] of [
        [
          "Open in Coinbase Wallet",
          "https://go.cb-w.com/dapp?cb_url=" +
            encodeURIComponent(location.href),
        ],
        [
          "Open in MetaMask",
          "https://link.metamask.io/dapp/" +
            location.host +
            location.pathname +
            location.search +
            location.hash,
        ],
      ]) {
        const a = document.createElement("a");
        a.textContent = translate(label);
        a.href = link;
        d.appendChild(a);
      }
    }
    button("Cancel", null);
    d.oncancel = (e) => {
      e.preventDefault();
      done(null);
    };
    d.showModal();
  });
}
async function remote(id) {
  if (!session) {
    const { EthereumProvider } =
      await import("@walletconnect/ethereum-provider");
    session = await EthereumProvider.init({
      projectId: id,
      chains: [8453],
      methods: ["eth_sendTransaction", "personal_sign", "eth_signTypedData_v4"],
      rpcMap: { 8453: "https://mainnet.base.org" },
      showQrModal: true,
      optionalMethods: [
        "wallet_switchEthereumChain",
      ],
      metadata: {
        name: "Branchline",
        description: "Branchline on Base and TON",
        url: location.origin,
        icons: [location.origin + "/icon.png"],
      },
    });
  }
  if (await discardRestoredSession(session, selected))
    throw Error("A previous wallet connection was removed. Tap Connect again to choose your wallet.");
  if (session.session && !canSignOrders(session))
    throw Error("This wallet connection needs updated permissions. Disconnect the Base wallet in Branchline, then connect it again.");
  if (!session.session) {
    const parent = document.querySelector("dialog[open]");
    parent?.close();
    try {
      await session.connect();
    } finally {
      if (parent?.isConnected && !parent.open) parent.showModal();
    }
  }
  return session;
}
export async function disconnectBase() {
  const provider = selected;
  if (session?.session && (provider === session || !provider)) {
    await session.disconnect();
  }
  if (provider) clearBase(provider);
  else sessionStorage.removeItem("base-provider");
}
export async function chooseBase() {
  if (connection) return connection;
  connection = (async () => {
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const id = await pairId().catch(() => ""),
      choice = await picker(wallets(), Boolean(id));
    const p = choice === "pair" ? await remote(id) : choice.provider;
    await p.request({ method: "eth_requestAccounts" });
    if (Number(await p.request({ method: "eth_chainId" })) !== 8453)
      await p.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x2105" }],
      });
    if (Number(await p.request({ method: "eth_chainId" })) !== 8453)
      throw Error("Select Base mainnet in your wallet.");
    const accounts = await p.request({ method: "eth_accounts" });
    if (!accounts?.[0]) throw Error("Unlock the wallet and try again.");
    select(p);
    sessionStorage.setItem(
      "base-provider",
      choice === "pair" ? "walletconnect" : choice.id,
    );
    accountChange(accounts);
    return accounts[0];
  })();
  try {
    return await connection;
  } finally {
    connection = null;
  }
}
export async function activeBase() {
  await syncBase();
  if (selected) return selected;
  const saved = sessionStorage.getItem("base-provider"),
    match = wallets().find((w) => w.id === saved);
  if (match) return select(match.provider);
  await chooseBase();
  return selected;
}
export function requireOrderSigning(provider) {
  if (provider === session && !canSignOrders(session))
    throw Error("Reconnect your Base wallet to approve order signing for Branchline.");
}
