import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import {
  teachers, lecons, competences, teacherStudents,
  masteryScores, sessions, students,
  assessments, assessmentQuestions, assessmentResponses,
  lessonPlanCache,
} from "@workspace/db/schema";
import { eq, and, inArray, avg, count, sql } from "drizzle-orm";
import {
  GenerateLessonPlanBody,
  GetClassHeatmapResponse,
} from "@workspace/api-zod";
import { requireTeacherAccess } from "../middleware/teacherAccessGate";

const router: IRouter = Router();
const client = new Anthropic();
const MODEL = "claude-sonnet-4-6";

// ─── POST /api/teachers/:id/lesson-plan ───────────────────────────────────────
// Streams a Claude-generated APC lesson plan (teacher-register French).
// Gated by school licence (pilot schools bypass). Cached 24h per leçon+class.

router.post("/:id/lesson-plan", requireTeacherAccess, async (req, res) => {
  const id = req.params.id as string;
  const body = GenerateLessonPlanBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const { leconId, className } = body.data;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: `Teacher not found: ${id}` }); return; }

  const [lecon] = await db.select().from(lecons).where(eq(lecons.id, leconId));
  if (!lecon) { res.status(404).json({ error: `Leçon not found: ${leconId}` }); return; }

  const [competence] = await db
    .select()
    .from(competences)
    .where(eq(competences.id, lecon.competenceId));

  if (!competence) { res.status(404).json({ error: "Competence not found" }); return; }

  // ── Cache check (24h TTL) — skipped when ?force=true ─────────────────────
  const forceRegenerate = req.query.force === "true";
  const [cached] = forceRegenerate ? [undefined] : await db
    .select()
    .from(lessonPlanCache)
    .where(
      and(
        eq(lessonPlanCache.teacherId, id),
        eq(lessonPlanCache.leconId, leconId),
        eq(lessonPlanCache.className, className),
        sql`${lessonPlanCache.generatedAt} > NOW() - INTERVAL '24 hours'`
      )
    )
    .limit(1);

  if (cached) {
    req.log.info({ teacherId: id, leconId, className }, "Lesson plan cache hit — skipping Claude call");
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Cache", "HIT");
    res.flushHeaders();
    res.write(`data: ${JSON.stringify({ type: "token", delta: cached.planMarkdown })}\n\n`);
    res.write(`data: ${JSON.stringify({ type: "done", fromCache: true })}\n\n`);
    res.end();
    return;
  }

  // Fire-and-forget: update last prepared leçon — don't block the stream
  db.update(teachers)
    .set({ lastPreparedLeconId: leconId })
    .where(eq(teachers.id, id))
    .catch((err) => req.log.warn(err, "Failed to update lastPreparedLeconId"));

  const habilitesText = (lecon.habilitesContenus as Array<{ habilete: string; contenu: string }>)
    .map((h) => `• ${h.habilete} : ${h.contenu}`)
    .join("\n");

  const criteresText = (lecon.criteresEvaluation as string[])
    .map((c) => `• ${c}`)
    .join("\n");

  const systemPrompt = `Tu es un expert en ingénierie pédagogique pour le système éducatif ivoirien, \
maîtrisant l'Approche Par Compétences (APC) de la DPFC. Tu génères des fiches de préparation de \
cours conformes aux normes DPFC — structurées, opérationnelles, et utilisables directement en classe.

RÈGLES :
- Rédige UNIQUEMENT en français, niveau professionnel enseignant.
- Respecte scrupuleusement la structure APC demandée.
- Ancre chaque phase dans la situation d'apprentissage fournie.
- Les questions suggérées doivent être Socratiques — elles guident l'élève sans donner la réponse.
- La durée totale doit correspondre à ${lecon.seancesCount} séance(s) de 55 minutes.
- Format de sortie : Markdown structuré avec sections claires.`;

  const userPrompt = `Génère une fiche de préparation de cours APC complète pour la leçon suivante.

CLASSE : ${className}
MATIÈRE : ${competence.subject}
COMPÉTENCE : ${competence.id} — ${competence.libelle}
LEÇON : ${lecon.leconTitre}
NOMBRE DE SÉANCES : ${lecon.seancesCount}

SITUATION D'APPRENTISSAGE :
${lecon.situationApprentissage}

HABILETÉS ET CONTENUS VISÉS :
${habilitesText}

CRITÈRES D'ÉVALUATION :
${criteresText}

---

Structure attendue de la fiche :

## Fiche de préparation — ${lecon.leconTitre}

**Classe :** ${className}  
**Matière :** ${competence.subject}  
**Durée :** ${lecon.seancesCount} séance(s) × 55 min  
**Compétence :** ${competence.libelle}

---

### I. Situation d'apprentissage
[Reformulation pédagogique de la situation — comment l'introduire aux élèves]

### II. Objectifs de la leçon
[3 à 5 objectifs opérationnels tirés des habiletés/contenus — formulés en "L'élève sera capable de..."]

### III. Matériel et ressources
[Liste du matériel nécessaire, ressources documentaires]

### IV. Déroulement pédagogique

#### Phase 1 — Mise en situation (10 min)
[Comment présenter la situation d'apprentissage. Questions d'amorce Socratiques.]

#### Phase 2 — Exploration / Recherche (25 min)
[Activités élèves. Travail individuel ou en groupes. Questions guides Socratiques.]

#### Phase 3 — Structuration / Synthèse (15 min)
[Construction de la leçon avec les élèves. Trace écrite.]

#### Phase 4 — Évaluation formative (5 min)
[Exercice d'application court aligné sur les critères d'évaluation.]

### V. Critères d'évaluation utilisés
${criteresText}

### VI. Différenciation pédagogique
[Adaptation pour élèves en difficulté. Extension pour élèves avancés.]

### VII. Prolongements suggérés
[Lien avec d'autres leçons. Devoir à la maison possible.]`;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  try {
    const stream = await client.messages.stream({
      model: MODEL,
      max_tokens: 8000,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    });

    let fullText = "";

    for await (const chunk of stream) {
      if (
        chunk.type === "content_block_delta" &&
        chunk.delta.type === "text_delta"
      ) {
        fullText += chunk.delta.text;
        res.write(
          `data: ${JSON.stringify({ type: "token", delta: chunk.delta.text })}\n\n`
        );
      }
    }

    res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
    res.end();

    // Fire-and-forget: upsert into cache — delete old entry first, then insert
    if (fullText.length > 100) {
      db.delete(lessonPlanCache)
        .where(
          and(
            eq(lessonPlanCache.teacherId, id),
            eq(lessonPlanCache.leconId, leconId),
            eq(lessonPlanCache.className, className)
          )
        )
        .then(() =>
          db.insert(lessonPlanCache)
            .values({ teacherId: id, leconId, className, planMarkdown: fullText })
        )
        .catch((err) => req.log.warn(err, "Failed to upsert lesson plan cache"));
    }
  } catch (err) {
    req.log.error(err, "Lesson plan generation failed");
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to generate lesson plan" });
    } else {
      res.write(`data: ${JSON.stringify({ type: "error", message: "Erreur lors de la génération." })}\n\n`);
      res.end();
    }
  }
});

