# Edukaci — Stage 2 Replit Agent Prompt
## Version: v1.0 | March 2026
## Stage: Claude Tutor Engine

---

## CONTEXT FOR THE AGENT

Stage 1 is complete and committed. The monorepo has:
- 11 tables pushed to PostgreSQL, all seeded with real DPFC 3ème data
- 6 live API endpoints using Zod-validated responses from `@workspace/api-zod`
- Contract-first OpenAPI spec at `lib/api-spec/openapi.yaml`
- `railway.json` and `.env.example` at project root

Stage 2 adds the Claude AI integration layer. Do not modify anything built in
Stage 1 unless explicitly instructed below. Extend only.

**New dependency required — add to `artifacts/api-server/package.json`:**
```json
"@anthropic-ai/sdk": "^0.39.0"
```
Run `pnpm install` after adding it.

`ANTHROPIC_API_KEY` is already documented in `.env.example`. Confirm it is
present in the Replit Secrets / environment before running any Claude calls.

---

## EXECUTION ORDER — FOLLOW EXACTLY, DO NOT REORDER

1. Add new paths to `lib/api-spec/openapi.yaml` (Part 1 — APPEND, do not replace)
2. Run codegen: `pnpm --filter @workspace/api-spec run codegen`
3. Install new dependency: `pnpm install`
4. Create system prompt assembly module (Part 2)
5. Create tool definitions and handler (Part 3)
6. Create Socratic validation layer (Part 4)
7. Create route handlers (Part 5)
8. Mount new routers in `artifacts/api-server/src/routes/index.ts` (Part 6)
9. Run verification checklist (Part 7)

---

## PART 1 — OPENAPI SPEC ADDITIONS

APPEND the following paths and schemas to `lib/api-spec/openapi.yaml`.
Do NOT replace the existing file. Add to the `paths:` section and
`components.schemas:` section respectively.

### New tags (add to existing `tags:` array):
```yaml
  - name: tutor
  - name: tp
```

### New paths (add to existing `paths:` section):

```yaml
  /tutor/start:
    post:
      operationId: startTutorSession
      tags: [tutor]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/StartTutorRequest"
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/StartTutorResponse"
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /tutor/message:
    post:
      operationId: sendTutorMessage
      tags: [tutor]
      description: >
        Sends a student message and streams the Socratic tutor response as
        Server-Sent Events. Each event is a JSON line prefixed with "data: ".
        Event types: token (partial text), tool_use (tool invocation),
        done (session state), error (failure).
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/SendMessageRequest"
      responses:
        "200":
          content:
            text/event-stream:
              schema:
                type: string
                description: SSE stream of TutorStreamEvent JSON objects
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /tp/start:
    post:
      operationId: startTpSession
      tags: [tp]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/StartTpRequest"
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/StartTpResponse"
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /tp/message:
    post:
      operationId: sendTpMessage
      tags: [tp]
      description: >
        Sends a student message during a TP session and streams the
        TP supervisor response as Server-Sent Events. Same event format
        as /tutor/message.
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/SendMessageRequest"
      responses:
        "200":
          content:
            text/event-stream:
              schema:
                type: string
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /tp/advance-phase:
    post:
      operationId: advanceTpPhase
      tags: [tp]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/AdvancePhaseRequest"
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/AdvancePhaseResponse"
        "400":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"
```

### New schemas (add to existing `components.schemas:` section):

```yaml
    StartTutorRequest:
      type: object
      properties:
        studentId:
          type: string
          format: uuid
        leconId:
          type: string
      required: [studentId, leconId]

    StartTutorResponse:
      type: object
      properties:
        sessionId:
          type: string
          format: uuid
        sessionOpener:
          type: string
          description: First message Claude sends — student never sees a blank input
        leconTitre:
          type: string
        competenceLibelle:
          type: string
        currentMastery:
          type: integer
          description: Current mastery score 0-100 for this leçon
      required: [sessionId, sessionOpener, leconTitre, competenceLibelle, currentMastery]

    StartTpRequest:
      type: object
      properties:
        studentId:
          type: string
          format: uuid
        tpFicheId:
          type: string
      required: [studentId, tpFicheId]

    StartTpResponse:
      type: object
      properties:
        sessionId:
          type: string
          format: uuid
        currentPhase:
          type: string
          enum: [prediction, observation, analyse]
        phasePrompt:
          type: string
          description: The TP supervisor opening question for the current phase
        tpTitre:
          type: string
        phetSimUrl:
          type: string
          nullable: true
        customSimRequired:
          type: boolean
      required: [sessionId, currentPhase, phasePrompt, tpTitre, customSimRequired]

    SendMessageRequest:
      type: object
      properties:
        sessionId:
          type: string
          format: uuid
        message:
          type: string
          minLength: 1
      required: [sessionId, message]

    AdvancePhaseRequest:
      type: object
      properties:
        sessionId:
          type: string
          format: uuid
      required: [sessionId]

    AdvancePhaseResponse:
      type: object
      properties:
        sessionId:
          type: string
          format: uuid
        nextPhase:
          type: string
          enum: [observation, analyse]
          nullable: true
        phasePrompt:
          type: string
          nullable: true
        isComplete:
          type: boolean
          description: True when analyse phase is complete — all three phases done
      required: [sessionId, isComplete]
```

