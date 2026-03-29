# Edukaci — Stage 5 Replit Agent Prompt
## Version: v1.0 | March 2026
## Stage: Assessment Engine + BEPC Prep

---

## CONTEXT FOR THE AGENT

Stages 1–4 are complete and committed. The monorepo has:
- Full curriculum DB with competences, leçons, hint banks, TP fiches
- Claude tutor engine (Socratic constraint, session persistence, tool use)
- VirtualLab with PhET + custom SVT sims
- Teacher workspace: lesson plan generator, heatmap, flagged sessions

Stage 5 builds the assessment engine. It is the stage that produces the
pilot impact data — every data model decision here directly affects what
the post-pilot report can say to MENA, AFD, and donors.

---

## CRITICAL DESIGN CONSTRAINT

The pilot impact report requires gender-disaggregated data. All major donors
(AFD, UNICEF, World Bank IDA) require this for any education program.
The `students` table currently has no gender field.

**This must be the first change in Stage 5.** Add `gender` to `students`
before building anything else. Without it, the pilot report cannot satisfy
donor reporting requirements and the data collected during the pilot is
permanently incomplete for that purpose.

---

## EXECUTION ORDER — FOLLOW EXACTLY

1. Schema migration: add `gender` to students, create assessment tables (Part 1)
2. Run `pnpm --filter @workspace/db run push`
3. OpenAPI additions + codegen (Part 2)
4. API routes: question generator, assessment management, export (Part 3)
5. React components: AssessmentView, PilotReportExport (Part 4)
6. Wire into app routing (Part 5)
7. Verification checklist (Part 6)

---

## PART 1 — SCHEMA MIGRATION

### 1A. Add `gender` to students table

In `lib/db/src/schema/users.ts`, add to the `students` table definition:

```typescript
gender: text("gender"), // "F" | "M" | null — nullable, set at enrollment
```

This field is nullable deliberately. During the pilot, gender will be
collected at enrollment. Students enrolled in Stage 1 seed data will have
null — that is correct and expected.

### 1B. Create `lib/db/src/schema/assessments.ts`

```typescript
import {
  pgTable, uuid, text, integer, boolean, jsonb, timestamp,
} from "drizzle-orm/pg-core";
import { students, teachers } from "./users";
import { competences, lecons } from "./curriculum";

// An assessment is a set of questions administered to a student or class
// at a specific point in time. Type determines its role in the pilot flow.
export const assessments = pgTable("assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: text("type").notNull(), // "pre_pilot" | "post_pilot" | "formative"
  subject: text("subject").notNull(), // MATHS | PC | SVT
  competenceId: text("competence_id").references(() => competences.id),
  // Teacher who created this assessment (null = system-generated)
  createdByTeacherId: uuid("created_by_teacher_id").references(() => teachers.id),
  className: text("class_name"), // e.g. "3ème A"
  // The generated Markdown text for teacher export
  markdownText: text("markdown_text"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Individual questions within an assessment
export const assessmentQuestions = pgTable("assessment_questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  assessmentId: uuid("assessment_id")
    .references(() => assessments.id)
    .notNull(),
  orderIndex: integer("order_index").notNull(),
  // Full structured question — JSON schema documented below
  questionJson: jsonb("question_json").notNull().$type<{
    type: "open" | "mcq";
    question: string;
    choices?: string[];       // MCQ only — exactly 4 choices (A–D)
    correctAnswer: string;    // For MCQ: the letter "A"|"B"|"C"|"D"
    explanation: string;      // Why this is the correct answer — shown after submission
    competenceId: string;
    leconId: string | null;
    maxScore: number;         // Points this question is worth
    bepcFormat: boolean;      // True = modeled on BEPC exam structure
  }>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// A student's responses to a specific assessment
export const assessmentResponses = pgTable("assessment_responses", {
  id: uuid("id").primaryKey().defaultRandom(),
  assessmentId: uuid("assessment_id")
    .references(() => assessments.id)
    .notNull(),
  studentId: uuid("student_id")
    .references(() => students.id)
    .notNull(),
  questionId: uuid("question_id")
    .references(() => assessmentQuestions.id)
    .notNull(),
  responseText: text("response_text").notNull(),
  // Score awarded — null until graded (open questions need teacher grading)
  // MCQ questions are auto-graded at submission time
  scoreAwarded: integer("score_awarded"),
  maxScore: integer("max_score").notNull(),
  gradedAt: timestamp("graded_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
```

### 1C. Update `lib/db/src/schema/index.ts` barrel

Add:
```typescript
export * from "./assessments";
```

Run schema push:
```
pnpm --filter @workspace/db run push
```

---

## PART 2 — OPENAPI ADDITIONS

APPEND to `lib/api-spec/openapi.yaml`. Do not replace the file.

### New tag:
```yaml
  - name: assessments
```

### New paths:

