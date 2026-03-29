import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { tpFiches } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

router.get("/:id/sim", async (req, res) => {
  const { id } = req.params;

  const [tp] = await db
    .select({
      customSimHtml: tpFiches.customSimHtml,
      customSimRequired: tpFiches.customSimRequired,
    })
    .from(tpFiches)
    .where(eq(tpFiches.id, id));

  if (!tp) {
    res.status(404).json({ error: `TP fiche not found: ${id}` });
    return;
  }

  if (!tp.customSimRequired || !tp.customSimHtml) {
    res.status(404).json({ error: `No custom sim for TP fiche: ${id}` });
    return;
  }

  res
    .setHeader("Content-Type", "text/html; charset=utf-8")
    .setHeader("Cache-Control", "public, max-age=604800, immutable")
    .send(tp.customSimHtml);
});

export default router;