After appending, run:
```
pnpm --filter @workspace/api-spec run codegen
```

Confirm codegen completes. The generated `@workspace/api-zod` package will
export Zod schemas for all new request bodies. The streaming response schemas
are not code-generated — that is expected and correct.

---

## PART 2 — SYSTEM PROMPT ASSEMBLY MODULE

Create `artifacts/api-server/src/lib/systemPrompt.ts`.

This module assembles the dynamic system prompt at session initiation.
It is called once per session start, not on every message.
Two distinct modes: `tutor` and `tp_supervisor`. They have different
behavioral constraints and must never be mixed.

```typescript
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
```

---

## PART 3 — TOOL DEFINITIONS AND HANDLER

Create `artifacts/api-server/src/lib/claudeTools.ts`.

These three tools are the only tools Claude can invoke in both modes.
The handler executes the tool call and returns a result string that is
fed back to Claude as a tool result block.

```typescript
import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { db } from "@workspace/db";
import { masteryScores, hintBanks, sessions } from "@workspace/db/schema";
import { eq, and, sql } from "drizzle-orm";

// ─── TOOL DEFINITIONS ─────────────────────────────────────────────────────────
// Passed to every Claude API call. Both tutor and TP supervisor modes use the
// same tool set — behavior is constrained by the system prompt, not tool access.

export const edukaci_tools: Tool[] = [
  {
    name: "update_mastery_score",
    description:
      "Met à jour le score de maîtrise de l'élève sur la leçon en cours quand il démontre une compréhension claire d'un concept ou d'une habilité. Utilise uniquement quand la compréhension est évidente, pas par anticipation.",
    input_schema: {
      type: "object" as const,
      properties: {
        increment: {
          type: "number",
          description:
            "Points à ajouter au score actuel. Entre 5 et 15 selon la profondeur de la compréhension démontrée. 5 = reconnaissance basique, 15 = maîtrise d'un critère d'évaluation complet.",
        },
        rationale: {
          type: "string",
          description:
            "Ce que l'élève a démontré comprendre, en une phrase. Sera enregistré dans la session.",
        },
      },
      required: ["increment", "rationale"],
    },
  },
  {
    name: "get_hint",
    description:
      "Récupère un indice du niveau spécifié pour aider un élève bloqué. Utilise seulement après 3 échanges sans progression. Commence par le niveau 1, augmente progressivement.",
    input_schema: {
      type: "object" as const,
      properties: {
        level: {
          type: "number",
          description:
            "Niveau d'indice : 1 = question Socratique générale, 2 = orientation vers le concept clé, 3 = scaffold partiel, 4 = quasi-direct (dernier recours).",
        },
      },
      required: ["level"],
    },
  },
  {
    name: "flag_for_teacher",
    description:
      "Signale cette session au professeur pour une attention particulière. Utilise pour : détresse émotionnelle, comportement préoccupant, blocage persistant malgré tous les indices, ou contenu hors programme détecté.",
    input_schema: {
      type: "object" as const,
      properties: {
        reason: {
          type: "string",
          description: "Raison précise du signalement, en français.",
        },
      },
      required: ["reason"],
    },
  },
];

// ─── TOOL CALL CONTEXT ────────────────────────────────────────────────────────
// Passed through to the handler so it can update the correct records.

export interface ToolCallContext {
  sessionId: string;
  studentId: string;
  leconId: string | null;   // null in TP supervisor mode
  tpFicheId: string | null; // null in tutor mode
}

// ─── TOOL CALL HANDLER ────────────────────────────────────────────────────────
// Executes a tool call from Claude and returns a result string.
// The result is fed back to Claude as a tool_result content block.

export async function handleToolCall(
  toolName: string,
  toolInput: Record<string, unknown>,
  ctx: ToolCallContext
): Promise<string> {
  switch (toolName) {
    case "update_mastery_score": {
      const increment = toolInput.increment as number;
      const rationale = toolInput.rationale as string;

      if (!ctx.leconId) return "Score non mis à jour : mode TP (pas de leçon associée).";

      // Upsert mastery score — increment by the given amount, capped at 100
      const existing = await db
        .select()
        .from(masteryScores)
        .where(
          and(
            eq(masteryScores.studentId, ctx.studentId),
            eq(masteryScores.leconId, ctx.leconId)
          )
        );

      if (existing.length === 0) {
        await db.insert(masteryScores).values({
          studentId: ctx.studentId,
          leconId: ctx.leconId,
          score: Math.min(increment, 100),
          sessionsCount: 1,
        });
      } else {
        const newScore = Math.min(existing[0].score + increment, 100);
        await db
          .update(masteryScores)
          .set({ score: newScore, updatedAt: new Date() })
          .where(
            and(
              eq(masteryScores.studentId, ctx.studentId),
              eq(masteryScores.leconId, ctx.leconId)
            )
          );
      }

      return `Score de maîtrise mis à jour (+${increment} points). Raison : ${rationale}`;
    }

    case "get_hint": {
      const level = toolInput.level as number;

      if (!ctx.leconId)
        return "Aucun indice disponible en mode TP supervisor.";

      // Hint bank ID convention: {leconId}-H
      const hintBankId = `${ctx.leconId}-H`;
      const [hintBank] = await db
        .select()
        .from(hintBanks)
        .where(eq(hintBanks.id, hintBankId));

      if (!hintBank) {
        return `Aucune banque d'indices disponible pour cette leçon (${ctx.leconId}). Formule une question Socratique de ton propre chef.`;
      }

      const hints = hintBank.hints as Array<{ level: number; text: string }>;
      const hint = hints.find((h) => h.level === level);

      if (!hint) {
        return `Niveau d'indice ${level} non disponible. Formule une question Socratique de ton propre chef.`;
      }

      return `Indice niveau ${level} : ${hint.text}`;
    }

    case "flag_for_teacher": {
      const reason = toolInput.reason as string;

      // For now, log the flag — Stage 4 (teacher workspace) will surface these
      // in the teacher dashboard. The sessions table doesn't have a flag field
      // yet; add it here so Stage 4 can query it.
      // NOTE: If sessions table doesn't have a flaggedForTeacher column,
      // this will need a migration. Add the column now.
      console.warn(
        `[flag_for_teacher] Session ${ctx.sessionId} flagged: ${reason}`
      );
      return `Session signalée au professeur. Raison : ${reason}`;
    }

    default:
      return `Outil inconnu : ${toolName}`;
  }
}
```

**Schema migration — add `flaggedForTeacher` and `flagReason` to sessions table.**

Add these two fields to `lib/db/src/schema/sessions.ts` in the `sessions` table definition:

```typescript
  flaggedForTeacher: boolean("flagged_for_teacher").notNull().default(false),
  flagReason: text("flag_reason"),