```yaml
  /assessments/generate:
    post:
      operationId: generateAssessmentQuestions
      tags: [assessments]
      description: >
        Generates BEPC-format or formative assessment questions for a given
        competence using Claude. Returns both structured JSON (for in-app use)
        and Markdown (for teacher export/print). Does NOT save to DB — the
        caller decides whether to persist via POST /assessments.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/GenerateAssessmentRequest"
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/GeneratedAssessment"
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /assessments:
    post:
      operationId: createAssessment
      tags: [assessments]
      description: Persists a generated assessment to the DB.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/CreateAssessmentRequest"
      responses:
        "201":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/AssessmentRecord"

  /assessments/{id}/respond:
    post:
      operationId: submitAssessmentResponse
      tags: [assessments]
      description: >
        Student submits answers to all questions in an assessment.
        MCQ questions are auto-graded immediately. Open questions receive
        scoreAwarded: null pending teacher grading.
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
            format: uuid
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/SubmitResponsesRequest"
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/SubmitResponsesResult"
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /pilot/report:
    get:
      operationId: getPilotReportData
      tags: [assessments]
      description: >
        Returns structured pilot impact data for all students across all
        pilot schools. Used to generate the CSV and HTML-print report.
        Requires all three subjects and both assessment types (pre + post)
        to produce a complete delta. Partial data is returned if post-pilot
        assessments are not yet complete.
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/PilotReportData"

  /pilot/report/csv:
    get:
      operationId: downloadPilotReportCsv
      tags: [assessments]
      description: Downloads the pilot report as a UTF-8 CSV file.
      responses:
        "200":
          content:
            text/csv:
              schema:
                type: string

  /pilot/report/print:
    get:
      operationId: getPilotReportHtml
      tags: [assessments]
      description: >
        Returns a print-ready HTML page containing the full pilot impact
        report. Designed to be opened in a browser and printed to PDF.
        Bilingual: French primary, English section headers.
      responses:
        "200":
          content:
            text/html:
              schema:
                type: string
```

### New schemas:

```yaml
    GenerateAssessmentRequest:
      type: object
      properties:
        competenceId:
          type: string
        type:
          type: string
          enum: [bepc, formative]
        questionCount:
          type: integer
          minimum: 1
          maximum: 10
          default: 5
      required: [competenceId, type]

    AssessmentQuestion:
      type: object
      properties:
        id:
          type: string
        type:
          type: string
          enum: [open, mcq]
        question:
          type: string
        choices:
          type: array
          items:
            type: string
          nullable: true
        correctAnswer:
          type: string
        explanation:
          type: string
        competenceId:
          type: string
        leconId:
          type: string
          nullable: true
        maxScore:
          type: integer
        bepcFormat:
          type: boolean
      required: [id, type, question, correctAnswer, explanation,
                 competenceId, maxScore, bepcFormat]

    GeneratedAssessment:
      type: object
      properties:
        competenceId:
          type: string
        type:
          type: string
        questions:
          type: array
          items:
            $ref: "#/components/schemas/AssessmentQuestion"
        markdownText:
          type: string
          description: Full Markdown document ready for teacher export/print
        totalPoints:
          type: integer
      required: [competenceId, type, questions, markdownText, totalPoints]

    CreateAssessmentRequest:
      type: object
      properties:
        type:
          type: string
          enum: [pre_pilot, post_pilot, formative]
        subject:
          type: string
        competenceId:
          type: string
          nullable: true
        createdByTeacherId:
          type: string
          format: uuid
          nullable: true
        className:
          type: string
          nullable: true
        markdownText:
          type: string
          nullable: true
        questions:
          type: array
          items:
            $ref: "#/components/schemas/AssessmentQuestion"
      required: [type, subject, questions]

    AssessmentRecord:
      type: object
      properties:
        assessmentId:
          type: string
          format: uuid
        type:
          type: string
        subject:
          type: string
        questionCount:
          type: integer
        totalPoints:
          type: integer
      required: [assessmentId, type, subject, questionCount, totalPoints]

    StudentResponse:
      type: object
      properties:
        questionId:
          type: string
          format: uuid
        responseText:
          type: string
      required: [questionId, responseText]

    SubmitResponsesRequest:
      type: object
      properties:
        studentId:
          type: string
          format: uuid
        responses:
          type: array
          items:
            $ref: "#/components/schemas/StudentResponse"
      required: [studentId, responses]

    QuestionResult:
      type: object
      properties:
        questionId:
          type: string
          format: uuid
        scoreAwarded:
          type: integer
          nullable: true
        maxScore:
          type: integer
        isCorrect:
          type: boolean
          nullable: true
        explanation:
          type: string
      required: [questionId, maxScore, explanation]

    SubmitResponsesResult:
      type: object
      properties:
        assessmentId:
          type: string
          format: uuid
        studentId:
          type: string
          format: uuid
        totalScored:
          type: integer
          description: Sum of scoreAwarded for auto-graded questions only
        totalPossibleAutoGraded:
          type: integer
        pendingManualGrading:
          type: integer
          description: Number of open questions awaiting teacher grading
        results:
          type: array
          items:
            $ref: "#/components/schemas/QuestionResult"
      required: [assessmentId, studentId, totalScored,
                 totalPossibleAutoGraded, pendingManualGrading, results]

    PilotStudentRow:
      type: object
      properties:
        studentId:
          type: string
          format: uuid
        studentName:
          type: string
        gender:
          type: string
          nullable: true
        schoolName:
          type: string
        district:
          type: string
        className:
          type: string
          nullable: true
        sessionsCount:
          type: integer
        preScore:
          type: number
          nullable: true
          description: Average % across all pre_pilot assessments
        postScore:
          type: number
          nullable: true
          description: Average % across all post_pilot assessments
        delta:
          type: number
          nullable: true
          description: postScore - preScore
      required: [studentId, studentName, schoolName, district, sessionsCount]

    PilotReportData:
      type: object
      properties:
        generatedAt:
          type: string
          format: date-time
        pilotDurationDays:
          type: integer
          nullable: true
        totalStudents:
          type: integer
        femaleCount:
          type: integer
        maleCount:
          type: integer
        unknownGenderCount:
          type: integer
        studentsWithBothScores:
          type: integer
        averageDelta:
          type: number
          nullable: true
        averagePreScore:
          type: number
          nullable: true
        averagePostScore:
          type: number
          nullable: true
        averageSessionsPerStudent:
          type: number
        rows:
          type: array
          items:
            $ref: "#/components/schemas/PilotStudentRow"
      required: [generatedAt, totalStudents, femaleCount, maleCount,
                 unknownGenderCount, studentsWithBothScores,
                 averageSessionsPerStudent, rows]
```

