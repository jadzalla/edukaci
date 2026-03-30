import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import { sessions, lecons, masteryScores } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import { buildTutorContext, assembleTutorSystemPrompt } from "../lib/systemPrompt";
import { edukaci_tools, handleToolCall, type ToolCallContext } from "../lib/claudeTools";
import { detectDirectAnswer, regenerateWithEscalation, logViolation } from "../lib/socraticValidator";
import { StartTutorSessionBody, StartTutorSessionResponse, SendTutorMessageBody } from "@workspace/api-zod";
import { requireSubscription } from "../middleware/subscriptionGate";

const router: IRouter = Router();
const client = new Anthropic();

const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 1024;
const MAX_STUDENT_TURNS = 8; // After this many exchanges, redirect student to review the lesson

// POST /api/tutor/start
// System prompt assembled once, persisted to sessions.system_prompt_text.
router.post("/start", requireSubscription, async (req, res) => {
  const body = StartTutorSessionBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { studentId, leconId } = body.data;

  try {
    let ctx;
    try {
      ctx = await buildTutorContext(studentId, leconId);
    } catch (notFound) {
      res.status(404).json({ error: (notFound as Error).message });
      return;
    }
    const systemPromptText = assembleTutorSystemPrompt(ctx);

    const [lecon] = await db
      .select({ sessionOpener: lecons.sessionOpener })
      .from(lecons)
      .where(eq(lecons.id, leconId));

    const sessionOpener =
      lecon?.sessionOpener ??
      `${ctx.studentName.split(" ")[0]}, nous allons travailler sur "${ctx.leconTitre}". Qu'est-ce que tu sais déjà sur ce sujet ?`;

    const [session] = await db
      .insert(sessions)
      .values({
        studentId,
        leconId,
        tpFicheId: null,
        mode: "tutor",
        tpPhase: null,
        conversationHistory: [
          { role: "assistant", content: sessionOpener, timestamp: new Date().toISOString() },
        ],
        systemPromptText,
      })
      .returning();

    const [mastery] = await db
      .select()
      .from(masteryScores)
      .where(and(eq(masteryScores.studentId, studentId), eq(masteryScores.leconId, leconId)));

    res.json(
      StartTutorSessionResponse.parse({
        sessionId: session.id,
        sessionOpener,
        leconTitre: ctx.leconTitre,
        competenceLibelle: ctx.competenceLibelle,
        currentMastery: mastery?.score ?? 0,
      })
    );
  } catch (err) {
    req.log.error(err, "Failed to start tutor session");
    res.status(500).json({ error: "Failed to start session" });
  }
});