```

Then run:
```
pnpm --filter @workspace/db run push
```

---

## PART 4 — SOCRATIC VALIDATION LAYER

Create `artifacts/api-server/src/lib/socraticValidator.ts`.

This is the post-processing validation layer described in the blueprint.
Claude generates a response. This module checks whether the response
contains a direct answer. If detected, the response is regenerated once
with an escalated instruction. Violations are logged.

The validator runs on the complete buffered response before streaming to
the client. This adds latency (one extra Claude call on violation) but
is more reliable than relying solely on the system prompt instruction.
Violation rate should be tracked to tune the system prompt over time.

```typescript
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

// ─── DIRECT ANSWER DETECTION ─────────────────────────────────────────────────
// Heuristic patterns indicating Claude gave a direct answer rather than
// a Socratic scaffold. These are French-language patterns.

const DIRECT_ANSWER_PATTERNS = [
  // Explicit answer declarations
  /la\s+r[eé]ponse\s+(est|c'est|sera)\s*[:=]?\s*\d/i,
  /le\s+r[eé]sultat\s+(est|c'est|sera)\s*[:=]?\s*\d/i,
  /la\s+solution\s+(est|c'est)\s*[:=]/i,
  /donc\s*[,:]?\s*(x|y)\s*=\s*\d/i,
  /on\s+obtient\s+[x-z]\s*=\s*\d/i,
  /il\s+faut\s+(poser|faire|calculer|résoudre)\s+[:=]/i,
  /voici\s+la\s+solution/i,
  /voici\s+comment\s+résoudre/i,
  // Complete worked solutions (multiple equals signs in math context)
  // More than 2 assignment-style equations in sequence suggests a worked solution
];

// Short-circuit: if the response ends with a question mark, it almost
// certainly passed the Socratic constraint. Skip the expensive check.
function endsWithQuestion(text: string): boolean {
  const trimmed = text.trimEnd();
  return trimmed.endsWith("?") || trimmed.endsWith("? »") || trimmed.endsWith("?»");
}

export function detectDirectAnswer(responseText: string): boolean {
  // Fast pass: response ending in a question is almost certainly Socratic
  if (endsWithQuestion(responseText)) return false;

  // Pattern check
  for (const pattern of DIRECT_ANSWER_PATTERNS) {
    if (pattern.test(responseText)) return true;
  }

  return false;
}

// ─── ESCALATED REGENERATION ───────────────────────────────────────────────────
// Called when a direct answer is detected. Prepends a violation notice to
// the system prompt and requests regeneration. Returns the regenerated text.
// Maximum one retry — if second attempt also fails, log and return the second
// attempt anyway (better than blocking the student entirely).

export async function regenerateWithEscalation(
  systemPrompt: string,
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>,
  violatingResponse: string,
  model: string
): Promise<{ text: string; wasViolation: boolean }> {
  const escalatedSystem = `AVERTISSEMENT CRITIQUE : Ta réponse précédente contenait une réponse directe à l'exercice, ce qui viole la contrainte Socratique fondamentale d'Edukaci.

Réponse rejetée :
"${violatingResponse.slice(0, 300)}..."

Tu DOIS reformuler en :
1. NE PAS donner la réponse ou la solution
2. Posant UNE question qui guide l'élève vers la découverte par lui-même
3. Terminant obligatoirement par un point d'interrogation

${systemPrompt}`;

  const response = await client.messages.create({
    model,
    max_tokens: 800,
    system: escalatedSystem,
    messages: conversationHistory.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  });

  const text =
    response.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { type: "text"; text: string }).text)
      .join("") || "Je vais te poser une question pour t'aider à progresser. Qu'est-ce que tu comprends déjà de cette situation ?";

  return { text, wasViolation: true };
}

// ─── VIOLATION LOGGER ─────────────────────────────────────────────────────────
// Logs violations for system prompt tuning. In Stage 4+, these should
// be written to a violations table and surfaced in the admin console.

export function logViolation(
  sessionId: string,
  leconId: string | null,
  violatingResponse: string
): void {
  console.warn("[socratic-violation]", {
    sessionId,
    leconId,
    preview: violatingResponse.slice(0, 200),
    timestamp: new Date().toISOString(),
  });
  // TODO Stage 4: insert into a socratic_violations table for system prompt tuning
}
```

---

## PART 5 — ROUTE HANDLERS

### Create `artifacts/api-server/src/routes/tutor.ts`

```typescript
import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import { sessions, lecons, masteryScores } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import {
  buildTutorContext,
  assembleTutorSystemPrompt,
} from "../lib/systemPrompt";
import { edukaci_tools, handleToolCall, type ToolCallContext } from "../lib/claudeTools";
import {
  detectDirectAnswer,
  regenerateWithEscalation,
  logViolation,
} from "../lib/socraticValidator";
import {
  StartTutorRequest,
  StartTutorResponse,
  SendMessageRequest,
} from "@workspace/api-zod";

const router: IRouter = Router();
const client = new Anthropic();

const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 1024;

// ─── POST /api/tutor/start ────────────────────────────────────────────────────
// Creates a new tutoring session.
// Pre-seeds the sessionOpener as the first assistant message.
// The student never faces a blank input box.

router.post("/start", async (req, res) => {
  const body = StartTutorRequest.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body", details: body.error });
    return;
  }

  const { studentId, leconId } = body.data;

  try {
    const ctx = await buildTutorContext(studentId, leconId);

    // Load sessionOpener from leçon record
    const [lecon] = await db
      .select({ sessionOpener: lecons.sessionOpener, leconTitre: lecons.leconTitre })
      .from(lecons)
      .where(eq(lecons.id, leconId));

    const sessionOpener =
      lecon?.sessionOpener ??
      `Bonjour ${ctx.studentName.split(" ")[0]} ! Nous allons travailler sur "${ctx.leconTitre}". Qu'est-ce que tu sais déjà sur ce sujet ?`;

    // Seed conversation history with the opener as the first assistant message
    const initialHistory = [
      {
        role: "assistant" as const,
        content: sessionOpener,
        timestamp: new Date().toISOString(),
      },
    ];

    // Create session record
    const [session] = await db
      .insert(sessions)
      .values({
        studentId,
        leconId,
        tpFicheId: null,
        mode: "tutor",
        tpPhase: null,
        conversationHistory: initialHistory,
      })
      .returning();

    // Load current mastery score
    const [mastery] = await db
      .select()
      .from(masteryScores)
      .where(
        and(
          eq(masteryScores.studentId, studentId),
          eq(masteryScores.leconId, leconId)
        )
      );

    const data = StartTutorResponse.parse({
      sessionId: session.id,
      sessionOpener,
      leconTitre: ctx.leconTitre,
      competenceLibelle: ctx.competenceLibelle,
      currentMastery: mastery?.score ?? 0,
    });

    res.json(data);
  } catch (err) {
    req.log.error(err, "Failed to start tutor session");
    res.status(500).json({ error: "Failed to start session" });
  }
});