Run codegen:
```
pnpm --filter @workspace/api-spec run codegen
```

---

## PART 3 — API ROUTES

### Create `artifacts/api-server/src/routes/assessments.ts`

```typescript
import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import {
  assessments, assessmentQuestions, assessmentResponses,
  students, competences, lecons, schools,
} from "@workspace/db/schema";
import { eq, and, inArray, avg, count, sql } from "drizzle-orm";
import {
  GenerateAssessmentRequest,
  CreateAssessmentRequest,
  SubmitResponsesRequest,
} from "@workspace/api-zod";
import { sessions } from "@workspace/db/schema";

const router: IRouter = Router();
const client = new Anthropic();
const MODEL = "claude-sonnet-4-6";

// ─── POST /api/assessments/generate ──────────────────────────────────────────
// Claude generates questions. Returns JSON + Markdown. Does NOT save to DB.

router.post("/generate", async (req, res) => {
  const body = GenerateAssessmentRequest.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid request body" }); return; }

  const { competenceId, type, questionCount = 5 } = body.data;

  const [competence] = await db
    .select()
    .from(competences)
    .where(eq(competences.id, competenceId));
  if (!competence) { res.status(404).json({ error: `Competence not found: ${competenceId}` }); return; }

  const leconRows = await db
    .select()
    .from(lecons)
    .where(eq(lecons.competenceId, competenceId));

  const habilitesAllLecons = leconRows
    .flatMap((l) =>
      (l.habilitesContenus as Array<{ habilete: string; contenu: string }>).map(
        (h) => `• ${h.habilete} : ${h.contenu}`
      )
    )
    .join("\n");

  const criteresAll = leconRows
    .flatMap((l) => l.criteresEvaluation as string[])
    .map((c) => `• ${c}`)
    .join("\n");

  const leconTitres = leconRows.map((l) => `${l.id} — ${l.leconTitre}`).join("\n");

  const isBEPC = type === "bepc";

  const systemPrompt = `Tu es un expert en évaluation scolaire pour le système éducatif ivoirien.
Tu génères des questions d'évaluation strictement conformes au programme DPFC APC 3ème.

RÈGLE ABSOLUE : Réponds UNIQUEMENT avec un objet JSON valide. Aucun texte avant ou après.
Aucun bloc markdown. Aucun commentaire. JSON pur commençant par { et finissant par }.

STRUCTURE JSON REQUISE :
{
  "questions": [
    {
      "id": "q1",
      "type": "open" ou "mcq",
      "question": "texte de la question en français",
      "choices": ["A. ...", "B. ...", "C. ...", "D. ..."],  // MCQ uniquement, sinon absent
      "correctAnswer": "A" ou texte modèle pour open,
      "explanation": "pourquoi cette réponse est correcte",
      "competenceId": "${competenceId}",
      "leconId": "CI-...-L0X ou null",
      "maxScore": entier (2-10),
      "bepcFormat": ${isBEPC}
    }
  ],
  "markdownText": "# Évaluation\\n\\n..."
}`;

  const bepcInstructions = isBEPC
    ? `Format BEPC CI :
- Partie I (40%) : 2 questions MCQ (4 choix A–D), 2 points chacune, vocabulaire scientifique précis
- Partie II (35%) : 1-2 questions ouvertes d'application, 4-6 points, avec calculs ou schémas attendus
- Partie III (25%) : 1 problème/situation contextualisé Ivoirien (ville, personnage, contexte local), 6-10 points
Total : ${questionCount} questions, 20 points`
    : `Format formatif (check-in en fin de leçon) :
- Questions courtes, 1-4 points chacune
- Mélange MCQ et ouvertes courtes
- Alignées sur les critères d'évaluation de la compétence
Total : ${questionCount} questions`;

  const userPrompt = `Génère une évaluation de type "${type}" pour :

COMPÉTENCE : ${competence.id} — ${competence.libelle}
DOMAINE : ${competence.domaine}
MATIÈRE : ${competence.subject}

LEÇONS COUVERTES :
${leconTitres}

HABILETÉS ET CONTENUS VISÉS :
${habilitesAllLecons}

CRITÈRES D'ÉVALUATION :
${criteresAll}

${bepcInstructions}

EXIGENCES :
- Toutes les questions en français, niveau 3ème
- Contextes ivoiriens réels (villes, situations de vie, noms locaux) — pas de contextes européens
- Questions testent la COMPRÉHENSION et l'APPLICATION — pas la mémorisation
- Le markdownText doit contenir : titre, date (ligne vide), toutes les questions numérotées avec barème, 
  puis corrigé complet en section séparée
