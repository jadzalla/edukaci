import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  competences,
  lecons,
  competencePrerequisites,
  tpFiches,
} from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import {
  ListCompetencesResponse,
  GetCompetenceResponse,
  GetLeconResponse,
  ListTpFichesResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

// GET /api/curriculum/competences?subject=MATHS
router.get("/competences", async (req, res) => {
  const { subject } = req.query as { subject?: string };

  const rows = await db.select().from(competences).where(
    subject ? eq(competences.subject, subject) : undefined
  );

  const leconCounts = await db
    .select({ competenceId: lecons.competenceId })
    .from(lecons);

  const countMap = leconCounts.reduce<Record<string, number>>((acc, r) => {
    acc[r.competenceId] = (acc[r.competenceId] ?? 0) + 1;
    return acc;
  }, {});

  const data = ListCompetencesResponse.parse(
    rows.map((c) => ({
      id: c.id,
      libelle: c.libelle,
      domaine: c.domaine,
      subject: c.subject,
      leconCount: countMap[c.id] ?? 0,
    }))
  );

  res.json(data);
});

// GET /api/curriculum/competences/:id
router.get("/competences/:id", async (req, res) => {
  const { id } = req.params;

  const [competence] = await db
    .select()
    .from(competences)
    .where(eq(competences.id, id));

  if (!competence) {
    res.status(404).json({ error: `Competence not found: ${id}` });
    return;
  }

  const leconRows = await db
    .select()
    .from(lecons)
    .where(eq(lecons.competenceId, id));

  const prereqRows = await db
    .select()
    .from(competencePrerequisites)
    .where(eq(competencePrerequisites.competenceId, id));

  const data = GetCompetenceResponse.parse({
    id: competence.id,
    libelle: competence.libelle,
    domaine: competence.domaine,
    subject: competence.subject,
    masteryThreshold: competence.masteryThreshold,
    lecons: leconRows.map((l) => ({
      id: l.id,
      leconNumero: l.leconNumero,
      leconTitre: l.leconTitre,
      sessionOpener: l.sessionOpener ?? null,
    })),
    prerequisites: prereqRows.map((p) => p.prerequisiteId),
  });

  res.json(data);
});

// GET /api/curriculum/lecons/:id
router.get("/lecons/:id", async (req, res) => {
  const { id } = req.params;

  const [lecon] = await db.select().from(lecons).where(eq(lecons.id, id));

  if (!lecon) {
    res.status(404).json({ error: `Leçon not found: ${id}` });
    return;
  }

  const data = GetLeconResponse.parse({
    id: lecon.id,
    competenceId: lecon.competenceId,
    leconNumero: lecon.leconNumero,
    leconTitre: lecon.leconTitre,
    theme: lecon.theme,
    situationApprentissage: lecon.situationApprentissage,
    sessionOpener: lecon.sessionOpener ?? null,
    habilitesContenus: lecon.habilitesContenus,
    criteresEvaluation: lecon.criteresEvaluation,
    ressources: lecon.ressources,
  });

  res.json(data);
});

// GET /api/curriculum/tp-fiches?subject=PC
router.get("/tp-fiches", async (req, res) => {
  const { subject } = req.query as { subject?: string };

  const rows = await db.select().from(tpFiches).where(
    subject ? eq(tpFiches.subject, subject) : undefined
  );

  const data = ListTpFichesResponse.parse(
    rows.map((t) => ({
      id: t.id,
      subject: t.subject,
      titre: t.titre,
      objectif: t.objectif,
      phetSimName: t.phetSimName ?? null,
      phetSimUrl: t.phetSimUrl ?? null,
      customSimRequired: t.customSimRequired,
      phases: t.phases,
    }))
  );

  res.json(data);
});

export default router;
