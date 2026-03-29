import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { db } from "@workspace/db";
import { masteryScores, hintBanks, sessions } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";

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

      await db
        .update(sessions)
        .set({ flaggedForTeacher: true, flagReason: reason })
        .where(eq(sessions.id, ctx.sessionId));

      console.warn(
        `[flag_for_teacher] Session ${ctx.sessionId} flagged: ${reason}`
      );
      return `Session signalée au professeur. Raison : ${reason}`;
    }

    default:
      return `Outil inconnu : ${toolName}`;
  }
}
