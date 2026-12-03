/** @jsxRuntime classic */
/** @jsx branchlineElement */
import { h as branchlineElement } from "./localElement.js";
import React from "react";

const privacy = [
  ["Support and email", "If you contact support, Branchline uses your reply address, selected topic, and message to send a confirmation and help the team respond. The email delivery provider and the team’s mailbox process this information. Use the support page for privacy requests."],
  ["Wallets and public activity", "Wallet connections and read-only lookups may share public wallet addresses and transaction data with wallet services, blockchain data providers, and routing services such as STON.fi and Omniston. Public blockchain activity remains visible on the network."],
  ["Preferences and local history", "Branchline stores settings and some payment and treasury history in your browser. Removing site data clears local records and preferences."],
  ["Research and AI help", "When you request an AI answer and that service is available, Branchline sends your question and relevant context to its model provider. Keep personal information, wallet recovery phrases, and private keys out of these requests."],
];
const terms = [
  ["Using Branchline", "Branchline provides tools for requesting payments, exploring assets and liquidity, and planning treasury operations on supported networks."],
  ["Wallet approvals and settlement", "Review the network, assets, recipient, quoted amounts, and fees before approving a transaction. Your wallet authorizes transactions. Network or third-party service conditions may affect settlement. Confirmed blockchain transfers are generally irreversible."],
  ["Quotes and research", "Quotes can change or expire. Research is informational and may contain incomplete or outdated data. Verify market and contract information before making a decision."],
  ["Availability and support", "Some features depend on external services and network availability. For help with Branchline or questions about these terms, use the support page."],
];
export default function Legal({ page }) {
  const isPrivacy = page === "privacy";
  return (
    <article className="panel deskpanel resource legal-page">
      <h1>{isPrivacy ? "Privacy Policy" : "Terms & Conditions"}</h1>
      {(isPrivacy ? privacy : terms).map(([heading, content]) => (
        <section key={heading}>
          <h2>{heading}</h2>
          <p>{content}</p>
        </section>
      ))}
      <a href="/support/">Contact Branchline support</a>
    </article>
  );
}
