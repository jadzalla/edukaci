import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import {
  teachers, lecons, competences, teacherStudents,
  masteryScores, sessions, students,
  assessments, assessmentQuestions, assessmentResponses,
  lessonPlanCache, tpFiches, classAssessments,
} from "@workspace/db/schema";
import { eq, and, inArray, avg, count, sql } from "drizzle-orm";
import { generateAssessmentQuestions } from "../lib/generateAssessmentQuestions";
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
  const { responseId, scoreAwarded, writingScore } = req.body as {
    responseId: string;
    scoreAwarded: number;
    writingScore?: number; // 0 | 1 | 2 — optional writing quality dimension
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
  const clampedWriting = typeof writingScore === "number" ? Math.max(0, Math.min(2, writingScore)) : null;

  await db
    .update(assessmentResponses)
    .set({
      scoreAwarded: clamped,
      gradedAt: new Date(),
      ...(clampedWriting !== null ? { writingScore: clampedWriting } : {}),
    })
    .where(eq(assessmentResponses.id, responseId));

  res.json({ responseId, scoreAwarded: clamped, maxScore: response.maxScore, writingScore: clampedWriting });
});

// ─── GET /api/teachers/:id/students ──────────────────────────────────────────

router.get("/:id/students", async (req, res) => {
  const { id } = req.params;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: "Teacher not found" }); return; }

  const rows = await db
    .select({
      studentId: students.id,
      studentName: students.fullName,
      gender: students.gender,
      className: teacherStudents.className,
    })
    .from(teacherStudents)
    .innerJoin(students, eq(teacherStudents.studentId, students.id))
    .where(eq(teacherStudents.teacherId, id))
    .orderBy(students.fullName);

  if (rows.length === 0) { res.json([]); return; }

  const studentIds = rows.map((r) => r.studentId);

  const weekCounts = await db
    .select({ studentId: sessions.studentId, sessionsCount: count() })
    .from(sessions)
    .where(
      and(
        inArray(sessions.studentId, studentIds),
        sql`${sessions.startedAt} > NOW() - INTERVAL '7 days'`
      )
    )
    .groupBy(sessions.studentId);

  const weekMap = new Map(weekCounts.map((w) => [w.studentId, Number(w.sessionsCount)]));

  const lastSessions = await db
    .select({
      studentId: sessions.studentId,
      lastAt: sql<string>`MAX(${sessions.startedAt})`,
    })
    .from(sessions)
    .where(inArray(sessions.studentId, studentIds))
    .groupBy(sessions.studentId);

  const lastMap = new Map(lastSessions.map((l) => [l.studentId, l.lastAt]));

  res.json(rows.map((r) => ({
    studentId: r.studentId,
    studentName: r.studentName,
    gender: r.gender ?? null,
    className: r.className,
    studentUrl: `/web-app/student/${r.studentId}`,
    sessionsThisWeek: weekMap.get(r.studentId) ?? 0,
    lastSessionAt: lastMap.get(r.studentId) ?? null,
  })));
});

// ─── GET /api/teachers/:teacherId/students/:studentId/sessions ────────────────

