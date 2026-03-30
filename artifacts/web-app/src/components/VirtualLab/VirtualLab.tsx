import { useState, useEffect, useRef, useCallback, useLayoutEffect } from "react";

function renderMd(text: string): React.ReactNode {
  const lines = text.split("\n");
  return lines.map((line, li) => {
    const parts: React.ReactNode[] = [];
    const re = /(\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|\*(.+?)\*)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      if (m.index > last) parts.push(line.slice(last, m.index));
      if (m[2]) parts.push(<strong key={m.index}><em>{m[2]}</em></strong>);
      else if (m[3]) parts.push(<strong key={m.index}>{m[3]}</strong>);
      else if (m[4]) parts.push(<em key={m.index}>{m[4]}</em>);
      last = re.lastIndex;
    }
    if (last < line.length) parts.push(line.slice(last));
    return <span key={li}>{parts}{li < lines.length - 1 && <br />}</span>;
  });
}

type Phase = "prediction" | "observation" | "analyse";

const PHASE_LABELS: Record<Phase, string> = {
  prediction: "Prédiction",
  observation: "Observation",
  analyse: "Analyse",
};

const PHASE_ORDER: Phase[] = ["prediction", "observation", "analyse"];

interface TpStart {
  sessionId: string;
  currentPhase: Phase;
  phasePrompt: string;
  tpTitre: string;
  phetSimUrl?: string | null;
  customSimRequired: boolean;
}

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
}

interface Props {
  tpFicheId: string;
  studentId: string;
  apiBase?: string;
}