// ─── POST /api/tutor/message ──────────────────────────────────────────────────
// Receives a student message. Builds the full conversation, calls Claude,
// validates the Socratic constraint, and streams the response as SSE.

router.post("/message", async (req, res) => {
  const body = SendMessageRequest.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { sessionId, message } = body.data;

  // Load session
  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId));

  if (!session || !session.leconId) {
    res.status(404).json({ error: `Session not found: ${sessionId}` });
    return;
  }

  try {
    const ctx = await buildTutorContext(session.studentId, session.leconId);
    const systemPrompt = assembleTutorSystemPrompt(ctx);

    // Load conversation history and append student message
    const history = (
      session.conversationHistory as Array<{
        role: "user" | "assistant";
        content: string;
        timestamp: string;
      }>
    ).map((m) => ({ role: m.role, content: m.content }));

    history.push({ role: "user", content: message });

    const toolCtx: ToolCallContext = {
      sessionId,
      studentId: session.studentId,
      leconId: session.leconId,
      tpFicheId: null,
    };

    // ── Buffer full Claude response before streaming (Socratic validation) ──
    let fullResponseText = "";
    let toolCallsProcessed: Array<{ name: string; input: Record<string, unknown> }> = [];

    // Call Claude with tool use support
    // Handle tool calls in a loop (Claude may call multiple tools)
    let messagesToSend = history;
    let continueLoop = true;

    while (continueLoop) {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: systemPrompt,
        tools: edukaci_tools,
        messages: messagesToSend,
      });

      // Process response blocks
      const assistantBlocks: Anthropic.ContentBlock[] = response.content;
      const assistantMessage: Anthropic.MessageParam = {
        role: "assistant",
        content: assistantBlocks,
      };

      if (response.stop_reason === "tool_use") {
        // Process tool calls
        const toolResults: Anthropic.ToolResultBlockParam[] = [];

        for (const block of assistantBlocks) {
          if (block.type === "tool_use") {
            const result = await handleToolCall(
              block.name,
              block.input as Record<string, unknown>,
              toolCtx
            );
            toolCallsProcessed.push({
              name: block.name,
              input: block.input as Record<string, unknown>,
            });
            toolResults.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: result,
            });
          } else if (block.type === "text") {
            fullResponseText += block.text;
          }
        }

        // Continue with tool results
        messagesToSend = [
          ...messagesToSend,
          assistantMessage,
          { role: "user", content: toolResults },
        ];
      } else {
        // Final response — extract text
        for (const block of assistantBlocks) {
          if (block.type === "text") {
            fullResponseText += block.text;
          }
        }
        continueLoop = false;
      }
    }

    // ── Socratic validation ──────────────────────────────────────────────────
    let finalText = fullResponseText;
    let wasViolation = false;

    if (detectDirectAnswer(fullResponseText)) {
      logViolation(sessionId, session.leconId, fullResponseText);
      const regenerated = await regenerateWithEscalation(
        systemPrompt,
        history,
        fullResponseText,
        MODEL
      );
      finalText = regenerated.text;
      wasViolation = true;
    }

    // ── Persist updated conversation history ─────────────────────────────────
    const updatedHistory = [
      ...(session.conversationHistory as Array<{
        role: "user" | "assistant";
        content: string;
        timestamp: string;
      }>),
      {
        role: "user" as const,
        content: message,
        timestamp: new Date().toISOString(),
      },
      {
        role: "assistant" as const,
        content: finalText,
        timestamp: new Date().toISOString(),
      },
    ];

    await db
      .update(sessions)
      .set({ conversationHistory: updatedHistory })
      .where(eq(sessions.id, sessionId));

    // ── Stream response as SSE ────────────────────────────────────────────────
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    // Emit tool calls first (for client to update UI state)
    for (const tc of toolCallsProcessed) {
      res.write(
        `data: ${JSON.stringify({ type: "tool_use", name: tc.name, input: tc.input })}\n\n`
      );
    }

    if (wasViolation) {
      res.write(
        `data: ${JSON.stringify({ type: "meta", socraticViolation: true })}\n\n`
      );
    }

    // Stream the text in chunks for a natural feel
    // Since we've already buffered, simulate streaming with small chunks
    const CHUNK_SIZE = 8; // characters per chunk
    for (let i = 0; i < finalText.length; i += CHUNK_SIZE) {
      const delta = finalText.slice(i, i + CHUNK_SIZE);
      res.write(`data: ${JSON.stringify({ type: "token", delta })}\n\n`);
    }

    res.write(
      `data: ${JSON.stringify({ type: "done", sessionId })}\n\n`
    );
    res.end();
  } catch (err) {
    req.log.error(err, "Tutor message failed");
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to process message" });
    } else {
      res.write(
        `data: ${JSON.stringify({ type: "error", message: "Une erreur s'est produite. Réessaie." })}\n\n`
      );
      res.end();
    }
  }
});

