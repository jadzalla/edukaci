import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { db } from "@workspace/db";
import { masteryScores, hintBanks, sessions } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";

export const edukaci_tools: Tool[] = [
  {
    name: "update_mastery_score",
    description:
      "Met à jour le score de maîtrise de l'élève sur la leçon en cours quand il démontre une compréhension claire d'un concept. Utilise uniquement quand la compréhension est évidente.",
    input_schema: {
      type: "object" as const,
      properties: {
        increment: {
          type: "number",
          description: "Points à ajouter (5–15). 5 = reconnaissance basique, 15 = maîtrise d'un critère complet.",
        },
        rationale: {
          type: "string",
          description: "Ce que l'élève a démontré comprendre, en une phrase.",
        },
      },
      required: ["increment", "rationale"],
    },
  },
  {
    name: "get_hint",
    description:
      "Récupère un indice du niveau spécifié pour aider un élève bloqué. Utilise après 3 échanges sans progression. Commence par le niveau 1.",
    input_schema: {
      type: "object" as const,
      properties: {
        level: {
          type: "number",
          description: "Niveau d'indice (1–4). 1 = question Socratique, 4 = scaffold quasi-direct.",
        },
      },
      required: ["level"],
    },
  },
  {
    name: "flag_for_teacher",
    description:
      "Signale cette session au professeur. Utilise pour : détresse émotionnelle, blocage persistant malgré tous les indices, ou contenu hors programme.",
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

export interface ToolCallContext {
  sessionId: string;
  studentId: string;
  leconId: string | null;
  tpFicheId: string | null;
}

export async function handleToolCall(
  toolName: string,
  toolInput: Record<string, unknown>,
  ctx: ToolCallContext
): Promise<string> {
  switch (toolName) {
    case "update_mastery_score": {
      const raw = Number(toolInput.increment);
      const increment = Math.min(Math.max(Math.round(raw), 1), 15);
      const rationale = String(toolInput.rationale ?? "");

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
      const raw = Number(toolInput.level);
      const level = Math.min(Math.max(Math.round(raw), 1), 4);

      if (!ctx.leconId) return "Aucun indice disponible en mode TP supervisor.";

      const hintBankId = `${ctx.leconId}-H`;
      const [hintBank] = await db.select().from(hintBanks).where(eq(hintBanks.id, hintBankId));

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
      const reason = String(toolInput.reason ?? "Raison non précisée.");

      await db
        .update(sessions)
        .set({ flaggedForTeacher: true, flagReason: reason })
        .where(eq(sessions.id, ctx.sessionId));

      console.warn(`[flag_for_teacher] Session ${ctx.sessionId}: ${reason}`);
      return `Session signalée au professeur. Raison : ${reason}`;
    }

    default:
      return `Outil inconnu : ${toolName}`;
  }
}