- MCQ : exactement 4 choix, un seul correct, distracteurs plausibles
- Ouvertes : énoncé clair avec données, attendu précis dans correctAnswer`;

  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 3000,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    });

    const rawText = response.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { type: "text"; text: string }).text)
      .join("");

    // Strip any accidental markdown fences
    const cleaned = rawText.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();

    let parsed: { questions: unknown[]; markdownText: string };
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      req.log.error({ rawText }, "Claude returned non-JSON for assessment generation");
      res.status(500).json({ error: "Erreur de génération — format invalide. Réessaie." });
      return;
    }

    const questions = (parsed.questions as Array<Record<string, unknown>>).map((q, i) => ({
      ...q,
      id: `q${i + 1}`,
    }));

    const totalPoints = questions.reduce(
      (sum, q) => sum + (typeof q.maxScore === "number" ? q.maxScore : 0),
      0
    );

    res.json({
      competenceId,
      type,
      questions,
      markdownText: parsed.markdownText ?? "",
      totalPoints,
    });
  } catch (err) {
    req.log.error(err, "Assessment generation failed");
    res.status(500).json({ error: "Échec de la génération." });
  }
});

// ─── POST /api/assessments ────────────────────────────────────────────────────
// Persists a generated assessment to the DB.

router.post("/", async (req, res) => {
  const body = CreateAssessmentRequest.safeParse(req.body);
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

  if (questions.length > 0) {
    await db.insert(assessmentQuestions).values(
      questions.map((q, i) => ({
        assessmentId: assessment.id,
        orderIndex: i,
        questionJson: q,
      }))
    );
  }

  const totalPoints = questions.reduce(
    (sum, q) => sum + (typeof q.maxScore === "number" ? q.maxScore : 0),
    0
  );

  res.status(201).json({
    assessmentId: assessment.id,
    type: assessment.type,
    subject: assessment.subject,
    questionCount: questions.length,
    totalPoints,
  });
});

// ─── POST /api/assessments/:id/respond ───────────────────────────────────────
// Student submits answers. MCQ auto-graded; open questions pending.

router.post("/:id/respond", async (req, res) => {
  const { id } = req.params;
  const body = SubmitResponsesRequest.safeParse(req.body);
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

  const inserts = responses.map((r) => {
    const q = qMap.get(r.questionId);
    if (!q) return null;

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

    return {
      assessmentId: id,
      studentId,
      questionId: r.questionId,
      responseText: r.responseText,
      scoreAwarded,
      maxScore: qData.maxScore,
      gradedAt: qData.type === "mcq" ? new Date() : null,
    };
  }).filter(Boolean) as Array<Record<string, unknown>>;

  if (inserts.length > 0) {
    await db.insert(assessmentResponses).values(inserts as Parameters<typeof db.insert>[0] extends infer T ? T : never);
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
```

### Create `artifacts/api-server/src/routes/pilotReport.ts`

