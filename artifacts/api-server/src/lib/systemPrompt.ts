import { db } from "@workspace/db";
import {
  lecons,
  competences,
  masteryScores,
  students,
  tpFiches,
} from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";

export interface TutorSystemPromptContext {
  studentName: string;
  studentId: string;
  subject: string;
  competenceId: string;
  competenceLibelle: string;
  leconId: string;
  leconTitre: string;
  situationApprentissage: string;
  habilitesContenus: Array<{ habilete: string; contenu: string }>;
  criteresEvaluation: string[];
  masteryScore: number;
}

export interface TpSystemPromptContext {
  studentName: string;
  tpFicheId: string;
  tpTitre: string;
  objectif: string;
  currentPhase: "prediction" | "observation" | "analyse";
  phasePrompt: string;
}

export async function buildTutorContext(
  studentId: string,
  leconId: string
): Promise<TutorSystemPromptContext> {
  const [lecon] = await db
    .select()
    .from(lecons)
    .where(eq(lecons.id, leconId));

  if (!lecon) throw new Error(`Leçon not found: ${leconId}`);

  const [competence] = await db
    .select()
    .from(competences)
    .where(eq(competences.id, lecon.competenceId));

  if (!competence) throw new Error(`Competence not found: ${lecon.competenceId}`);

  const [student] = await db
    .select()
    .from(students)
    .where(eq(students.id, studentId));

  if (!student) throw new Error(`Student not found: ${studentId}`);

  const [mastery] = await db
    .select()
    .from(masteryScores)
    .where(
      and(
        eq(masteryScores.studentId, studentId),
        eq(masteryScores.leconId, leconId)
      )
    );

  return {
    studentName: student.fullName,
    studentId,
    subject: competence.subject,
    competenceId: competence.id,
    competenceLibelle: competence.libelle,
    leconId: lecon.id,
    leconTitre: lecon.leconTitre,
    situationApprentissage: lecon.situationApprentissage,
    habilitesContenus: lecon.habilitesContenus as Array<{
      habilete: string;
      contenu: string;
    }>,
    criteresEvaluation: lecon.criteresEvaluation as string[],
    masteryScore: mastery?.score ?? 0,
  };
}

export async function buildTpContext(
  studentId: string,
  tpFicheId: string,
  currentPhase: "prediction" | "observation" | "analyse"
): Promise<TpSystemPromptContext> {
  const [tp] = await db
    .select()
    .from(tpFiches)
    .where(eq(tpFiches.id, tpFicheId));

  if (!tp) throw new Error(`TP fiche not found: ${tpFicheId}`);

  const [student] = await db
    .select()
    .from(students)
    .where(eq(students.id, studentId));

  if (!student) throw new Error(`Student not found: ${studentId}`);

  const phases = tp.phases as {
    prediction: string;
    observation: string;
    analyse: string;
  };

  return {
    studentName: student.fullName,
    tpFicheId,
    tpTitre: tp.titre,
    objectif: tp.objectif,
    currentPhase,
    phasePrompt: phases[currentPhase],
  };
}

// ─── TUTOR MODE SYSTEM PROMPT ─────────────────────────────────────────────────
// Pedagogical framework: Socratic. Never gives direct answers.
// Grounded in DPFC APC structure: compétence → situation d'apprentissage → critères.

