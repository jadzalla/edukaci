import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import { competences, lecons } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const client = new Anthropic();
const MODEL = "claude-sonnet-4-6";

export type GeneratedQuestion = Record<string, unknown> & {
  maxScore?: number;
  type?: string;
  question?: string;
  choices?: string[];
  correctAnswer?: string;
};

export interface GenerateResult {
  competenceId: string;
  competenceLibelle: string;
  subject: string;
  type: string;
  questions: GeneratedQuestion[];
  markdownText: string;
  totalPoints: number;
}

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

// One-shot validation: sends all MCQ questions back to Claude to confirm
// correctAnswer matches the explanation calculation. Fail-open — if the
// verification call fails for any reason, the original questions are returned.
async function validateMcqAnswers(
  questions: GeneratedQuestion[]
): Promise<GeneratedQuestion[]> {
  const mcqs = questions.filter((q) => q.type === "mcq" && q.id);
  if (mcqs.length === 0) return questions;

  const payload = mcqs.map((q) => ({
    id: q.id,
    question: q.question,
    choices: q.choices,
    correctAnswer: q.correctAnswer,
    explanation: q.explanation,
  }));

  const verifyPrompt = `Vérifie chaque question MCQ. Pour chaque question, lis l'explication, refais le calcul,
et confirme quelle lettre (A/B/C/D) correspond au bon résultat.
Si la lettre dans correctAnswer est fausse, corrige-la.

RÈGLE ABSOLUE : réponds UNIQUEMENT avec un tableau JSON. Format exact :
[{"id":"q1","correctAnswer":"B"}, {"id":"q2","correctAnswer":"A"}, ...]
Commence par [ et termine par ]. Aucun autre texte.

Questions :
${JSON.stringify(payload, null, 0)}`;

  try {
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 512,
      messages: [{ role: "user", content: verifyPrompt }],
    });

    const raw = res.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { type: "text"; text: string }).text)
      .join("");

    const start = raw.indexOf("[");
    const end = raw.lastIndexOf("]");
    if (start === -1 || end <= start) return questions;

    const corrections = JSON.parse(raw.slice(start, end + 1)) as Array<{
      id: string;
      correctAnswer: string;
    }>;
    if (!Array.isArray(corrections)) return questions;

    const correctionMap = new Map(corrections.map((c) => [c.id, c.correctAnswer]));

    let fixCount = 0;
    const validated = questions.map((q) => {
      if (q.type !== "mcq" || !q.id) return q;
      const fixed = correctionMap.get(q.id as string);
      if (fixed && /^[A-D]$/.test(fixed) && fixed !== q.correctAnswer) {
        fixCount++;
        return { ...q, correctAnswer: fixed };
      }
      return q;
    });

    if (fixCount > 0) {
      console.warn(`[validateMcqAnswers] Fixed ${fixCount} incorrect correctAnswer field(s)`);
    }
    return validated;
  } catch (err) {
    console.error("[validateMcqAnswers] Validation failed (fail-open):", err);
    return questions;
  }
}

export async function generateAssessmentQuestions(params: {
  competenceId: string;
  type: "formative" | "bepc" | "pre_pilot" | "post_pilot";
  questionCount?: number;
}): Promise<GenerateResult> {
  const { competenceId, type, questionCount = 5 } = params;

  const [competence] = await db
    .select()
    .from(competences)
    .where(eq(competences.id, competenceId));

  if (!competence) throw new Error(`Competence not found: ${competenceId}`);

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
  "bepcFormat": ${isBEPC},
  "responseStructure": { "type": "explain"|"compare"|"calculate"|"describe"|"free", "prompts": ["..."] }
}

RESPONSESTRUCTURE — OBLIGATOIRE pour les questions "open" uniquement (null pour MCQ) :
Analyse le verbe principal de la question et choisis le type et les prompts correspondants :
- Verbe "expliquer", "décrire le mécanisme", "décrire le processus", "comment" :
  → type "explain", prompts: ["Introduction :", "Étape 1 :", "Étape 2 :", "Étape 3 :", "Conclusion :"]
- Verbe "comparer", "différencier", "distinguer" :
  → type "compare", prompts: ["Point commun :", "Différences :", "Bilan :"]
- Verbe "calculer", "déterminer", "trouver la valeur" :
  → type "calculate", prompts: ["Données :", "Formule :", "Application numérique :", "Résultat avec unité :"]
- Verbe "décrire", "observer", "identifier", "citer" :
  → type "describe", prompts: ["Observation :", "Identification :", "Interprétation :"]
- Autres verbes ou questions courtes (< 4 points) :
  → type "free", prompts: []

CRITIQUE — COHÉRENCE MCQ : Avant d'écrire correctAnswer, effectue le calcul complet dans ta tête.
La lettre dans correctAnswer DOIT correspondre exactement au choix dont la valeur est le résultat du calcul.
Si ton explication dit "p = 2000 × 20 = 40 000 kg·m/s", alors correctAnswer doit être la lettre du choix "40 000 kg·m/s".
Ne mets JAMAIS une lettre dans correctAnswer qui ne correspond pas au résultat calculé.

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

  const arrStart = rawText.indexOf("[");
  const arrEnd = rawText.lastIndexOf("]");
  const extracted = arrStart !== -1 && arrEnd > arrStart
    ? rawText.slice(arrStart, arrEnd + 1)
    : rawText.trim();

  const cleaned = sanitizeJsonControlChars(extracted);

  let rawQuestions: Array<Record<string, unknown>>;
  try {
    rawQuestions = JSON.parse(cleaned);
    if (!Array.isArray(rawQuestions)) throw new Error("not an array");
  } catch {
    throw new Error("Claude returned non-JSON for assessment generation");
  }

  const rawTagged = rawQuestions.map((q, i) => ({
    ...q,
    id: `q${i + 1}`,
  })) as GeneratedQuestion[];

  // Validation pass: re-check every MCQ correctAnswer against its explanation
  const questions = await validateMcqAnswers(rawTagged);

  const totalPoints = questions.reduce(
    (sum, q) => sum + (typeof q.maxScore === "number" ? q.maxScore : 0),
    0
  );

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
      (q.question as string) ?? "",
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
        : ((q.correctAnswer as string) ?? ""),
      "",
      q.explanation ? `*${q.explanation}*` : "",
      "",
    ]),
  ].join("\n");

  return {
    competenceId,
    competenceLibelle: competence.libelle,
    subject: competence.subject,
    type,
    questions,
    markdownText,
    totalPoints,
  };
}