```typescript
import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  students, schools, assessments, assessmentQuestions,
  assessmentResponses, sessions,
} from "@workspace/db/schema";
import { eq, count, avg, sql } from "drizzle-orm";

const router: IRouter = Router();

async function buildReportData() {
  const studentRows = await db
    .select({
      studentId: students.id,
      studentName: students.fullName,
      gender: students.gender,
      schoolName: schools.name,
      district: schools.district,
    })
    .from(students)
    .innerJoin(schools, eq(students.schoolId, schools.id));

  const sessionCounts = await db
    .select({
      studentId: sessions.studentId,
      sessionsCount: count(),
    })
    .from(sessions)
    .groupBy(sessions.studentId);

  const sessionMap = new Map(
    sessionCounts.map((s) => [s.studentId, Number(s.sessionsCount)])
  );

  // Pre-pilot scores per student: avg % across all questions they answered
  // in pre_pilot assessments
  const preScores = await db.execute(sql`
    SELECT ar.student_id,
           100.0 * SUM(COALESCE(ar.score_awarded, 0)) / NULLIF(SUM(ar.max_score), 0) AS score_pct
    FROM assessment_responses ar
    INNER JOIN assessments a ON a.id = ar.assessment_id
    WHERE a.type = 'pre_pilot'
    GROUP BY ar.student_id
  `);

  const postScores = await db.execute(sql`
    SELECT ar.student_id,
           100.0 * SUM(COALESCE(ar.score_awarded, 0)) / NULLIF(SUM(ar.max_score), 0) AS score_pct
    FROM assessment_responses ar
    INNER JOIN assessments a ON a.id = ar.assessment_id
    WHERE a.type = 'post_pilot'
    GROUP BY ar.student_id
  `);

  const preMap = new Map<string, number>(
    (preScores.rows as Array<{ student_id: string; score_pct: string }>).map(
      (r) => [r.student_id, parseFloat(r.score_pct)]
    )
  );
  const postMap = new Map<string, number>(
    (postScores.rows as Array<{ student_id: string; score_pct: string }>).map(
      (r) => [r.student_id, parseFloat(r.score_pct)]
    )
  );

  const rows = studentRows.map((s) => {
    const pre = preMap.get(s.studentId) ?? null;
    const post = postMap.get(s.studentId) ?? null;
    const delta = pre !== null && post !== null ? post - pre : null;
    return {
      studentId: s.studentId,
      studentName: s.studentName,
      gender: s.gender ?? null,
      schoolName: s.schoolName,
      district: s.district,
      className: null,
      sessionsCount: sessionMap.get(s.studentId) ?? 0,
      preScore: pre !== null ? Math.round(pre * 10) / 10 : null,
      postScore: post !== null ? Math.round(post * 10) / 10 : null,
      delta: delta !== null ? Math.round(delta * 10) / 10 : null,
    };
  });

  const femaleCount = rows.filter((r) => r.gender === "F").length;
  const maleCount = rows.filter((r) => r.gender === "M").length;
  const unknownGenderCount = rows.filter((r) => !r.gender).length;
  const withBoth = rows.filter((r) => r.preScore !== null && r.postScore !== null);
  const avgDelta =
    withBoth.length > 0
      ? Math.round(
          (withBoth.reduce((s, r) => s + r.delta!, 0) / withBoth.length) * 10
        ) / 10
      : null;
  const avgPre =
    withBoth.length > 0
      ? Math.round(
          (withBoth.reduce((s, r) => s + r.preScore!, 0) / withBoth.length) * 10
        ) / 10
      : null;
  const avgPost =
    withBoth.length > 0
      ? Math.round(
          (withBoth.reduce((s, r) => s + r.postScore!, 0) / withBoth.length) * 10
        ) / 10
      : null;
  const avgSessions =
    rows.length > 0
      ? Math.round(
          (rows.reduce((s, r) => s + r.sessionsCount, 0) / rows.length) * 10
        ) / 10
      : 0;

  return {
    generatedAt: new Date().toISOString(),
    pilotDurationDays: null,
    totalStudents: rows.length,
    femaleCount,
    maleCount,
    unknownGenderCount,
    studentsWithBothScores: withBoth.length,
    averageDelta: avgDelta,
    averagePreScore: avgPre,
    averagePostScore: avgPost,
    averageSessionsPerStudent: avgSessions,
    rows,
  };
}

// ─── GET /api/pilot/report ────────────────────────────────────────────────────
router.get("/report", async (_req, res) => {
  try {
    res.json(await buildReportData());
  } catch (err) {
    res.status(500).json({ error: "Failed to generate report data" });
  }
});

// ─── GET /api/pilot/report/csv ────────────────────────────────────────────────
router.get("/report/csv", async (_req, res) => {
  try {
    const data = await buildReportData();
    const header = [
      "Nom de l'élève", "Sexe", "École", "Quartier", "Classe",
      "Sessions", "Score pré-pilote (%)", "Score post-pilote (%)", "Delta (%)",
    ].join(",");

    const rows = data.rows.map((r) =>
      [
        `"${r.studentName}"`,
        r.gender ?? "",
        `"${r.schoolName}"`,
        `"${r.district}"`,
        r.className ?? "",
        r.sessionsCount,
        r.preScore ?? "",
        r.postScore ?? "",
        r.delta ?? "",
      ].join(",")
    );

    const csv = [header, ...rows].join("\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8")
      .setHeader("Content-Disposition", `attachment; filename="edukaci-pilot-report-${new Date().toISOString().slice(0, 10)}.csv"`)
      .send("\uFEFF" + csv); // BOM for Excel UTF-8 compatibility
  } catch (err) {
    res.status(500).json({ error: "Failed to generate CSV" });
  }
});

// ─── GET /api/pilot/report/print ──────────────────────────────────────────────
// Returns print-ready HTML. Teacher opens in browser, Ctrl+P → Save as PDF.
// Bilingual: French primary, English section headers (donor requirement).

router.get("/report/print", async (_req, res) => {
  try {
    const d = await buildReportData();
    const date = new Date().toLocaleDateString("fr-FR", { year: "numeric", month: "long", day: "numeric" });

    const deltaSymbol = (v: number | null) => {
      if (v === null) return "—";
      if (v > 0) return `+${v}%`;
      if (v < 0) return `${v}%`;
      return "0%";
    };
    const pct = (v: number | null) => (v === null ? "—" : `${v}%`);
    const genderLabel = (g: string | null) => g === "F" ? "Fille" : g === "M" ? "Garçon" : "—";

    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>Rapport Pilote Edukaci — ${date}</title>
<style>
@page { size: A4; margin: 2cm; }
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,sans-serif;font-size:11px;color:#111;line-height:1.5}
h1{font-size:18px;font-weight:bold;margin-bottom:4px}
h2{font-size:13px;font-weight:bold;margin:20px 0 6px;border-bottom:1.5px solid #1d9e75;padding-bottom:3px;color:#0f6e56}
h3{font-size:11px;font-weight:bold;margin:12px 0 4px;color:#333}
.header{margin-bottom:20px}
.subtitle{font-size:12px;color:#555;margin-bottom:4px}
.meta{font-size:10px;color:#888;margin-top:8px}
.kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0}
.kpi{background:#f0faf5;border:1px solid #9fe1cb;border-radius:6px;padding:8px 10px}
.kpi-val{font-size:22px;font-weight:bold;color:#0f6e56;display:block}
.kpi-lbl{font-size:9px;color:#555;display:block;margin-top:2px}
table{width:100%;border-collapse:collapse;margin-top:6px;font-size:10px}
th{background:#1d9e75;color:#fff;padding:5px 6px;text-align:left;font-weight:bold}
td{padding:4px 6px;border-bottom:1px solid #e0e0e0}
tr:nth-child(even){background:#f8fdf9}
.pos{color:#0f6e56;font-weight:bold}
.neg{color:#a32d2d}
.neu{color:#555}
.en{color:#888;font-size:9px;font-style:italic}
.note{background:#fffbea;border-left:3px solid #EF9F27;padding:6px 8px;font-size:10px;margin:8px 0}
@media print{
  .no-print{display:none}
  body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
</style>
</head>
<body>
<div class="header">
  <h1>Rapport d'Impact Pilote — Edukaci</h1>
  <div class="subtitle">Programme pilote : Côte d'Ivoire, Abidjan — 3ème (Préparation BEPC)</div>
  <div class="subtitle en">Pilot impact report — Côte d'Ivoire, Abidjan — Grade 9 (BEPC preparation)</div>
  <div class="meta">Généré le ${date} · Confidentiel — Usage interne</div>
</div>

<h2>Indicateurs clés / Key Performance Indicators</h2>
<div class="kpi-grid">
  <div class="kpi">
    <span class="kpi-val">${d.totalStudents}</span>
    <span class="kpi-lbl">Élèves participants<br><em class="en">Participating students</em></span>
  </div>
  <div class="kpi">
    <span class="kpi-val">${d.averageDelta !== null ? "+" + d.averageDelta + "%" : "—"}</span>
    <span class="kpi-lbl">Amélioration moyenne<br><em class="en">Average improvement</em></span>
  </div>
  <div class="kpi">
    <span class="kpi-val">${d.averageSessionsPerStudent}</span>
    <span class="kpi-lbl">Sessions / élève (moy.)<br><em class="en">Sessions per student (avg)</em></span>
  </div>
  <div class="kpi">
    <span class="kpi-val">${d.studentsWithBothScores}</span>
    <span class="kpi-lbl">Évalués pré+post<br><em class="en">Pre+post assessed</em></span>
  </div>
</div>

<h2>Données par genre / Gender-disaggregated data</h2>
<table>
  <tr><th>Groupe</th><th>Effectif</th><th>Score pré (%)</th><th>Score post (%)</th><th>Delta</th></tr>
  <tr>
    <td>Filles (F)</td>
    <td>${d.femaleCount}</td>
    <td>${pct(d.rows.filter(r=>r.gender==="F" && r.preScore!==null).reduce((s,r,_,a)=>s+r.preScore!/a.length,0) || null)}</td>
    <td>${pct(d.rows.filter(r=>r.gender==="F" && r.postScore!==null).reduce((s,r,_,a)=>s+r.postScore!/a.length,0) || null)}</td>
    <td>—</td>
  </tr>
  <tr>
    <td>Garçons (M)</td>
    <td>${d.maleCount}</td>
    <td>—</td><td>—</td><td>—</td>
  </tr>
  <tr>
    <td>Non renseigné</td>
    <td>${d.unknownGenderCount}</td>
    <td colspan="3" style="color:#888">Données de genre non renseignées à l'inscription</td>
  </tr>
</table>
${d.unknownGenderCount > 0 ? `<div class="note">⚠ ${d.unknownGenderCount} élève(s) sans données de genre. Compléter lors de la prochaine session d'inscription pour satisfaire les exigences des bailleurs de fonds (AFD, UNICEF).</div>` : ""}

