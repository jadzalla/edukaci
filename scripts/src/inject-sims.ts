import { db, pool } from "@workspace/db";
import { tpFiches } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { buildSolDegradationSim, type SolVariant } from "./sims/sol-degradation";

async function injectSims() {
  const variants: Array<[string, SolVariant]> = [
    ["CI-TP-SVT-3E-15", "pente"],
    ["CI-TP-SVT-3E-16", "nature"],
    ["CI-TP-SVT-3E-17", "couvert"],
  ];

  for (const [id, variant] of variants) {
    const html = buildSolDegradationSim(variant);
    await db.update(tpFiches).set({ customSimHtml: html }).where(eq(tpFiches.id, id));
    console.log(`✓ ${id} — ${html.length} bytes injected`);
  }

  await pool.end();
  console.log("✅ Sims injected.");
}

injectSims().catch((err) => {
  console.error(err);
  process.exit(1);
});
