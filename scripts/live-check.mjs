import { configureNetwork } from "../server/transport.mjs";
import { compile, defaults, sourceFor, ASSETS } from "../src/engine.js";
import { validatePayload } from "../src/payload.js";
import { simulate, omni } from "../src/protocol.js";
import { verifyCredit } from "../src/evidence.js";
configureNetwork();
try {
  const plan = compile(sourceFor(defaults)),
    sim = await simulate(plan);
  const owner = "0x000000000000000000000000000000000000dEaD",
    destination = "EQCnJfZ6KerLWSKdt_4r-nRzR7YkNcDtl0fXIsVZeyJOfQbv";
  const hash = crypto.getRandomValues(new Uint8Array(32));
  const payload = await omni().evmBuildOrderPayload({
    quoteId: sim.quote.quoteId,
    ownerSrcAddress: { chain: { $case: "base", value: owner } },
    traderDstAddress: { chain: { $case: "ton", value: destination } },
    htlcSecrets: {
      secretMode: { $case: "provided", value: { hashes: [hash] } },
    },
  });
  validatePayload(payload, sim.quote, owner, destination, hash);
  const previous = await verifyCredit(
    "920399135d49af627df89fa7bce8b516d59c48ebd1a3e0948b8e707f3fc1ab08",
    ASSETS.usdt,
    destination,
    "997881",
  );
  console.log(
    JSON.stringify(
      {
        observed: new Date().toISOString(),
        quoteId: sim.quote.quoteId,
        inputUnits: sim.quote.inputUnits,
        outputUnits: sim.quote.outputUnits,
        pool: sim.lp.pool_address,
        minLP: sim.lp.min_lp_units,
        unsignedOrder: "validated",
        historicalCredit: previous.hash,
      },
      null,
      2,
    ),
  );
} finally {
  omni().transport.close();
}