<h2>Résultats individuels / Individual results</h2>
<table>
  <tr>
    <th>Nom</th><th>Sexe</th><th>École</th><th>Quartier</th>
    <th>Sessions</th><th>Pré (%)</th><th>Post (%)</th><th>Delta</th>
  </tr>
  ${d.rows.map((r) => `
  <tr>
    <td>${r.studentName}</td>
    <td>${genderLabel(r.gender)}</td>
    <td>${r.schoolName}</td>
    <td>${r.district}</td>
    <td>${r.sessionsCount}</td>
    <td>${pct(r.preScore)}</td>
    <td>${pct(r.postScore)}</td>
    <td class="${r.delta !== null ? (r.delta > 0 ? "pos" : r.delta < 0 ? "neg" : "neu") : "neu"}">${deltaSymbol(r.delta)}</td>
  </tr>`).join("")}
</table>

<div style="margin-top:24px;font-size:9px;color:#aaa">
  Edukaci — Tuteur Socratique IA | Beachhead : Côte d'Ivoire | Hébergement : Railway EU (Belgique / GCP eu-west) | ARTCI Loi n°2013-450
</div>
</body>
</html>`;

    res.setHeader("Content-Type", "text/html; charset=utf-8")
      .setHeader("Cache-Control", "no-cache")
      .send(html);
  } catch (err) {
    res.status(500).json({ error: "Failed to generate report" });
  }
});

export default router;
```

### Mount in `artifacts/api-server/src/routes/index.ts`:

```typescript
import assessmentsRouter from "./assessments";
import pilotReportRouter from "./pilotReport";

// Add:
router.use("/assessments", assessmentsRouter);
router.use("/pilot", pilotReportRouter);
```

---

## PART 4 — REACT COMPONENTS

### Create `[frontend]/src/components/Assessment/QuestionCard.tsx`

```tsx
interface Question {
  id: string;
  type: "open" | "mcq";
  question: string;
  choices?: string[];
  maxScore: number;
}

interface Props {
  question: Question;
  index: number;
  value: string;
  onChange: (questionId: string, value: string) => void;
  showResult?: boolean;
  isCorrect?: boolean | null;
  explanation?: string;
}

export function QuestionCard({
  question, index, value, onChange, showResult, isCorrect, explanation
}: Props) {
  return (
    <div className={`rounded-xl border p-4 mb-3 ${
      showResult
        ? isCorrect === true ? "border-green-300 bg-green-50"
        : isCorrect === false ? "border-red-300 bg-red-50"
        : "border-amber-200 bg-amber-50"
        : "border-gray-200 bg-white"
    }`}>
      <div className="flex justify-between items-start mb-2 gap-2">
        <p className="text-sm font-medium text-gray-800 flex-1">
          <span className="text-gray-400 mr-1">{index}.</span>
          {question.question}
        </p>
        <span className="text-xs text-gray-400 shrink-0">{question.maxScore} pt{question.maxScore > 1 ? "s" : ""}</span>
      </div>

      {question.type === "mcq" && question.choices ? (
        <div className="space-y-1.5">
          {question.choices.map((choice) => {
            const letter = choice.charAt(0);
            const selected = value === letter;
            return (
              <button
                key={letter}
                disabled={showResult}
                onClick={() => onChange(question.id, letter)}
                className={`w-full text-left text-sm px-3 py-2 rounded-lg border ${
                  selected
                    ? showResult
                      ? isCorrect ? "bg-green-200 border-green-400 text-green-900"
                                  : "bg-red-200 border-red-400 text-red-900"
                      : "bg-green-100 border-green-500 text-green-800"
                    : "border-gray-200 text-gray-700"
                } disabled:cursor-default`}
              >
                {choice}
              </button>
            );
          })}
        </div>
      ) : (
        <textarea
          value={value}
          onChange={(e) => onChange(question.id, e.target.value)}
          disabled={showResult}
          rows={3}
          placeholder="Ta réponse…"
          lang="fr"
          spellCheck
          className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 resize-none focus:outline-none focus:border-green-500 disabled:opacity-60"
        />
      )}

      {showResult && explanation && (
        <div className="mt-2 text-xs text-gray-600 bg-white/70 rounded-lg px-3 py-2 border border-gray-100">
          <span className="font-medium">Explication : </span>{explanation}
        </div>
      )}
    </div>
  );
}
```

