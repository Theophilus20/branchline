import WebSocket from "ws";
import { Subject } from "rxjs";
import { Omniston, AutoReconnectTransport } from "@ston-fi/omniston-sdk";
import { HttpsProxyAgent } from "https-proxy-agent";
import { EnvHttpProxyAgent, setGlobalDispatcher } from "undici";
import { useProtocolClient, useQuoteSocket } from "../src/protocol.js";
const url = "wss://omni-ws.ston.fi";
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
class NodeTransport {
  messages = new Subject();
  connectionStatusEvents = new Subject();
  connect() {
    return new Promise((resolve, reject) => {
      const ws = (this.socket = new WebSocket(url, {
        agent: proxy ? new HttpsProxyAgent(proxy) : undefined,
        handshakeTimeout: 10000,
      }));
      this.connectionStatusEvents.next({ status: "connecting" });
      ws.on("open", () => {
        this.connectionStatusEvents.next({ status: "connected" });
        resolve();
      });
      ws.on("message", (msg) => this.messages.next(msg.toString()));
      ws.on("error", reject);
      ws.on("close", () => {
        reject(Error("Omniston connection closed."));
        this.connectionStatusEvents.next({
          status: this.closing ? "closed" : "error",
          errorMessage: "Connection closed",
        });
      });
    });
  }
  send(data) {
    return new Promise((resolve, reject) =>
      this.socket.send(data, (e) => (e ? reject(e) : resolve())),
    );
  }
  reconnect() {
    return this.connect();
  }
  close() {
    this.closing = true;
    this.socket?.close();
  }
}
export function configureNetwork() {
  useQuoteSocket(
    (url) =>
      new WebSocket(url, {
        agent: proxy ? new HttpsProxyAgent(proxy) : undefined,
        handshakeTimeout: 10000,
      }),
  );
  if (proxy) setGlobalDispatcher(new EnvHttpProxyAgent());
  useProtocolClient(
    new Omniston({
      apiUrl: url,
      transport: new AutoReconnectTransport({
        transport: new NodeTransport(),
        maxRetries: 2,
        reconnectDelayMs: 300,
      }),
    }),
  );
}