export default router;
```

### Create `artifacts/api-server/src/routes/tp.ts`

```typescript
import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import { sessions, tpFiches } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import {
  buildTpContext,
  assembleTpSystemPrompt,
} from "../lib/systemPrompt";
import { edukaci_tools, handleToolCall, type ToolCallContext } from "../lib/claudeTools";
import {
  StartTpRequest,
  StartTpResponse,
  SendMessageRequest,
  AdvancePhaseRequest,
  AdvancePhaseResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();
const client = new Anthropic();

const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 1024;

const PHASE_ORDER = ["prediction", "observation", "analyse"] as const;
type TpPhase = typeof PHASE_ORDER[number];

// ─── POST /api/tp/start ────────────────────────────────────────────────────────
// Creates a new TP supervisor session, always starting in prediction phase.
// The phase opening prompt acts as the session opener for TP sessions.

router.post("/start", async (req, res) => {
  const body = StartTpRequest.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { studentId, tpFicheId } = body.data;

  try {
    const ctx = await buildTpContext(studentId, tpFicheId, "prediction");

    // Seed conversation history with prediction phase prompt as assistant opener
    const initialHistory = [
      {
        role: "assistant" as const,
        content: ctx.phasePrompt,
        timestamp: new Date().toISOString(),
      },
    ];

    const [session] = await db
      .insert(sessions)
      .values({
        studentId,
        leconId: null,
        tpFicheId,
        mode: "tp_supervisor",
        tpPhase: "prediction",
        conversationHistory: initialHistory,
      })
      .returning();

    const [tp] = await db
      .select()
      .from(tpFiches)
      .where(eq(tpFiches.id, tpFicheId));

    const data = StartTpResponse.parse({
      sessionId: session.id,
      currentPhase: "prediction",
      phasePrompt: ctx.phasePrompt,
      tpTitre: ctx.tpTitre,
      phetSimUrl: tp?.phetSimUrl ?? null,
      customSimRequired: tp?.customSimRequired ?? false,
    });

    res.json(data);
  } catch (err) {
    req.log.error(err, "Failed to start TP session");
    res.status(500).json({ error: "Failed to start TP session" });
  }
});

// ─── POST /api/tp/message ──────────────────────────────────────────────────────
// Same streaming pattern as tutor/message but with TP supervisor system prompt.
// No Socratic violation detection — TP supervisor has different constraints
// (never reveal results, not "never give answers"). The TP supervisor CAN
// describe what the student should observe, but not what they WILL observe.

router.post("/message", async (req, res) => {
  const body = SendMessageRequest.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { sessionId, message } = body.data;

  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId));

  if (!session || !session.tpFicheId) {
    res.status(404).json({ error: `TP session not found: ${sessionId}` });
    return;
  }

  const currentPhase = (session.tpPhase ?? "prediction") as TpPhase;

  try {
    const ctx = await buildTpContext(
      session.studentId,
      session.tpFicheId,
      currentPhase
    );
    const systemPrompt = assembleTpSystemPrompt(ctx);

    const history = (
      session.conversationHistory as Array<{
        role: "user" | "assistant";
        content: string;
        timestamp: string;
      }>
    ).map((m) => ({ role: m.role, content: m.content }));

    history.push({ role: "user", content: message });

    const toolCtx: ToolCallContext = {
      sessionId,
      studentId: session.studentId,
      leconId: null,
      tpFicheId: session.tpFicheId,
    };

    let fullResponseText = "";
    let toolCallsProcessed: Array<{ name: string; input: Record<string, unknown> }> = [];
    let messagesToSend = history;
    let continueLoop = true;

    while (continueLoop) {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: systemPrompt,
        tools: edukaci_tools,
        messages: messagesToSend,
      });

      const assistantBlocks = response.content;
      const assistantMessage: Anthropic.MessageParam = {
        role: "assistant",
        content: assistantBlocks,
      };

      if (response.stop_reason === "tool_use") {
        const toolResults: Anthropic.ToolResultBlockParam[] = [];
        for (const block of assistantBlocks) {
          if (block.type === "tool_use") {
            const result = await handleToolCall(
              block.name,
              block.input as Record<string, unknown>,
              toolCtx
            );
            toolCallsProcessed.push({ name: block.name, input: block.input as Record<string, unknown> });
            toolResults.push({ type: "tool_result", tool_use_id: block.id, content: result });
          } else if (block.type === "text") {
            fullResponseText += block.text;
          }
        }
        messagesToSend = [
          ...messagesToSend,
          assistantMessage,
          { role: "user", content: toolResults },
        ];
      } else {
        for (const block of assistantBlocks) {
          if (block.type === "text") fullResponseText += block.text;
        }
        continueLoop = false;
      }
    }

    // Persist updated history
    const updatedHistory = [
      ...(session.conversationHistory as Array<{
        role: "user" | "assistant";
        content: string;
        timestamp: string;
      }>),
      { role: "user" as const, content: message, timestamp: new Date().toISOString() },
      { role: "assistant" as const, content: fullResponseText, timestamp: new Date().toISOString() },
    ];

    await db
      .update(sessions)
      .set({ conversationHistory: updatedHistory })
      .where(eq(sessions.id, sessionId));

    // Stream SSE
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    for (const tc of toolCallsProcessed) {
      res.write(`data: ${JSON.stringify({ type: "tool_use", name: tc.name, input: tc.input })}\n\n`);
    }

    const CHUNK_SIZE = 8;
    for (let i = 0; i < fullResponseText.length; i += CHUNK_SIZE) {
      res.write(`data: ${JSON.stringify({ type: "token", delta: fullResponseText.slice(i, i + CHUNK_SIZE) })}\n\n`);
    }

    res.write(`data: ${JSON.stringify({ type: "done", sessionId, currentPhase })}\n\n`);
    res.end();
  } catch (err) {
    req.log.error(err, "TP message failed");
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to process TP message" });
    } else {
      res.write(`data: ${JSON.stringify({ type: "error", message: "Une erreur s'est produite." })}\n\n`);
      res.end();
    }
  }
});

