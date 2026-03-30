import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  assessments, assessmentQuestions, assessmentResponses,
  students, competences, lecons, schools, teacherStudents,
  classAssessments,
} from "@workspace/db/schema";
import { eq, inArray, and, sql } from "drizzle-orm";
import {
  GenerateAssessmentQuestionsBody,
  CreateAssessmentBody,
  SubmitAssessmentResponseBody,
} from "@workspace/api-zod";
import { requireSubscription } from "../middleware/subscriptionGate";
import { generateAssessmentQuestions } from "../lib/generateAssessmentQuestions";

const router: IRouter = Router();

// ─── POST /api/assessments/generate ──────────────────────────────────────────
// Claude generates questions. Returns JSON + Markdown. Does NOT save to DB.

router.post("/generate", async (req, res) => {
  const body = GenerateAssessmentQuestionsBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid request body" }); return; }

  const { competenceId, type, questionCount = 5 } = body.data;

  try {
    const result = await generateAssessmentQuestions({ competenceId, type, questionCount });
    if (result.competenceLibelle === undefined) {
      res.status(404).json({ error: `Competence not found: ${competenceId}` });
      return;
    }
    res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("not found")) {
      res.status(404).json({ error: msg });
    } else if (msg.includes("non-JSON")) {
      res.status(500).json({ error: "Erreur de génération — format invalide. Réessaie." });
    } else {
      req.log.error(err, "Assessment generation failed");
      res.status(500).json({ error: "Échec de la génération." });
    }
  }
});

// ─── GET /api/assessments/available ──────────────────────────────────────────
// Returns class assessments assigned to the student that they haven't yet completed.

router.get("/available", async (req, res) => {
  const { studentId, subject } = req.query as { studentId?: string; subject?: string };

  if (!studentId) {
    res.status(400).json({ error: "studentId required" });
    return;
  }

  const studentLinks = await db
    .select({
      className: teacherStudents.className,
      teacherId: teacherStudents.teacherId,
    })
    .from(teacherStudents)
    .where(eq(teacherStudents.studentId, studentId));

  if (studentLinks.length === 0) {
    res.json([]);
    return;
  }

  const classNames = studentLinks.map((l) => l.className);

  const conditions = [
    inArray(classAssessments.className, classNames),
    sql`${classAssessments.assessmentId} NOT IN (
      SELECT DISTINCT assessment_id
      FROM assessment_responses
      WHERE student_id = ${studentId}
    )`,
  ];
  if (subject) {
    conditions.push(eq(classAssessments.subject, subject));
  }

  const assigned = await db
    .select({
      classAssessmentId: classAssessments.id,
      assessmentId: classAssessments.assessmentId,
      subject: classAssessments.subject,
      competenceId: classAssessments.competenceId,
      className: classAssessments.className,
      assignedAt: classAssessments.assignedAt,
      type: assessments.type,
    })
    .from(classAssessments)
    .innerJoin(assessments, eq(classAssessments.assessmentId, assessments.id))
    .where(and(...conditions))
    .orderBy(sql`${classAssessments.assignedAt} desc`)
    .limit(10);

  res.json(assigned.map((a) => ({
    classAssessmentId: a.classAssessmentId,
    assessmentId: a.assessmentId,
    subject: a.subject,
    competenceId: a.competenceId ?? null,
    assessmentType: a.type,
    className: a.className,
    assignedAt: a.assignedAt?.toISOString() ?? null,
  })));
});

// ─── GET /api/assessments/:id ─────────────────────────────────────────────────
// Fetch an assessment's questions (for the student view).

router.get("/:id", async (req, res) => {
  const { id } = req.params;
  const [assessment] = await db
    .select()
    .from(assessments)
    .where(eq(assessments.id, id));

  if (!assessment) {
    res.status(404).json({ error: `Assessment not found: ${id}` });
    return;
  }

  const questionRows = await db
    .select()
    .from(assessmentQuestions)
    .where(eq(assessmentQuestions.assessmentId, id))
    .orderBy(assessmentQuestions.orderIndex);

  let competenceLibelle = "";
  if (assessment.competenceId) {
    const [comp] = await db
      .select()
      .from(competences)
      .where(eq(competences.id, assessment.competenceId));
    competenceLibelle = comp?.libelle ?? "";
  }

  res.json({
    assessmentId: assessment.id,
    type: assessment.type,
    subject: assessment.subject,
    competenceId: assessment.competenceId ?? null,
    competenceLibelle,
    className: assessment.className ?? null,
    questions: questionRows.map((q) => ({
      id: q.id,
      ...(q.questionJson as object),
    })),
  });
});

