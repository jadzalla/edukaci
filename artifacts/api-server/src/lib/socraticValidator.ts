import Anthropic from "@anthropic-ai/sdk";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";

const client = new Anthropic();

// French-language heuristics indicating Claude gave a direct answer.
// Short-circuit: a response ending with "?" almost certainly passes.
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

function endsWithQuestion(text: string): boolean {
  const t = text.trimEnd();
  return t.endsWith("?") || t.endsWith("? »") || t.endsWith("?»");
}

export function detectDirectAnswer(responseText: string): boolean {
  if (endsWithQuestion(responseText)) return false;
  return DIRECT_ANSWER_PATTERNS.some((p) => p.test(responseText));
}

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
}