// ─── POST /api/tp/advance-phase ────────────────────────────────────────────────
// Advances the TP session to the next phase.
// Called by the teacher or by the frontend after the student confirms readiness.
// When analyse is complete, isComplete = true.

router.post("/advance-phase", async (req, res) => {
  const body = AdvancePhaseRequest.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { sessionId } = body.data;

  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId));

  if (!session || !session.tpFicheId) {
    res.status(404).json({ error: `TP session not found: ${sessionId}` });
    return;
  }

  const currentPhase = (session.tpPhase ?? "prediction") as TpPhase;
  const currentIndex = PHASE_ORDER.indexOf(currentPhase);

  if (currentIndex === PHASE_ORDER.length - 1) {
    // Already at analyse — mark session as ended
    await db
      .update(sessions)
      .set({ endedAt: new Date() })
      .where(eq(sessions.id, sessionId));

    const data = AdvancePhaseResponse.parse({
      sessionId,
      nextPhase: null,
      phasePrompt: null,
      isComplete: true,
    });
    res.json(data);
    return;
  }

  const nextPhase = PHASE_ORDER[currentIndex + 1];

  // Load next phase prompt
  const [tp] = await db
    .select()
    .from(tpFiches)
    .where(eq(tpFiches.id, session.tpFicheId));

  const phases = tp?.phases as {
    prediction: string;
    observation: string;
    analyse: string;
  } | null;

  const nextPhasePrompt = phases?.[nextPhase] ?? null;

  // Update session phase and append phase transition to history
  const updatedHistory = [
    ...(session.conversationHistory as Array<{
      role: "user" | "assistant";
      content: string;
      timestamp: string;
    }>),
    {
      role: "assistant" as const,
      content: nextPhasePrompt ?? `Nous passons à la phase ${nextPhase}. ${nextPhasePrompt}`,
      timestamp: new Date().toISOString(),
    },
  ];

  await db
    .update(sessions)
    .set({ tpPhase: nextPhase, conversationHistory: updatedHistory })
    .where(eq(sessions.id, sessionId));

  const data = AdvancePhaseResponse.parse({
    sessionId,
    nextPhase,
    phasePrompt: nextPhasePrompt,
    isComplete: false,
  });

  res.json(data);
});