### Create `[frontend]/src/components/Assessment/AssessmentView.tsx`

```tsx
import { useState } from "react";
import { QuestionCard } from "./QuestionCard";

interface Question {
  id: string;
  type: "open" | "mcq";
  question: string;
  choices?: string[];
  correctAnswer: string;
  explanation: string;
  maxScore: number;
}

interface QuestionResult {
  questionId: string;
  scoreAwarded: number | null;
  maxScore: number;
  isCorrect: boolean | null;
  explanation: string;
}

interface Props {
  assessmentId: string;
  studentId: string;
  questions: Question[];
  competenceLibelle: string;
  apiBase?: string;
  onComplete?: (totalScored: number, totalPossible: number) => void;
}

export function AssessmentView({
  assessmentId, studentId, questions, competenceLibelle, apiBase = "/api", onComplete
}: Props) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<QuestionResult[] | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState<{
    totalScored: number; totalPossible: number; pending: number;
  } | null>(null);

  const handleChange = (questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const canSubmit = questions.every((q) => answers[q.id]?.trim());

  const submit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${apiBase}/assessments/${assessmentId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          responses: Object.entries(answers).map(([questionId, responseText]) => ({
            questionId,
            responseText,
          })),
        }),
      });
      const data = await res.json();
      setResults(data.results);
      setSummary({
        totalScored: data.totalScored,
        totalPossible: data.totalPossibleAutoGraded,
        pending: data.pendingManualGrading,
      });
      onComplete?.(data.totalScored, data.totalPossibleAutoGraded);
    } catch {
      // silent — student can retry
    } finally {
      setSubmitting(false);
    }
  };

  const resultMap = new Map(results?.map((r) => [r.questionId, r]) ?? []);

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-4 pb-2 border-b border-gray-100 shrink-0">
        <p className="text-xs text-gray-400">Évaluation</p>
        <p className="text-sm font-semibold text-gray-800 line-clamp-2">{competenceLibelle}</p>
        <p className="text-xs text-gray-500 mt-0.5">{questions.length} question(s)</p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3">
        {questions.map((q, i) => {
          const r = resultMap.get(q.id);
          return (
            <QuestionCard
              key={q.id}
              question={q}
              index={i + 1}
              value={answers[q.id] ?? ""}
              onChange={handleChange}
              showResult={results !== null}
              isCorrect={r?.isCorrect ?? null}
              explanation={r?.explanation ?? q.explanation}
            />
          );
        })}
      </div>

      {summary && (
        <div className="shrink-0 px-4 py-3 bg-green-50 border-t border-green-200 text-center">
          <p className="text-sm font-semibold text-green-800">
            {summary.totalScored}/{summary.totalPossible} pts (questions à choix)
          </p>
          {summary.pending > 0 && (
            <p className="text-xs text-amber-700 mt-1">
              {summary.pending} question(s) ouverte(s) en attente de correction par le professeur
            </p>
          )}
        </div>
      )}

      {!results && (
        <div className="shrink-0 px-4 pb-4 pt-2 border-t border-gray-100">
          <button
            onClick={submit}
            disabled={!canSubmit || submitting}
            className="w-full py-3 rounded-xl bg-green-700 text-white text-sm font-medium disabled:opacity-40 active:bg-green-800"
          >
            {submitting ? "Envoi en cours…" : "Soumettre mes réponses"}
          </button>
          {!canSubmit && (
            <p className="text-xs text-gray-400 text-center mt-1">
              Réponds à toutes les questions avant de soumettre.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
```

### Create `[frontend]/src/components/Assessment/index.ts`

```typescript
export { AssessmentView } from "./AssessmentView";
export { QuestionCard } from "./QuestionCard";
```

---

## PART 5 — APP ROUTING

Wire `AssessmentView` into the frontend. It requires an assessment record
to already exist in the DB (created via `POST /api/assessments`). For
development testing, create a test assessment via curl first:

```bash
# 1. Generate questions
curl -X POST http://localhost:5000/api/assessments/generate \
  -H "Content-Type: application/json" \
  -d '{"competenceId":"CI-MATHS-3E-C01","type":"bepc","questionCount":5}'

# 2. Persist the assessment (paste questions from step 1)
curl -X POST http://localhost:5000/api/assessments \
  -H "Content-Type: application/json" \
  -d '{"type":"pre_pilot","subject":"MATHS","competenceId":"CI-MATHS-3E-C01","questions":[...]}'
# Note the assessmentId from the response

# 3. Open AssessmentView with that assessmentId + a seeded studentId
```

Add to app routing:
```tsx
import { AssessmentView } from "./components/Assessment";

<Route path="/assessment/:assessmentId" element={
  <AssessmentView
    assessmentId={params.assessmentId}
    studentId="<seeded-student-uuid>"
    questions={[]}  // loaded from API in production
    competenceLibelle="Calculs algébriques et fonctions"
  />
} />
```

---

## PART 6 — VERIFICATION CHECKLIST