router.get("/:teacherId/students/:studentId/sessions", async (req, res) => {
  const { teacherId, studentId } = req.params;

  const [link] = await db
    .select()
    .from(teacherStudents)
    .where(
      and(
        eq(teacherStudents.teacherId, teacherId),
        eq(teacherStudents.studentId, studentId)
      )
    );

  if (!link) {
    res.status(403).json({ error: "Student not in your classes" });
    return;
  }

  const recentSessions = await db
    .select({
      sessionId: sessions.id,
      mode: sessions.mode,
      leconId: sessions.leconId,
      leconTitre: lecons.leconTitre,
      tpFicheId: sessions.tpFicheId,
      tpTitre: tpFiches.titre,
      startedAt: sessions.startedAt,
      endedAt: sessions.endedAt,
      conversationLength: sql<number>`jsonb_array_length(${sessions.conversationHistory})`,
      flaggedForTeacher: sessions.flaggedForTeacher,
      flagReason: sessions.flagReason,
    })
    .from(sessions)
    .leftJoin(lecons, eq(sessions.leconId, lecons.id))
    .leftJoin(tpFiches, eq(sessions.tpFicheId, tpFiches.id))
    .where(eq(sessions.studentId, studentId))
    .orderBy(sql`${sessions.startedAt} desc`)
    .limit(20);

  res.json(recentSessions.map((s) => ({
    sessionId: s.sessionId,
    mode: s.mode,
    leconId: s.leconId ?? null,
    leconTitre: s.leconTitre ?? null,
    tpFicheId: s.tpFicheId ?? null,
    tpTitre: s.tpTitre ?? null,
    startedAt: s.startedAt?.toISOString() ?? null,
    durationMinutes:
      s.startedAt && s.endedAt
        ? Math.round((s.endedAt.getTime() - s.startedAt.getTime()) / 60000)
        : null,
    turnsCount: Math.floor(Number(s.conversationLength) / 2),
    flaggedForTeacher: s.flaggedForTeacher ?? false,
    flagReason: s.flagReason ?? null,
  })));
});

// ─── GET /api/teachers/:id/activity-summary ───────────────────────────────────

router.get("/:id/activity-summary", async (req, res) => {
  const { id } = req.params;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: "Teacher not found" }); return; }

  const links = await db
    .select({ studentId: teacherStudents.studentId })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  const studentIds = links.map((l) => l.studentId);

  if (studentIds.length === 0) {
    res.json({
      totalStudents: 0,
      activeThisWeek: 0,
      inactiveThisWeek: 0,
      totalSessionsThisWeek: 0,
      avgSessionsPerActiveStudent: 0,
      avgCompletionRate: 0,
      activeRows: [],
      inactiveStudents: [],
    });
    return;
  }

  const weekStats = await db.execute(sql`
    SELECT
      s.student_id,
      st.full_name        AS student_name,
      st.gender,
      COUNT(*)            AS sessions_count,
      SUM(
        CASE WHEN s.ended_at IS NOT NULL
        THEN EXTRACT(EPOCH FROM (s.ended_at - s.started_at)) / 60
        ELSE 0 END
      )                                       AS total_minutes,
      COALESCE(
        AVG(jsonb_array_length(s.conversation_history) / 2.0),
        0
      )                                       AS avg_turns,
      ROUND(
        100.0 * SUM(CASE WHEN s.ended_at IS NOT NULL THEN 1 ELSE 0 END)
        / NULLIF(COUNT(*), 0)
      )                                       AS completion_rate
    FROM sessions s
    INNER JOIN students st ON st.id = s.student_id
    WHERE s.student_id = ANY(ARRAY[${sql.join(
      studentIds.map((sid) => sql`${sid}::uuid`),
      sql`, `
    )}])
      AND s.started_at > NOW() - INTERVAL '7 days'
    GROUP BY s.student_id, st.full_name, st.gender
  `);

  type WeekRow = {
    student_id: string;
    student_name: string;
    gender: string | null;
    sessions_count: string;
    total_minutes: string;
    avg_turns: string;
    completion_rate: string;
  };

  const activeRows = (weekStats.rows as WeekRow[]).map((r) => ({
    studentId: r.student_id,
    studentName: r.student_name,
    gender: r.gender ?? null,
    sessionsCount: Number(r.sessions_count),
    totalMinutes: Math.round(Number(r.total_minutes)),
    avgTurns: Math.round(Number(r.avg_turns)),
    completionRate: Math.round(Number(r.completion_rate) || 0),
  }));

  const activeIds = new Set(activeRows.map((r) => r.studentId));

  const allStudentRows = await db
    .select({
      studentId: students.id,
      studentName: students.fullName,
      gender: students.gender,
      className: teacherStudents.className,
    })
    .from(teacherStudents)
    .innerJoin(students, eq(teacherStudents.studentId, students.id))
    .where(eq(teacherStudents.teacherId, id));

  const inactiveStudents = allStudentRows
    .filter((s) => !activeIds.has(s.studentId))
    .map((s) => ({
      studentId: s.studentId,
      studentName: s.studentName,
      gender: s.gender ?? null,
      className: s.className,
      studentUrl: `/web-app/student/${s.studentId}`,
      sessionsThisWeek: 0,
      lastSessionAt: null,
    }));

  const totalSessions = activeRows.reduce((sum, r) => sum + r.sessionsCount, 0);
  const activeCount = activeRows.length;

  res.json({
    totalStudents: studentIds.length,
    activeThisWeek: activeCount,
    inactiveThisWeek: inactiveStudents.length,
    totalSessionsThisWeek: totalSessions,
    avgSessionsPerActiveStudent:
      activeCount > 0
        ? Math.round((totalSessions / activeCount) * 10) / 10
        : 0,
    avgCompletionRate:
      activeCount > 0
        ? Math.round(
            activeRows.reduce((s, r) => s + r.completionRate, 0) / activeCount
          )
        : 0,
    activeRows: activeRows.sort((a, b) => b.sessionsCount - a.sessionsCount),
    inactiveStudents,
  });
});

