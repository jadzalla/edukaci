import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import {
  assessments, assessmentQuestions, assessmentResponses,
  students, competences, lecons, schools,
} from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import {
  GenerateAssessmentQuestionsBody,
  CreateAssessmentBody,
  SubmitAssessmentResponseBody,
} from "@workspace/api-zod";
import { requireSubscription } from "../middleware/subscriptionGate";

const router: IRouter = Router();
const client = new Anthropic();
const MODEL = "claude-sonnet-4-6";

// ─── POST /api/assessments/generate ──────────────────────────────────────────
// Claude generates questions. Returns JSON + Markdown. Does NOT save to DB.

router.post("/generate", async (req, res) => {
  const body = GenerateAssessmentQuestionsBody.safeParse(req.body);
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

RÈGLE ABSOLUE : Réponds UNIQUEMENT avec un tableau JSON valide — un tableau de questions.
Aucun objet enveloppant. Aucun texte avant ou après. Aucun bloc markdown. Aucun commentaire.
Commence par [ et termine par ].

CHAQUE ÉLÉMENT DU TABLEAU :
{
  "type": "open" ou "mcq",
  "question": "texte de la question (une seule ligne — pas de sauts de ligne)",
  "choices": ["A. ...", "B. ...", "C. ...", "D. ..."],
  "correctAnswer": "A" (pour MCQ, lettre seulement) ou "texte de la réponse modèle" (pour open, une seule ligne),
  "explanation": "explication courte en une seule ligne",
  "competenceId": "${competenceId}",
  "leconId": "CI-...-L0X ou null",
  "maxScore": entier (2-10),
  "bepcFormat": ${isBEPC}
}

IMPORTANT pour les questions ouvertes : résume correctAnswer et explanation sur UNE SEULE LIGNE chacune.`;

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
${leconTitres || "(aucune leçon spécifique)"}

HABILETÉS ET CONTENUS VISÉS :
${habilitesAllLecons || "(voir programme APC 3ème)"}

CRITÈRES D'ÉVALUATION :
${criteresAll || "(voir critères APC)"}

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

    // Extract the outermost [...] array from Claude's response (strips fences/text).
    const arrStart = rawText.indexOf("[");
    const arrEnd = rawText.lastIndexOf("]");
    const extracted = arrStart !== -1 && arrEnd > arrStart
      ? rawText.slice(arrStart, arrEnd + 1)
      : rawText.trim();

    // Sanitize literal control characters inside JSON string values.
    function sanitizeJsonControlChars(s: string): string {
      let inString = false;
      let escaped = false;
      let out = "";
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (escaped) { out += c; escaped = false; continue; }
        if (c === "\\" && inString) { escaped = true; out += c; continue; }
        if (c === '"') { inString = !inString; out += c; continue; }
        if (inString) {
          if (c === "\n") { out += "\\n"; continue; }
          if (c === "\r") { out += "\\r"; continue; }
          if (c === "\t") { out += "\\t"; continue; }
        }
        out += c;
      }
      return out;
    }

    const cleaned = sanitizeJsonControlChars(extracted);

    let rawQuestions: Array<Record<string, unknown>>;
    try {
      rawQuestions = JSON.parse(cleaned);
      if (!Array.isArray(rawQuestions)) throw new Error("not an array");
    } catch {
      req.log.error({ rawText }, "Claude returned non-JSON for assessment generation");
      res.status(500).json({ error: "Erreur de génération — format invalide. Réessaie." });
      return;
    }

    const questions = rawQuestions.map((q, i) => ({
      ...q,
      id: `q${i + 1}`,
    })) as Array<Record<string, unknown> & { maxScore?: number; type?: string; question?: string; choices?: string[]; correctAnswer?: string }>;

    const totalPoints = questions.reduce(
      (sum, q) => sum + (typeof q.maxScore === "number" ? q.maxScore : 0),
      0
    );

    // Generate markdown corrigé server-side (avoids embedding huge text in Claude JSON).
    const markdownText = [
      `# Évaluation — ${competence.libelle}`,
      "",
      `**Matière :** ${competence.subject} | **Type :** ${type.toUpperCase()} | **Total :** ${totalPoints} pts`,
      "",
      "---",
      "",
      "## Questions",
      "",
      ...questions.flatMap((q, i) => [
        `### Question ${i + 1} (${q.maxScore ?? 0} pt${(q.maxScore ?? 0) > 1 ? "s" : ""})`,
        "",
        q.question ?? "",
        ...(q.type === "mcq" && Array.isArray(q.choices)
          ? ["", ...(q.choices as string[]).map((c) => `- ${c}`)]
          : []),
        "",
      ]),
      "---",
      "",
      "## Corrigé",
      "",
      ...questions.flatMap((q, i) => [
        `### Q${i + 1} — Réponse`,
        "",
        q.type === "mcq"
          ? `**Réponse correcte :** ${q.correctAnswer}`
          : (q.correctAnswer ?? ""),
        "",
        q.explanation ? `*${q.explanation}*` : "",
        "",
      ]),
    ].join("\n");

    res.json({
      competenceId,
      competenceLibelle: competence.libelle,
      subject: competence.subject,
      type,
      questions,
      markdownText,
      totalPoints,
    });
  } catch (err) {
    req.log.error(err, "Assessment generation failed");
    res.status(500).json({ error: "Échec de la génération." });
  }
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