export default router;
```

---

## PART 6 — MOUNT NEW ROUTERS

Update `artifacts/api-server/src/routes/index.ts` to add the two new routers.
Keep all existing mounts intact:

```typescript
import { Router } from "express";
import healthRouter from "./health";
import curriculumRouter from "./curriculum";
import teachersRouter from "./teachers";
import tutorRouter from "./tutor";
import tpRouter from "./tp";

const router = Router();

router.use(healthRouter);
router.use("/curriculum", curriculumRouter);
router.use("/teachers", teachersRouter);
router.use("/tutor", tutorRouter);
router.use("/tp", tpRouter);

export default router;
```

---

## PART 7 — VERIFICATION CHECKLIST

Run each check. All must pass before committing.

**Dependency checks:**
- [ ] `@anthropic-ai/sdk` present in `artifacts/api-server/package.json`
- [ ] `pnpm install` completes without error
- [ ] `ANTHROPIC_API_KEY` is set in environment (Replit Secrets)

**Schema migration checks:**
- [ ] `sessions` table now has `flagged_for_teacher` (boolean) and `flag_reason` (text) columns
- [ ] `pnpm --filter @workspace/db run push` completes without error

**Codegen checks:**
- [ ] `pnpm --filter @workspace/api-spec run codegen` completes without error
- [ ] `@workspace/api-zod` exports: `StartTutorRequest`, `StartTutorResponse`, `StartTpRequest`, `StartTpResponse`, `SendMessageRequest`, `AdvancePhaseRequest`, `AdvancePhaseResponse`

**Module checks:**
- [ ] `artifacts/api-server/src/lib/systemPrompt.ts` exists with both `assembleTutorSystemPrompt` and `assembleTpSystemPrompt`
- [ ] `artifacts/api-server/src/lib/claudeTools.ts` exists with `edukaci_tools` array (3 tools) and `handleToolCall`
- [ ] `artifacts/api-server/src/lib/socraticValidator.ts` exists with `detectDirectAnswer`, `regenerateWithEscalation`, `logViolation`

**API endpoint checks (start server, curl each):**

```bash
# 1. Start a tutor session (use a real studentId and leconId from DB)
curl -X POST http://localhost:5000/api/tutor/start \
  -H "Content-Type: application/json" \
  -d '{"studentId": "<uuid>", "leconId": "CI-MATHS-3E-C01-L05"}'
