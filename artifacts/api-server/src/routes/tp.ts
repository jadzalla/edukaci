import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import { sessions, tpFiches } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { buildTpContext, assembleTpSystemPrompt } from "../lib/systemPrompt";
import { edukaci_tools, handleToolCall, type ToolCallContext } from "../lib/claudeTools";
import {
  StartTpSessionBody,
  StartTpSessionResponse,
  SendTpMessageBody,
  AdvanceTpPhaseBody,
  AdvanceTpPhaseResponse,
} from "@workspace/api-zod";
import { requireSubscription } from "../middleware/subscriptionGate";

const router: IRouter = Router();
const client = new Anthropic();

const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 1024;

const PHASE_ORDER = ["prediction", "observation", "analyse"] as const;
type TpPhase = (typeof PHASE_ORDER)[number];

// POST /api/tp/start
// System prompt assembled once for prediction phase, persisted to sessions.system_prompt_text.
router.post("/start", requireSubscription, async (req, res) => {
  const body = StartTpSessionBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { studentId, tpFicheId } = body.data;

  try {
    let ctx;
    try {
      ctx = await buildTpContext(studentId, tpFicheId, "prediction");
    } catch (notFound) {
      res.status(404).json({ error: (notFound as Error).message });
      return;
    }
    const systemPromptText = assembleTpSystemPrompt(ctx);

    const [session] = await db
      .insert(sessions)
      .values({
        studentId,
        leconId: null,
        tpFicheId,
        mode: "tp_supervisor",
        tpPhase: "prediction",
        conversationHistory: [
          { role: "assistant", content: ctx.phasePrompt, timestamp: new Date().toISOString() },
        ],
        systemPromptText,
      })
      .returning();

    const [tp] = await db.select().from(tpFiches).where(eq(tpFiches.id, tpFicheId));

    res.json(
      StartTpSessionResponse.parse({
        sessionId: session.id,
        currentPhase: "prediction",
        phasePrompt: ctx.phasePrompt,
        tpTitre: ctx.tpTitre,
        phetSimUrl: tp?.phetSimUrl ?? null,
        customSimRequired: tp?.customSimRequired ?? false,
      })
    );
  } catch (err) {
    req.log.error(err, "Failed to start TP session");
    res.status(500).json({ error: "Failed to start TP session" });
  }
});

// POST /api/tp/message
// Reads the persisted system prompt (set at start or updated at advance-phase).
// No Socratic violation detection — TP constraint is enforced by the system prompt.
router.post("/message", async (req, res) => {
  const body = SendTpMessageBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { sessionId, message } = body.data;

  const [session] = await db.select().from(sessions).where(eq(sessions.id, sessionId));
  if (!session || !session.tpFicheId) {
    res.status(404).json({ error: `TP session not found: ${sessionId}` });
    return;
  }

  const currentPhase = (session.tpPhase ?? "prediction") as TpPhase;
  const systemPrompt = session.systemPromptText ?? "";

  try {
    const history: Anthropic.MessageParam[] = (
      session.conversationHistory as Array<{ role: "user" | "assistant"; content: string; timestamp: string }>
    ).map((m) => ({ role: m.role, content: m.content }));

    history.push({ role: "user", content: message });

    const toolCtx: ToolCallContext = {
      sessionId,
      studentId: session.studentId,
      leconId: null,
      tpFicheId: session.tpFicheId,
    };

    let fullResponseText = "";
    const toolCallsProcessed: Array<{ name: string; input: Record<string, unknown> }> = [];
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

      const assistantBlocks = response.content;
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

    const updatedHistory = [
      ...(session.conversationHistory as Array<{ role: "user" | "assistant"; content: string; timestamp: string }>),
      { role: "user" as const, content: message, timestamp: new Date().toISOString() },
      { role: "assistant" as const, content: fullResponseText, timestamp: new Date().toISOString() },
    ];

    await db.update(sessions).set({ conversationHistory: updatedHistory }).where(eq(sessions.id, sessionId));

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

// POST /api/tp/advance-phase
// Advances to the next phase. Rebuilds the system prompt for the new phase
// and persists it so subsequent /message calls use the correct phase context.
router.post("/advance-phase", async (req, res) => {
  const body = AdvanceTpPhaseBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { sessionId } = body.data;

  const [session] = await db.select().from(sessions).where(eq(sessions.id, sessionId));
  if (!session || !session.tpFicheId) {
    res.status(404).json({ error: `TP session not found: ${sessionId}` });
    return;
  }

  const currentPhase = (session.tpPhase ?? "prediction") as TpPhase;
  const currentIndex = PHASE_ORDER.indexOf(currentPhase);

  if (currentIndex === PHASE_ORDER.length - 1) {
    await db.update(sessions).set({ endedAt: new Date() }).where(eq(sessions.id, sessionId));
    res.json(AdvanceTpPhaseResponse.parse({ sessionId, nextPhase: null, phasePrompt: null, isComplete: true }));
    return;
  }

  const nextPhase = PHASE_ORDER[currentIndex + 1];
  const ctx = await buildTpContext(session.studentId, session.tpFicheId, nextPhase);
  const nextSystemPromptText = assembleTpSystemPrompt(ctx);

  const updatedHistory = [
    ...(session.conversationHistory as Array<{ role: "user" | "assistant"; content: string; timestamp: string }>),
    { role: "assistant" as const, content: ctx.phasePrompt, timestamp: new Date().toISOString() },
  ];

  await db
    .update(sessions)
    .set({ tpPhase: nextPhase, conversationHistory: updatedHistory, systemPromptText: nextSystemPromptText })
    .where(eq(sessions.id, sessionId));

  res.json(
    AdvanceTpPhaseResponse.parse({
      sessionId,
      nextPhase,
      phasePrompt: ctx.phasePrompt,
      isComplete: false,
    })
  );
});

export default router;