// ─── POST /api/assessments ────────────────────────────────────────────────────
// Persists a generated assessment to the DB.

router.post("/", async (req, res) => {
  const body = CreateAssessmentBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid request body" }); return; }

  const { type, subject, competenceId, createdByTeacherId, className,
          markdownText, questions } = body.data;

  const [assessment] = await db
    .insert(assessments)
    .values({
      type,
      subject,
      competenceId: competenceId ?? null,
      createdByTeacherId: createdByTeacherId ?? null,
      className: className ?? null,
      markdownText: markdownText ?? null,
    })
    .returning();

  const questionIds: string[] = [];

  if (questions.length > 0) {
    const inserted = await db.insert(assessmentQuestions).values(
      questions.map((q, i) => {
        // Strip the generated `id` field and normalize null → undefined
        // so the shape matches the DB JSONB type exactly.
        const { id: _id, choices, leconId, ...rest } = q as typeof q & { id?: string };
        const questionJson = {
          ...rest,
          choices: choices ?? undefined,
          leconId: leconId ?? null,
        };
        return {
          assessmentId: assessment.id,
          orderIndex: i,
          questionJson,
        };
      })
    ).returning();
    questionIds.push(...inserted.map((q) => q.id));
  }

  res.status(201).json({
    assessmentId: assessment.id,
    questionIds,
  });
});

// ─── POST /api/assessments/:id/respond ───────────────────────────────────────
// Student submits answers. MCQ auto-graded; open questions pending.

router.post("/:id/respond", requireSubscription, async (req, res) => {
  const id = req.params.id as string;
  const body = SubmitAssessmentResponseBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid request body" }); return; }

  const { studentId, responses } = body.data;

  const questionRows = await db
    .select()
    .from(assessmentQuestions)
    .where(eq(assessmentQuestions.assessmentId, id));

  if (questionRows.length === 0) {
    res.status(404).json({ error: `Assessment not found: ${id}` });
    return;
  }

  const qMap = new Map(questionRows.map((q) => [q.id, q]));

  const results: Array<{
    questionId: string;
    scoreAwarded: number | null;
    maxScore: number;
    isCorrect: boolean | null;
    explanation: string;
  }> = [];

  let totalScored = 0;
  let totalPossibleAutoGraded = 0;
  let pendingManualGrading = 0;

  const inserts: Array<{
    assessmentId: string;
    studentId: string;
    questionId: string;
    responseText: string;
    scoreAwarded: number | null;
    maxScore: number;
    gradedAt: Date | null;
  }> = [];

  for (const r of responses) {
    const q = qMap.get(r.questionId);
    if (!q) continue;

    const qData = q.questionJson as {
      type: string;
      correctAnswer: string;
      explanation: string;
      maxScore: number;
    };

    let scoreAwarded: number | null = null;
    let isCorrect: boolean | null = null;

    if (qData.type === "mcq") {
      isCorrect =
        r.responseText.trim().toUpperCase() ===
        qData.correctAnswer.trim().toUpperCase();
      scoreAwarded = isCorrect ? qData.maxScore : 0;
      totalScored += scoreAwarded;
      totalPossibleAutoGraded += qData.maxScore;
    } else {
      pendingManualGrading++;
    }

    results.push({
      questionId: r.questionId,
      scoreAwarded,
      maxScore: qData.maxScore,
      isCorrect,
      explanation: qData.explanation,
    });

    inserts.push({
      assessmentId: id,
      studentId,
      questionId: r.questionId,
      responseText: r.responseText,
      scoreAwarded,
      maxScore: qData.maxScore,
      gradedAt: qData.type === "mcq" ? new Date() : null,
    });
  }

  if (inserts.length > 0) {
    await db.insert(assessmentResponses).values(inserts);
  }

  res.json({
    assessmentId: id,
    studentId,
    totalScored,
    totalPossibleAutoGraded,
    pendingManualGrading,
    results,
  });
});

export default router;