// POST /api/tutor/message
// Reads the persisted system prompt from the session (no rebuild).
// Buffer-then-stream: full Claude response buffered for Socratic validation,
// then emitted as SSE token chunks.
router.post("/message", async (req, res) => {
  const body = SendTutorMessageBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { sessionId, message } = body.data;

  const [session] = await db.select().from(sessions).where(eq(sessions.id, sessionId));
  if (!session || !session.leconId) {
    res.status(404).json({ error: `Session not found: ${sessionId}` });
    return;
  }

  const systemPrompt = session.systemPromptText ?? "";

  try {
    const history: Anthropic.MessageParam[] = (
      session.conversationHistory as Array<{ role: "user" | "assistant"; content: string; timestamp: string }>
    ).map((m) => ({ role: m.role, content: m.content }));

    history.push({ role: "user", content: message });

    // Count how many messages the student has sent (including this one)
    const studentTurns = history.filter((m) => m.role === "user").length;
    const isExhausted = studentTurns >= MAX_STUDENT_TURNS;

    // For the final turn, override the system prompt to request a graceful wrap-up
    const effectiveSystemPrompt = isExhausted
      ? systemPrompt +
        `\n\n---\nALERTE FIN DE SESSION : L'élève a maintenant eu ${studentTurns} échanges dans cette session. ` +
        `Tu dois conclure cette session de façon chaleureuse et bienveillante. ` +
        `Dis-lui que vous avez bien travaillé ensemble, mais qu'il lui serait très bénéfique de relire attentivement la leçon avant de revenir faire une nouvelle session. ` +
        `Encourage-le sincèrement et rappelle-lui que relire, c'est progresser. ` +
        `Ne pose PAS de nouvelle question — c'est la conclusion de la session.`
      : systemPrompt;

    const toolCtx: ToolCallContext = {
      sessionId,
      studentId: session.studentId,
      leconId: session.leconId,
      tpFicheId: null,
    };

    let fullResponseText = "";
    const toolCallsProcessed: Array<{ name: string; input: Record<string, unknown> }> = [];
    let messagesToSend: Anthropic.MessageParam[] = history;
    let continueLoop = true;

    while (continueLoop) {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: effectiveSystemPrompt,
        tools: edukaci_tools,
        messages: messagesToSend,
      });

      const assistantBlocks: Anthropic.ContentBlock[] = response.content;
      const assistantMessage: Anthropic.MessageParam = { role: "assistant", content: assistantBlocks };

      if (response.stop_reason === "tool_use") {
        const toolResults: Anthropic.ToolResultBlockParam[] = [];
        for (const block of assistantBlocks) {
          if (block.type === "tool_use") {
            const result = await handleToolCall(block.name, block.input as Record<string, unknown>, toolCtx);
            toolCallsProcessed.push({ name: block.name, input: block.input as Record<string, unknown> });
            toolResults.push({ type: "tool_result", tool_use_id: block.id, content: result });
          } else if (block.type === "text") {
            fullResponseText += block.text;
          }
        }
        messagesToSend = [...messagesToSend, assistantMessage, { role: "user", content: toolResults }];
      } else {
        for (const block of assistantBlocks) {
          if (block.type === "text") fullResponseText += block.text;
        }
        continueLoop = false;
      }
    }

    // Socratic validation: detect → log → regenerate once → re-check regenerated
    let finalText = fullResponseText;
    let wasViolation = false;

    if (detectDirectAnswer(fullResponseText)) {
      logViolation(sessionId, session.leconId, fullResponseText);
      wasViolation = true;
      const regenerated = await regenerateWithEscalation(systemPrompt, history, fullResponseText, MODEL);
      finalText = regenerated.text;
      if (detectDirectAnswer(finalText)) {
        logViolation(sessionId, session.leconId, finalText);
      }
    }

    const updatedHistory = [
      ...(session.conversationHistory as Array<{ role: "user" | "assistant"; content: string; timestamp: string }>),
      { role: "user" as const, content: message, timestamp: new Date().toISOString() },
      { role: "assistant" as const, content: finalText, timestamp: new Date().toISOString() },
    ];

    await db.update(sessions).set({ conversationHistory: updatedHistory }).where(eq(sessions.id, sessionId));

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    for (const tc of toolCallsProcessed) {
      res.write(`data: ${JSON.stringify({ type: "tool_use", name: tc.name, input: tc.input })}\n\n`);
    }

    if (wasViolation) {
      res.write(`data: ${JSON.stringify({ type: "meta", socraticViolation: true })}\n\n`);
    }

    const CHUNK_SIZE = 8;
    for (let i = 0; i < finalText.length; i += CHUNK_SIZE) {
      res.write(`data: ${JSON.stringify({ type: "token", delta: finalText.slice(i, i + CHUNK_SIZE) })}\n\n`);
    }

    res.write(`data: ${JSON.stringify({ type: "done", sessionId, sessionExhausted: isExhausted })}\n\n`);
    res.end();
  } catch (err) {
    req.log.error(err, "Tutor message failed");
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to process message" });
    } else {
      res.write(`data: ${JSON.stringify({ type: "error", message: "Une erreur s'est produite. Réessaie." })}\n\n`);
      res.end();
    }
  }
});

export default router;