// ─── GET /api/teachers/:id/heatmap ────────────────────────────────────────────
// Aggregate mastery scores for the teacher's students, per leçon.
// Returns empty cells during pilot (no sessions yet) — correct expected behavior.

router.get("/:id/heatmap", async (req, res) => {
  const { id } = req.params;
  const { subject } = req.query as { subject?: string };

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: `Teacher not found: ${id}` }); return; }

  const links = await db
    .select({ studentId: teacherStudents.studentId })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  const studentIds = links.map((l) => l.studentId);
  const totalStudents = studentIds.length;

  if (studentIds.length === 0) {
    const data = GetClassHeatmapResponse.parse({ teacherId: id, totalStudents: 0, cells: [] });
    res.json(data);
    return;
  }

  const scores = await db
    .select({
      leconId: masteryScores.leconId,
      avgScore: avg(masteryScores.score),
      studentsScored: count(masteryScores.studentId),
    })
    .from(masteryScores)
    .where(inArray(masteryScores.studentId, studentIds))
    .groupBy(masteryScores.leconId);

  if (scores.length === 0) {
    const data = GetClassHeatmapResponse.parse({ teacherId: id, totalStudents, cells: [] });
    res.json(data);
    return;
  }

  const scoredLeconIds = scores.map((s) => s.leconId);
  const leconRows = await db
    .select({
      leconId: lecons.id,
      leconTitre: lecons.leconTitre,
      competenceId: lecons.competenceId,
      subject: competences.subject,
      competenceLibelle: competences.libelle,
    })
    .from(lecons)
    .innerJoin(competences, eq(lecons.competenceId, competences.id))
    .where(
      subject
        ? and(inArray(lecons.id, scoredLeconIds), eq(competences.subject, subject))
        : inArray(lecons.id, scoredLeconIds)
    );

  const leconMap = new Map(leconRows.map((l) => [l.leconId, l]));

  const cells = scores
    .filter((s) => leconMap.has(s.leconId))
    .map((s) => {
      const meta = leconMap.get(s.leconId)!;
      return {
        leconId: s.leconId,
        leconTitre: meta.leconTitre,
        competenceId: meta.competenceId,
        competenceLibelle: meta.competenceLibelle,
        subject: meta.subject,
        averageScore: Math.round(Number(s.avgScore) || 0),
        studentsScored: Number(s.studentsScored),
        totalStudents,
      };
    });

  const data = GetClassHeatmapResponse.parse({ teacherId: id, totalStudents, cells });
  res.json(data);
});

// ─── GET /api/teachers/:id/flagged-sessions ───────────────────────────────────
// Sessions where the flag_for_teacher tool was invoked (Stage 2).