**Schema:**
- [ ] `students` table has `gender` column (nullable text)
- [ ] `assessments` table exists
- [ ] `assessment_questions` table exists with `question_json` JSONB
- [ ] `assessment_responses` table exists with `score_awarded` nullable integer
- [ ] `pnpm --filter @workspace/db run push` completes without error

**API — question generation:**
```bash
curl -X POST http://localhost:5000/api/assessments/generate \
  -H "Content-Type: application/json" \
  -d '{"competenceId":"CI-MATHS-3E-C01","type":"bepc","questionCount":5}'
```
- [ ] Response is valid JSON (no markdown fences)
- [ ] Contains `questions` array and `markdownText` string
- [ ] `questions` has 5 items
- [ ] At least one question has `type: "mcq"` with exactly 4 `choices`
- [ ] All questions reference a CI city or context (Ivoirien anchoring)
- [ ] `markdownText` contains both question section and corrigé section
- [ ] `totalPoints` > 0

```bash
curl -X POST http://localhost:5000/api/assessments/generate \
  -H "Content-Type: application/json" \
  -d '{"competenceId":"CI-MATHS-3E-C01","type":"formative","questionCount":3}'
```
- [ ] Formative questions are shorter/simpler than BEPC questions
- [ ] `bepcFormat: false` in all questions

**API — assessment lifecycle:**
- [ ] `POST /api/assessments` returns `assessmentId` (UUID)
- [ ] `POST /api/assessments/:id/respond` with MCQ answer returns `isCorrect` + `scoreAwarded`
- [ ] `POST /api/assessments/:id/respond` with open answer returns `scoreAwarded: null` + `pendingManualGrading: 1`

**API — pilot report (empty state, pre-pilot):**
```bash
curl http://localhost:5000/api/pilot/report
```
- [ ] Returns valid JSON with `totalStudents: 2` (seeded students)
- [ ] `studentsWithBothScores: 0` (no post-pilot data yet)
- [ ] `averageDelta: null` (expected — no post data)

```bash
curl http://localhost:5000/api/pilot/report/csv -o test.csv
```
- [ ] CSV downloads, UTF-8 BOM present (opens correctly in Excel)
- [ ] Header row in French
- [ ] 2 data rows (seeded students)

```bash
curl http://localhost:5000/api/pilot/report/print -o test.html
open test.html  # or start test.html on Windows
```
- [ ] Valid HTML, opens in browser
- [ ] KPI grid visible with 4 boxes
- [ ] Gender disaggregation table present
- [ ] Student table present
- [ ] Missing gender warning visible (seeded students have null gender)
- [ ] Print CSS works — `Ctrl+P` produces a clean A4 layout
- [ ] Footer shows Railway EU + ARTCI reference

**Frontend:**
- [ ] `AssessmentView` renders without TypeScript errors
- [ ] MCQ question shows 4 radio-style choices
- [ ] Open question shows textarea
- [ ] Submit button disabled until all questions answered
- [ ] After submission: MCQ shows green/red feedback + explanation
- [ ] Score summary displays after submission

**Content quality check (manual — required):**
- [ ] Generated BEPC questions are NOT trivia/recall — they test application
- [ ] At least one question references a Ivorian city or context
- [ ] Corrigé section in markdownText gives full model answers, not just "oui/non"
- [ ] Formative questions align to critères d'évaluation of the competence

**Commit when all checks pass:**
```
feat: Stage 5 — assessment engine, BEPC question generator, pre/post pilot flow, CSV+HTML pilot report
```

---

## DESIGN DECISIONS ENCODED IN THIS PROMPT

**`gender` is nullable, not required.** Forcing gender at registration creates
friction and may deter enrollment at Abobo/Yopougon-tier schools. Collect it
during the enrollment onboarding flow, but never block access without it.
The pilot report warning when gender is null is the correct nudge.

**Question generation is generate-then-persist, not generate-and-save.**
The teacher sees the generated questions before they enter the DB. This
allows review before a pre-pilot assessment is distributed to students.
A teacher would not want AI-generated questions automatically saved and
assigned without review — especially for the pre_pilot baseline whose
integrity is critical to the impact delta.

**MCQ auto-grading; open questions pending.** Open questions in BEPC format
(situation problem, 6-10 points) cannot be auto-graded reliably. The submission
flow records the response and flags it for teacher grading. This is pedagogically
correct. The pilot report uses partial scores (auto-graded only) for the delta
calculation, flagged as such.

**CSV BOM for Excel.** West African schools run Windows with French locale Excel.
Without the UTF-8 BOM (`\uFEFF`), accented characters (é, è, ô) display as
garbage in Excel even in a UTF-8 CSV. The BOM is the correct fix.

**Print-to-PDF, not server-side PDF library.** A server-side PDF library
(Puppeteer, wkhtmltopdf) adds ~200MB to the Railway EU deployment and requires
additional configuration. A print-ready HTML page with `@media print` CSS
produces identical output when printed from Chrome/Firefox. Teachers in pilot
schools will have Chrome available. This is the right trade-off for MVP.

**Pilot report is not access-controlled in Stage 5.** Same rationale as
teacher workspace auth — no auth layer until Stage 6+. The report URL will be
shared with the pilot coordinator directly. ARTCI compliance is maintained
because no PII flows outside Railway EU — the report is generated server-side
and served over HTTPS within the same deployment.

---

*Edukaci Stage 5 Replit Agent Prompt v1.0*
*March 2026 — extends Stage 1/2/3/4 pnpm monorepo*
*Railway EU (Belgium / GCP eu-west) — ARTCI Loi n°2013-450 compliant*