export function VirtualLab({ tpFicheId, studentId, apiBase = "/api" }: Props) {
  const [session, setSession] = useState<TpStart | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("prediction");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [complete, setComplete] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const simIframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    fetch(`${apiBase}/tp/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, tpFicheId }),
    })
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((data: TpStart) => {
        setSession(data);
        setSessionId(data.sessionId);
        setPhase(data.currentPhase);
        setMessages([{ role: "assistant", content: data.phasePrompt }]);
      })
      .catch(() =>
        setError("Impossible de démarrer le TP. Vérifie ta connexion.")
      );
  }, [tpFicheId, studentId, apiBase]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Broadcast current phase to the sim iframe whenever it changes or the iframe loads
  const sendPhaseToSim = useCallback(() => {
    simIframeRef.current?.contentWindow?.postMessage({ type: "phaseChange", phase }, "*");
  }, [phase]);

  useLayoutEffect(() => {
    sendPhaseToSim();
  }, [sendPhaseToSim]);

  const sendMessage = useCallback(async () => {
    if (!input.trim() || !sessionId || streaming) return;
    const text = input.trim();
    setInput("");
    setMessages((m) => [...m, { role: "user", content: text }]);
    setStreaming(true);
    setMessages((m) => [...m, { role: "assistant", content: "" }]);
    let buf = "";
    try {
      const res = await fetch(`${apiBase}/tp/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message: text }),
      });
      if (!res.ok) throw new Error();
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of dec
          .decode(value, { stream: true })
          .split("\n")) {
          if (!line.startsWith("data: ")) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.type === "token") {
              buf += ev.delta;
              setMessages((m) => {
                const u = [...m];
                u[u.length - 1] = { role: "assistant", content: buf };
                return u;
              });
            }
          } catch {
            /* skip malformed */
          }
        }
      }
    } catch {
      setMessages((m) => [
        ...m.slice(0, -1),
        {
          role: "assistant",
          content: "Une erreur s'est produite. Réessaie.",
        },
      ]);
    } finally {
      setStreaming(false);
      inputRef.current?.focus();
    }
  }, [input, sessionId, streaming, apiBase]);

  const advancePhase = useCallback(async () => {
    if (!sessionId || advancing) return;
    setAdvancing(true);
    try {
      const res = await fetch(`${apiBase}/tp/advance-phase`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json();
      if (data.isComplete) {
        setComplete(true);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            content:
              "Le TP est terminé. Tu as complété les trois phases. Excellent travail !",
          },
        ]);
      } else if (data.nextPhase) {
        setPhase(data.nextPhase as Phase);
        if (data.phasePrompt)
          setMessages((m) => [
            ...m,
            { role: "assistant", content: data.phasePrompt },
          ]);
      }
    } catch {
      setError("Impossible de passer à la phase suivante.");
    } finally {
      setAdvancing(false);
    }
  }, [sessionId, advancing, apiBase]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  if (error)
    return (
      <div className="flex items-center justify-center h-48 text-sm text-red-600 px-4 text-center">
        {error}
      </div>
    );
  if (!session)
    return (
      <div className="flex items-center justify-center h-48 text-sm text-gray-500">
        Chargement du TP…
      </div>
    );

  const phaseIdx = PHASE_ORDER.indexOf(phase);

  return (
    <div className="flex flex-col h-screen max-h-screen bg-gray-50">
      {/* Phase indicator */}
      <div className="flex items-center gap-2 px-3 py-2 bg-white border-b border-gray-200 shrink-0 flex-wrap">
        <span className="text-xs text-gray-500 mr-1">Phase :</span>
        {PHASE_ORDER.map((p, i) => (
          <div key={p} className="flex items-center gap-1.5">
            <span
              className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                i === phaseIdx
                  ? "bg-green-700 text-white"
                  : i < phaseIdx
                    ? "bg-green-200 text-green-800"
                    : "bg-gray-100 text-gray-400"
              }`}
            >
              {PHASE_LABELS[p]}
            </span>
            {i < 2 && <span className="text-gray-300 text-xs">›</span>}
          </div>
        ))}
      </div>

      {/* Simulation */}
      <div
        className="shrink-0 bg-white border-b border-gray-200 relative"
        style={{ height: "44vh" }}
      >
        {session.phetSimUrl ? (
          <>
            <iframe
              src={session.phetSimUrl}
              className="w-full h-full border-0"
              title={session.tpTitre}
              sandbox="allow-scripts allow-same-origin"
              allow="fullscreen"
            />
            {/* CC BY 4.0 attribution — required for all PhET embeds */}
            <div className="absolute bottom-0 left-0 right-0 bg-white/90 text-center py-0.5 text-xs text-gray-500">
              PhET Interactive Simulations — Université du Colorado Boulder (CC
              BY 4.0)
            </div>
          </>
        ) : (
          <iframe
            ref={simIframeRef}
            src={`${apiBase}/tp/${tpFicheId}/sim`}
            className="w-full h-full border-0"
            title={session.tpTitre}
            sandbox="allow-scripts"
            onLoad={sendPhaseToSim}
          />
        )}
      </div>

      {/* Chat */}
      <div className="flex flex-col flex-1 min-h-0">
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] text-sm px-3 py-2 rounded-2xl leading-relaxed ${
                  msg.role === "user"
                    ? "bg-green-700 text-white rounded-br-sm"
                    : "bg-white border border-gray-200 text-gray-800 rounded-bl-sm"
                }`}
              >
                {msg.content
                  ? (msg.role === "assistant" ? renderMd(msg.content) : msg.content)
                  : (streaming && i === messages.length - 1 ? <span style={{ opacity: 0.4 }}>…</span> : null)}
              </div>
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        {!complete && (
          <div className="shrink-0 px-3 pb-3 pt-2 bg-white border-t border-gray-200 space-y-2">
            <div className="flex gap-2 items-end">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKey}
                placeholder="Écris ta réponse…"
                rows={2}
                disabled={streaming}
                lang="fr"
                spellCheck
                className="flex-1 resize-none rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 bg-white focus:outline-none focus:border-green-600 disabled:opacity-50"
              />
              <button
                onClick={sendMessage}
                disabled={!input.trim() || streaming}
                className="shrink-0 bg-green-700 text-white rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-40 active:bg-green-800"
              >
                Envoyer
              </button>
            </div>
            <button
              onClick={advancePhase}
              disabled={advancing || streaming}
              className="w-full text-xs text-green-700 border border-green-300 rounded-xl py-2 font-medium disabled:opacity-40 active:bg-green-50"
            >
              {advancing
                ? "Changement de phase…"
                : phase === "analyse"
                  ? "Terminer le TP"
                  : "Passer à la phase suivante →"}
            </button>
          </div>
        )}

        {complete && (
          <div className="shrink-0 px-3 pb-4 pt-2 text-center text-sm text-green-700 font-medium">
            TP complété ✓
          </div>
        )}
      </div>
    </div>
  );
}