router.get("/:id/flagged-sessions", async (req, res) => {
  const { id } = req.params;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: `Teacher not found: ${id}` }); return; }

  const links = await db
    .select({ studentId: teacherStudents.studentId })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  const studentIds = links.map((l) => l.studentId);
  if (studentIds.length === 0) { res.json([]); return; }

  const flagged = await db
    .select({
      sessionId: sessions.id,
      studentId: sessions.studentId,
      studentName: students.fullName,
      leconId: sessions.leconId,
      leconTitre: lecons.leconTitre,
      flagReason: sessions.flagReason,
      flaggedAt: sessions.startedAt,
    })
    .from(sessions)
    .innerJoin(students, eq(sessions.studentId, students.id))
    .leftJoin(lecons, eq(sessions.leconId, lecons.id))
    .where(
      and(
        inArray(sessions.studentId, studentIds),
        eq(sessions.flaggedForTeacher, true)
      )
    )
    .orderBy(sql`${sessions.startedAt} desc`)
    .limit(50);

  res.json(
    flagged.map((f) => ({
      sessionId: f.sessionId,
      studentId: f.studentId,
      studentName: f.studentName,
      leconId: f.leconId ?? null,
      leconTitre: f.leconTitre ?? null,
      flagReason: f.flagReason ?? null,
      flaggedAt: f.flaggedAt?.toISOString() ?? new Date().toISOString(),
    }))
  );
});

// ─── GET /api/teachers/:id/pending-grades ─────────────────────────────────────
router.get("/:id/pending-grades", async (req, res) => {
  const { id } = req.params;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: `Teacher not found: ${id}` }); return; }

  const links = await db
    .select({ studentId: teacherStudents.studentId })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  const studentIds = links.map((l) => l.studentId);
  if (studentIds.length === 0) { res.json([]); return; }

  const pending = await db
    .select({
      responseId: assessmentResponses.id,
      studentId: assessmentResponses.studentId,
      studentName: students.fullName,
      assessmentId: assessmentResponses.assessmentId,
      assessmentType: assessments.type,
      questionId: assessmentResponses.questionId,
      responseText: assessmentResponses.responseText,
      maxScore: assessmentResponses.maxScore,
      submittedAt: assessmentResponses.createdAt,
      questionText: sql<string>`(${assessmentQuestions.questionJson}->>'question')`,
      correctAnswer: sql<string>`(${assessmentQuestions.questionJson}->>'correctAnswer')`,
      explanation: sql<string>`(${assessmentQuestions.questionJson}->>'explanation')`,
      competenceId: sql<string>`(${assessmentQuestions.questionJson}->>'competenceId')`,
    })
    .from(assessmentResponses)
    .innerJoin(students, eq(assessmentResponses.studentId, students.id))
    .innerJoin(assessments, eq(assessmentResponses.assessmentId, assessments.id))
    .innerJoin(assessmentQuestions, eq(assessmentResponses.questionId, assessmentQuestions.id))
    .where(
      and(
        inArray(assessmentResponses.studentId, studentIds),
        sql`(${assessmentQuestions.questionJson}->>'type') = 'open'`,
        sql`${assessmentResponses.scoreAwarded} IS NULL`
      )
    )
    .orderBy(sql`${assessmentResponses.createdAt} asc`)
    .limit(100);

  res.json(pending.map((r) => ({
    responseId: r.responseId,
    studentId: r.studentId,
    studentName: r.studentName,
    assessmentId: r.assessmentId,
    assessmentType: r.assessmentType,
    questionId: r.questionId,
    responseText: r.responseText,
    maxScore: r.maxScore,
    submittedAt: r.submittedAt?.toISOString() ?? null,
    questionText: r.questionText ?? "",
    correctAnswer: r.correctAnswer ?? "",
    explanation: r.explanation ?? "",
    competenceId: r.competenceId ?? "",
  })));
});

// ─── POST /api/teachers/:id/grade-response ────────────────────────────────────
router.post("/:id/grade-response", async (req, res) => {
  const { id } = req.params;
  const { responseId, scoreAwarded } = req.body as {
    responseId: string;
    scoreAwarded: number;
  };

  if (!responseId || typeof scoreAwarded !== "number") {
    res.status(400).json({ error: "responseId and scoreAwarded required" });
    return;
  }

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: `Teacher not found: ${id}` }); return; }

  const [response] = await db
    .select()
    .from(assessmentResponses)
    .where(eq(assessmentResponses.id, responseId));

  if (!response) {
    res.status(404).json({ error: `Response not found: ${responseId}` });
    return;
  }

  const clamped = Math.max(0, Math.min(scoreAwarded, response.maxScore));

  await db
    .update(assessmentResponses)
    .set({ scoreAwarded: clamped, gradedAt: new Date() })
    .where(eq(assessmentResponses.id, responseId));

  res.json({ responseId, scoreAwarded: clamped, maxScore: response.maxScore });
});

export default router;