// ─── POST /api/teachers/:id/create-class-assessment ──────────────────────────

router.post("/:id/create-class-assessment", async (req, res) => {
  const { id } = req.params;
  const { competenceId, assessmentType, questionCount } = req.body as {
    competenceId: string;
    assessmentType: "formative" | "pre_pilot" | "post_pilot";
    questionCount?: number;
  };

  if (!competenceId || !assessmentType) {
    res.status(400).json({ error: "competenceId and assessmentType required" });
    return;
  }

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: "Teacher not found" }); return; }

  const count_ = questionCount ?? (assessmentType === "formative" ? 3 : 5);
  const genType = assessmentType === "formative" ? "formative" : "bepc";

  let generated;
  try {
    generated = await generateAssessmentQuestions({
      competenceId,
      type: genType as "formative" | "bepc",
      questionCount: count_,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("not found")) {
      res.status(404).json({ error: msg });
    } else {
      res.status(502).json({ error: "Échec de la génération des questions." });
    }
    return;
  }

  const [assessment] = await db
    .insert(assessments)
    .values({
      type: assessmentType,
      subject: generated.subject,
      competenceId,
      createdByTeacherId: id,
      className: teacher.classAssignments[0] ?? "3ème",
      markdownText: generated.markdownText ?? null,
    })
    .returning();

  await db.insert(assessmentQuestions).values(
    generated.questions.map((q, i) => ({
      assessmentId: assessment.id,
      orderIndex: i,
      questionJson: q as unknown as {
        type: "mcq" | "open";
        question: string;
        choices?: string[];
        correctAnswer: string;
        explanation: string;
        competenceId: string;
        leconId: string | null;
        maxScore: number;
        bepcFormat: boolean;
      },
    }))
  );

  const [classAssessment] = await db
    .insert(classAssessments)
    .values({
      teacherId: id,
      assessmentId: assessment.id,
      className: teacher.classAssignments[0] ?? "3ème",
      competenceId,
      subject: generated.subject,
    })
    .returning();

  res.json({
    classAssessmentId: classAssessment.id,
    assessmentId: assessment.id,
    questionCount: generated.questions.length,
    totalPoints: generated.totalPoints,
    questions: generated.questions,
    markdownText: generated.markdownText,
  });
});

// ─── PATCH /api/teachers/:teacherId/students/:studentId/gender ────────────────

router.patch("/:teacherId/students/:studentId/gender", async (req, res) => {
  const { teacherId, studentId } = req.params;
  const { gender } = req.body as { gender: "F" | "M" | null };

  const [link] = await db
    .select()
    .from(teacherStudents)
    .where(
      and(
        eq(teacherStudents.teacherId, teacherId),
        eq(teacherStudents.studentId, studentId)
      )
    );

  if (!link) {
    res.status(403).json({ error: "Student not in your classes" });
    return;
  }

  await db
    .update(students)
    .set({ gender: gender ?? null })
    .where(eq(students.id, studentId));

  res.json({ studentId, gender: gender ?? null });
});

export default router;
