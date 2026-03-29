import Anthropic from "@anthropic-ai/sdk";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";

const client = new Anthropic();

// ─── DIRECT ANSWER DETECTION ─────────────────────────────────────────────────
// Heuristic patterns indicating Claude gave a direct answer rather than
// a Socratic scaffold. These are French-language patterns.

const DIRECT_ANSWER_PATTERNS = [
  /la\s+r[eé]ponse\s+(est|c'est|sera)\s*[:=]?\s*\d/i,
  /le\s+r[eé]sultat\s+(est|c'est|sera)\s*[:=]?\s*\d/i,
  /la\s+solution\s+(est|c'est)\s*[:=]/i,
  /donc\s*[,:]?\s*(x|y)\s*=\s*\d/i,
  /on\s+obtient\s+[x-z]\s*=\s*\d/i,
  /il\s+faut\s+(poser|faire|calculer|résoudre)\s+[:=]/i,
  /voici\s+la\s+solution/i,
  /voici\s+comment\s+résoudre/i,
];

// Short-circuit: if the response ends with a question mark, it almost
// certainly passed the Socratic constraint. Skip the expensive check.
function endsWithQuestion(text: string): boolean {
  const trimmed = text.trimEnd();
  return trimmed.endsWith("?") || trimmed.endsWith("? »") || trimmed.endsWith("?»");
}

export function detectDirectAnswer(responseText: string): boolean {
  if (endsWithQuestion(responseText)) return false;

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
  conversationHistory: MessageParam[],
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
    messages: conversationHistory,
  });

  const text =
    response.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { type: "text"; text: string }).text)
      .join("") ||
    "Je vais te poser une question pour t'aider à progresser. Qu'est-ce que tu comprends déjà de cette situation ?";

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
