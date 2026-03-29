import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import { sessions, lecons, masteryScores } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import {
  buildTutorContext,
  assembleTutorSystemPrompt,
} from "../lib/systemPrompt";
import {
  edukaci_tools,
  handleToolCall,
  type ToolCallContext,
} from "../lib/claudeTools";
import {
  detectDirectAnswer,
  regenerateWithEscalation,
  logViolation,
} from "../lib/socraticValidator";
import {
  StartTutorSessionBody,
  StartTutorSessionResponse,
  SendTutorMessageBody,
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
  const body = StartTutorSessionBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body", details: body.error });
    return;
  }

  const { studentId, leconId } = body.data;

  try {
    const ctx = await buildTutorContext(studentId, leconId);

    const [lecon] = await db
      .select({ sessionOpener: lecons.sessionOpener, leconTitre: lecons.leconTitre })
      .from(lecons)
      .where(eq(lecons.id, leconId));

    const sessionOpener =
      lecon?.sessionOpener ??
      `Bonjour ${ctx.studentName.split(" ")[0]} ! Nous allons travailler sur "${ctx.leconTitre}". Qu'est-ce que tu sais déjà sur ce sujet ?`;

    const initialHistory = [
      {
        role: "assistant" as const,
        content: sessionOpener,
        timestamp: new Date().toISOString(),
      },
    ];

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

    const [mastery] = await db
      .select()
      .from(masteryScores)
      .where(
        and(
          eq(masteryScores.studentId, studentId),
          eq(masteryScores.leconId, leconId)
        )
      );

    const data = StartTutorSessionResponse.parse({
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
//
// Architecture: buffer-then-stream (pre-approved in Stage 2 design decisions).
// The complete Claude response is buffered so the Socratic validation layer
// can inspect it before any bytes reach the client.

router.post("/message", async (req, res) => {
  const body = SendTutorMessageBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { sessionId, message } = body.data;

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

    const history: Anthropic.MessageParam[] = (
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

    let fullResponseText = "";
    const toolCallsProcessed: Array<{
      name: string;
      input: Record<string, unknown>;
    }> = [];

    let messagesToSend: Anthropic.MessageParam[] = history;
    let continueLoop = true;

    while (continueLoop) {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: systemPrompt,
        tools: edukaci_tools,
        messages: messagesToSend,
      });

      const assistantBlocks: Anthropic.ContentBlock[] = response.content;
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

        messagesToSend = [
          ...messagesToSend,
          assistantMessage,
          { role: "user", content: toolResults },
        ];
      } else {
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

    const CHUNK_SIZE = 8;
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
