import { useState, useEffect, useRef, useCallback } from "react";

// Lightweight inline markdown: ***b+i***, **bold**, *italic*, newlines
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

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
}

interface Props {
  studentId: string;
  leconId: string;
  leconTitre: string;
  competenceLibelle: string;
  apiBase: string;
  onNameResolved?: (name: string) => void;
  onBack?: () => void;
}

export function TutorChat({
  studentId, leconId, leconTitre, competenceLibelle, apiBase, onNameResolved, onBack,
}: Props) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch(`${apiBase}/tutor/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, leconId }),
    })
      .then((r) => {
        if (r.status === 402) throw new Error("402");
        if (!r.ok) throw new Error("start_failed");
        return r.json();
      })
      .then((data) => {
        setSessionId(data.sessionId);
        setMessages([{ role: "assistant", content: data.sessionOpener }]);
        if (onNameResolved && data.studentName) onNameResolved(data.studentName);
      })
      .catch((err) => {
        if (err.message === "402") {
          setError("Un abonnement est requis pour accéder au tuteur. Appuie sur « S'abonner » en haut.");
        } else {
          setError("Impossible de démarrer la session. Réessaie.");
        }
      })
      .finally(() => setLoading(false));
  }, [studentId, leconId, apiBase, onNameResolved]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = useCallback(async () => {
    if (!input.trim() || !sessionId || streaming) return;
    const text = input.trim();
    setInput("");
    setMessages((m) => [...m, { role: "user", content: text }]);
    setStreaming(true);
    setMessages((m) => [...m, { role: "assistant", content: "" }]);

    let buf = "";
    try {
      const res = await fetch(`${apiBase}/tutor/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message: text }),
      });
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of dec.decode(value, { stream: true }).split("\n")) {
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
            } else if (ev.type === "done" && ev.sessionExhausted) {
              setExhausted(true);
            }
          } catch { /* skip */ }
        }
      }
    } catch {
      setMessages((m) => [
        ...m.slice(0, -1),
        { role: "assistant", content: "Une erreur s'est produite. Réessaie." },
      ]);
    } finally {
      setStreaming(false);
      inputRef.current?.focus();
    }
  }, [input, sessionId, streaming, apiBase]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ color: "rgba(245,240,232,0.3)", fontSize: 14, fontStyle: "italic" }}>
          Préparation de la session…
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <span style={{ color: "#ef4444", fontSize: 14, textAlign: "center", lineHeight: 1.6 }}>{error}</span>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div
        style={{
          padding: "10px 20px",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          flexShrink: 0,
        }}
      >
        <p style={{ fontSize: 12, color: "rgba(245,240,232,0.35)", marginBottom: 2 }}>
          {competenceLibelle}
        </p>
        <p style={{ fontSize: 14, color: "#f5f0e8", fontWeight: 600 }}>{leconTitre}</p>
      </div>

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "20px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {messages.map((msg, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
            }}
          >
            <div
              style={{
                maxWidth: "85%",
                padding: "12px 16px",
                borderRadius: msg.role === "user" ? "18px 18px 4px 18px" : "18px 18px 18px 4px",
                background: msg.role === "user" ? "#1d9e75" : "rgba(255,255,255,0.07)",
                border: msg.role === "user" ? "none" : "1px solid rgba(255,255,255,0.1)",
                fontSize: 15,
                lineHeight: 1.6,
                color: msg.role === "user" ? "#fff" : "#f5f0e8",
              }}
            >
              {msg.content
                ? (msg.role === "assistant" ? renderMd(msg.content) : msg.content)
                : (streaming && i === messages.length - 1
                    ? <span style={{ opacity: 0.4 }}>…</span>
                    : null)}
            </div>
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>

      {exhausted ? (
        <div
          style={{
            padding: "16px 20px 24px",
            borderTop: "1px solid rgba(255,255,255,0.06)",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              background: "rgba(29,158,117,0.08)",
              border: "1px solid rgba(29,158,117,0.25)",
              borderRadius: 16,
              padding: "16px 18px",
              textAlign: "center",
            }}
          >
            <p style={{ fontSize: 13, color: "rgba(245,240,232,0.55)", marginBottom: 4 }}>
              Session terminée
            </p>
            <p style={{ fontSize: 14, color: "#f5f0e8", marginBottom: 14, lineHeight: 1.5 }}>
              Relis la leçon <strong>«&nbsp;{leconTitre}&nbsp;»</strong> et reviens lancer une nouvelle session quand tu es prêt·e.
            </p>
            {onBack && (
              <button
                onClick={onBack}
                style={{
                  background: "#1d9e75",
                  border: "none",
                  borderRadius: 12,
                  padding: "12px 28px",
                  color: "#fff",
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                Retour à la leçon
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          style={{
            padding: "12px 16px 20px",
            borderTop: "1px solid rgba(255,255,255,0.06)",
            flexShrink: 0,
            display: "flex",
            gap: 10,
            alignItems: "flex-end",
          }}
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
            placeholder="Ta réponse…"
            rows={2}
            disabled={streaming}
            lang="fr"
            spellCheck
            style={{
              flex: 1,
              resize: "none",
              background: "rgba(255,255,255,0.07)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 16,
              padding: "12px 16px",
              fontSize: 15,
              color: "#f5f0e8",
              outline: "none",
              fontFamily: "inherit",
              lineHeight: 1.5,
            }}
          />
          <button
            onClick={send}
            disabled={!input.trim() || streaming}
            style={{
              background: input.trim() && !streaming ? "#1d9e75" : "rgba(29,158,117,0.2)",
              border: "none",
              borderRadius: 14,
              padding: "14px 18px",
              cursor: input.trim() && !streaming ? "pointer" : "default",
              color: input.trim() && !streaming ? "#fff" : "rgba(29,158,117,0.5)",
              fontSize: 18,
              transition: "background 0.15s, color 0.15s",
              flexShrink: 0,
            }}
            aria-label="Envoyer"
          >
            ↑
          </button>
        </div>
      )}
    </div>
  );
}