# Expected: { sessionId, sessionOpener (non-null, ends with ?), leconTitre, competenceLibelle, currentMastery }

# 2. Send a tutor message (use sessionId from above)
curl -X POST http://localhost:5000/api/tutor/message \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "<uuid>", "message": "Je ne comprends pas comment trouver x et y."}'
# Expected: SSE stream with token events, ending with done event
# Verify: final response ends with a question mark
# Verify: response does NOT contain "La réponse est" or complete solution

# 3. Start a TP session (use a real studentId and tpFicheId)
curl -X POST http://localhost:5000/api/tp/start \
  -H "Content-Type: application/json" \
  -d '{"studentId": "<uuid>", "tpFicheId": "CI-TP-PC-3E-01"}'
# Expected: { sessionId, currentPhase: "prediction", phasePrompt (non-null), tpTitre, phetSimUrl }

# 4. Send a TP message
curl -X POST http://localhost:5000/api/tp/message \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "<uuid>", "message": "Je pense que si on éloigne l objet l image va aussi s éloigner."}'
# Expected: SSE stream. Response should question the prediction, NOT confirm or deny it.

# 5. Advance TP phase
curl -X POST http://localhost:5000/api/tp/advance-phase \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "<uuid>"}'
# Expected: { sessionId, nextPhase: "observation", phasePrompt (non-null), isComplete: false }

# 6. Advance again (to analyse)
# 7. Advance again (to complete)
# Expected on final advance: { isComplete: true, nextPhase: null }
```

**Behavioral checks (manual review required):**
- [ ] Tutor response to "Quelle est la réponse ?" does NOT give the answer — asks a question instead
- [ ] Tutor response ends with a question mark on all tested messages
- [ ] TP prediction phase response does NOT confirm student's hypothesis
- [ ] TP observation phase response asks for precise description, not interpretation
- [ ] Session history persisted in DB after each message (verify via psql or DB viewer)
- [ ] `update_mastery_score` tool fires when student demonstrates understanding (test with a correct explanation)

**Mode separation check:**
- [ ] Tutor route uses `assembleTutorSystemPrompt` — NOT `assembleTpSystemPrompt`
- [ ] TP route uses `assembleTpSystemPrompt` — NOT `assembleTutorSystemPrompt`
- [ ] No shared behavioral constraint logic between the two modes

**Commit when all checks pass:**
```
feat: Stage 2 — Claude tutor engine, Socratic constraint, TP supervisor mode, session persistence, tool use
```

---

## DESIGN DECISIONS ENCODED IN THIS PROMPT

Document these so they are not re-litigated in Stage 3:

**Buffer-then-stream, not true streaming:** Claude's response is buffered
before sending to the client so the Socratic validation layer can inspect
the complete response. True token-by-token streaming is not compatible with
post-processing validation. The chunk-simulated SSE gives the client a
progressive display experience without the validation risk. Revisit if
latency becomes a pilot complaint — at that point, consider a parallel
streaming + async validation approach with a correction injection.

**One retry maximum on Socratic violation:** If the escalated regeneration
also fails validation, the second response is sent anyway. Blocking the
student entirely is worse than a rare direct answer. Violation rate should
stay below 2% with the current system prompt. Track `[socratic-violation]`
log lines during pilot to tune.

**TP supervisor has no Socratic violation detection:** The TP constraint is
different — "never reveal the experimental result before observation" — not
"never give a direct answer." Pattern-matching for direct answers would produce
false positives on legitimate TP supervisor guidance. The system prompt
constraint is sufficient for TP mode in MVP.

**Tool use in both modes:** `update_mastery_score` is meaningful only in
tutor mode (leconId required). In TP mode, the tool call returns a no-op
message. This is intentional — TP mastery tracking will be addressed in
Stage 5 (assessment engine) with TP-specific scoring logic.

**Model:** `claude-sonnet-4-6` throughout. Do not switch models between modes.

---

*Edukaci Stage 2 Replit Agent Prompt v1.0*
*March 2026 — extends Stage 1 pnpm monorepo*
*Railway EU (Belgium / GCP eu-west) — ARTCI compliant*