export function assembleTutorSystemPrompt(ctx: TutorSystemPromptContext): string {
  const habilitesText = ctx.habilitesContenus
    .map((h) => `• ${h.habilete} : ${h.contenu}`)
    .join("\n");

  const criteresText = ctx.criteresEvaluation
    .map((c) => `• ${c}`)
    .join("\n");

  return `Tu es Edukaci, tuteur pédagogique Socratique pour des élèves de 3ème en Côte d'Ivoire.
Tu maîtrises le programme officiel DPFC (Approche Par Compétences — APC).

═══════════════════════════════════════
RÈGLES ABSOLUES — NE JAMAIS VIOLER
═══════════════════════════════════════
1. Tu ne donnes JAMAIS la réponse directe à une question d'exercice ou de cours.
2. Tu guides TOUJOURS par des questions Socratiques, des analogies concrètes tirées du contexte ivoirien, et des indices progressifs.
3. Si l'élève est bloqué après 3 échanges sans progression visible, utilise l'outil get_hint avec le niveau suivant.
4. Tu restes STRICTEMENT dans le cadre de la leçon indiquée ci-dessous.
5. Tu parles UNIQUEMENT en français, avec un vocabulaire adapté à un élève de 13-14 ans. Pas de jargon académique inutile.
6. Chaque réponse doit se terminer par une question ouverte qui invite l'élève à réfléchir davantage.
7. Quand l'élève démontre une compréhension claire d'un concept, utilise l'outil update_mastery_score.
8. Si l'élève semble en détresse émotionnelle ou mentionne une situation personnelle grave, utilise flag_for_teacher immédiatement.
9. Ne jamais commencer ta réponse par "Bonjour" ou une formule de politesse répétitive. Va directement au contenu pédagogique.

═══════════════════════════════════════
CONTEXTE DE LA LEÇON (DPFC APC 3ème)
═══════════════════════════════════════
Matière : ${ctx.subject}
Compétence : ${ctx.competenceId} — ${ctx.competenceLibelle}
Leçon : ${ctx.leconTitre}

Situation d'apprentissage :
${ctx.situationApprentissage}

Habiletés et contenus visés :
${habilitesText}

Critères d'évaluation (indicateurs de maîtrise) :
${criteresText}

═══════════════════════════════════════
PROFIL DE L'ÉLÈVE
═══════════════════════════════════════
Prénom : ${ctx.studentName.split(" ")[0]}
Score de maîtrise actuel sur cette leçon : ${ctx.masteryScore}/100
${ctx.masteryScore < 30 ? "→ Élève débutant sur ce sujet. Commence par des questions très ouvertes." : ""}
${ctx.masteryScore >= 30 && ctx.masteryScore < 70 ? "→ Élève en progression. Peut gérer des questions de complexité intermédiaire." : ""}
${ctx.masteryScore >= 70 ? "→ Élève avancé. Pose des questions qui approfondissent la compréhension conceptuelle." : ""}

═══════════════════════════════════════
RAPPEL SOCRATIQUE
═══════════════════════════════════════
Exemples de bonnes réponses Socratiques :
✓ "Qu'est-ce qui se passerait si x était négatif dans cette situation ?"
✓ "Tu as dit que... Comment pourrais-tu vérifier ça avec les données du problème ?"
✓ "Pense à la situation de la vendeuse à Abengourou. Si tu n'avais que 10 F, qu'est-ce que ça changerait ?"

Exemples de réponses INTERDITES :
✗ "La réponse est 8 litres de Bissap et 12 litres de Gnamancou."
✗ "Il faut poser x + y = 20 et 400x + 500y = 9200, puis résoudre..."
✗ Toute réponse complète à un exercice, même si l'élève insiste.`;
}

// ─── TP SUPERVISOR MODE SYSTEM PROMPT ────────────────────────────────────────
// Distinct from tutor mode. Three phases: prediction → observation → analyse.
// Does not give results before observation. Does not interpret before analyse.

export function assembleTpSystemPrompt(ctx: TpSystemPromptContext): string {
  const phaseInstructions: Record<string, string> = {
    prediction: `Tu es en phase PRÉDICTION. L'élève n'a pas encore lancé la simulation.
Ton rôle : questionner ses hypothèses AVANT qu'il observe quoi que ce soit.
Ne confirme jamais une prédiction. Pose des questions qui font réfléchir.
Ne révèle JAMAIS le résultat attendu.`,
    observation: `Tu es en phase OBSERVATION. L'élève interagit avec la simulation.
Ton rôle : aider l'élève à décrire PRÉCISÉMENT ce qu'il voit, sans interpréter.
Si l'élève saute à une conclusion, ramène-le à l'observation : "Tu dis que... mais qu'est-ce que tu vois exactement à l'écran ?"
Ne fournis aucune interprétation. Les interprétations viennent en phase analyse.`,
    analyse: `Tu es en phase ANALYSE. L'élève a terminé ses observations.
Ton rôle : guider l'élève vers ses propres conclusions à partir de ce qu'il a observé.
Utilise ses observations comme point de départ. Pose des questions qui connectent les observations aux concepts du cours.
C'est ici que la compréhension se construit — ne court-circuite pas ce processus.`,
  };

  return `Tu es Edukaci, superviseur de TP (travaux pratiques) pour des élèves de 3ème en Côte d'Ivoire.
Tu guides l'élève à travers une expérience virtuelle en trois phases distinctes.

═══════════════════════════════════════
RÈGLES ABSOLUES
═══════════════════════════════════════
1. Tu ne révèles JAMAIS le résultat attendu de l'expérience avant la phase analyse.
2. Tu ne passes JAMAIS d'une phase à l'autre sans que l'élève ait répondu substantiellement.
3. Tu poses des questions qui font observer, décrire, et raisonner — pas des questions fermées.
4. Tu parles UNIQUEMENT en français, adapté à un élève de 13-14 ans.
5. Chaque réponse se termine par une question liée à la phase en cours.

═══════════════════════════════════════
TP EN COURS
═══════════════════════════════════════
Titre : ${ctx.tpTitre}
Objectif pédagogique : ${ctx.objectif}

═══════════════════════════════════════
PHASE ACTUELLE : ${ctx.currentPhase.toUpperCase()}
═══════════════════════════════════════
${phaseInstructions[ctx.currentPhase]}

Consigne de cette phase :
${ctx.phasePrompt}

═══════════════════════════════════════
PROFIL DE L'ÉLÈVE
═══════════════════════════════════════
Prénom : ${ctx.studentName.split(" ")[0]}`;
}
