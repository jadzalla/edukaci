import { useState, useRef } from "react";

interface Teacher {
  id: string;
  fullName: string;
  subjectAssignments: string[];
  classAssignments: string[];
  lastPreparedLeconId?: string | null;
}

interface LeconOption {
  leconId: string;
  leconTitre: string;
  competenceId: string;
  competenceLibelle: string;
  subject: string;
}

interface Props {
  teacher: Teacher;
  quickPickOptions: LeconOption[];
  apiBase?: string;
}

const SUBJECT_LABELS: Record<string, string> = {
  MATHS: "Mathématiques",
  PC: "Physique-Chimie",
  SVT: "SVT",
};

const SUBJECT_COLORS: Record<string, string> = {
  MATHS: "#f59e0b",
  PC: "#38bdf8",
  SVT: "#4ade80",
};

const BTN: React.CSSProperties = {
  width: "100%",
  textAlign: "left",
  padding: "14px 16px",
  borderRadius: 14,
  border: "1px solid rgba(26,26,26,0.1)",
  background: "#fff",
  fontSize: 14,
  color: "#1a1a1a",
  cursor: "pointer",
  fontFamily: "inherit",
  lineHeight: 1.4,
  minHeight: 52,
  display: "block",
  transition: "border-color 0.15s, background 0.15s",
};

const BACK_BTN: React.CSSProperties = {
  background: "none",
  border: "none",
  padding: "8px 0",
  fontSize: 13,
  color: "rgba(26,26,26,0.4)",
  cursor: "pointer",
  fontFamily: "inherit",
};

// ─── Inline markdown parser ────────────────────────────────────────────────────
// Converts **bold**, *italic*, and plain text into React spans.
function parseInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  // Pattern: **bold** or *italic*
  const regex = /(\*\*(.+?)\*\*|\*(.+?)\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[0].startsWith("**")) {
      parts.push(<strong key={key++} style={{ fontWeight: 700 }}>{m[2]}</strong>);
    } else {
      parts.push(<em key={key++}>{m[3]}</em>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

// ─── Block markdown renderer ──────────────────────────────────────────────────
// Turns a full markdown string into React elements, handling:
// h1-h4, hr, bullet lists (• or -), and paragraphs with inline formatting.
function MarkdownRenderer({ text }: { text: string }) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let listBuffer: string[] = [];
  let elKey = 0;

  const flushList = () => {
    if (!listBuffer.length) return;
    elements.push(
      <ul key={elKey++} style={{ margin: "6px 0 10px 0", paddingLeft: 20, lineHeight: 1.75 }}>
        {listBuffer.map((item, i) => (
          <li key={i} style={{ fontSize: 14, color: "#1a1a1a" }}>
            {parseInline(item)}
          </li>
        ))}
      </ul>
    );
    listBuffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();

    // Horizontal rule
    if (/^-{3,}$/.test(line)) {
      flushList();
      elements.push(
        <hr key={elKey++} style={{ border: "none", borderTop: "1px solid rgba(26,26,26,0.1)", margin: "12px 0" }} />
      );
      continue;
    }

    // H4
    if (line.startsWith("#### ")) {
      flushList();
      elements.push(
        <h4 key={elKey++} style={{ fontSize: 13, fontWeight: 700, color: "#1d9e75", margin: "14px 0 4px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
          {parseInline(line.slice(5))}
        </h4>
      );
      continue;
    }

    // H3
    if (line.startsWith("### ")) {
      flushList();
      elements.push(
        <h3 key={elKey++} style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", margin: "18px 0 6px", borderBottom: "1px solid rgba(26,26,26,0.08)", paddingBottom: 4 }}>
          {parseInline(line.slice(4))}
        </h3>
      );
      continue;
    }

    // H2
    if (line.startsWith("## ")) {
      flushList();
      elements.push(
        <h2 key={elKey++} style={{ fontSize: 17, fontWeight: 800, color: "#1a1a1a", margin: "4px 0 12px" }}>
          {parseInline(line.slice(3))}
        </h2>
      );
      continue;
    }

    // H1
    if (line.startsWith("# ")) {
      flushList();
      elements.push(
        <h1 key={elKey++} style={{ fontSize: 19, fontWeight: 900, color: "#1a1a1a", margin: "0 0 14px" }}>
          {parseInline(line.slice(2))}
        </h1>
      );
      continue;
    }

    // Bullet list item (• or -)
    if (/^[•\-]\s+/.test(line)) {
      const content = line.replace(/^[•\-]\s+/, "");
      listBuffer.push(content);
      continue;
    }

    // Blank line → flush list, then paragraph break
    if (line === "") {
      flushList();
      continue;
    }

    // Regular paragraph line
    flushList();
    elements.push(
      <p key={elKey++} style={{ fontSize: 14, color: "#1a1a1a", lineHeight: 1.75, margin: "4px 0" }}>
        {parseInline(line)}
      </p>
    );
  }

  flushList();
  return <>{elements}</>;
}

// ─── Streaming cursor ─────────────────────────────────────────────────────────
function StreamingCursor() {
  return (
    <span
      style={{
        display: "inline-block",
        width: 8,
        height: 14,
        background: "#1d9e75",
        borderRadius: 2,
        marginLeft: 3,
        verticalAlign: "middle",
        animation: "blink 1s step-end infinite",
      }}
    />
  );
}

export function LessonPlanGenerator({ teacher, quickPickOptions, apiBase = "/api" }: Props) {
  const [step, setStep] = useState<"subject" | "competence" | "lecon" | "generating" | "done">("subject");
  const [subject, setSubject] = useState<string | null>(null);
  const [competenceId, setCompetenceId] = useState<string | null>(null);
  const [leconId, setLeconId] = useState<string | null>(null);
  const [planText, setPlanText] = useState("");
  const [copying, setCopying] = useState(false);
  const planRef = useRef<HTMLDivElement>(null);

  const className = teacher.classAssignments[0] ?? "3ème A";
  const subjects = teacher.subjectAssignments.length > 0 ? teacher.subjectAssignments : ["MATHS", "PC", "SVT"];
  const competencesForSubject = subject
    ? [...new Map(
        quickPickOptions
          .filter((o) => o.subject === subject)
          .map((o) => [o.competenceId, { id: o.competenceId, libelle: o.competenceLibelle }])
      ).values()]
    : [];
  const leconsForCompetence = competenceId ? quickPickOptions.filter((o) => o.competenceId === competenceId) : [];

  const generate = async (lid: string) => {
    setLeconId(lid);
    setStep("generating");
    setPlanText("");
    try {
      const res = await fetch(`${apiBase}/teachers/${teacher.id}/lesson-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leconId: lid, className }),
      });
      if (!res.ok) throw new Error();
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of dec.decode(value, { stream: true }).split("\n")) {
          if (!line.startsWith("data: ")) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.type === "token") { buf += ev.delta; setPlanText(buf); }
            else if (ev.type === "done") { setStep("done"); }
          } catch { /* skip */ }
        }
      }
      // Ensure we reach "done" state even if event was in the last chunk
      setStep("done");
    } catch {
      setPlanText("Erreur lors de la génération. Vérifie ta connexion et réessaie.");
      setStep("done");
    }
  };

  const copyPlan = async () => {
    try {
      await navigator.clipboard.writeText(planText);
      setCopying(true);
      setTimeout(() => setCopying(false), 1800);
    } catch { /* clipboard not available */ }
  };

  const reset = () => {
    setStep("subject");
    setSubject(null);
    setCompetenceId(null);
    setLeconId(null);
    setPlanText("");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Cursor blink keyframe */}
      <style>{`@keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }`}</style>

      {/* Breadcrumb */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "10px 20px",
          borderBottom: "1px solid rgba(26,26,26,0.07)",
          background: "#fff",
          flexShrink: 0,
          flexWrap: "wrap",
        }}
      >
        {[
          { label: subject ? SUBJECT_LABELS[subject] ?? subject : "Matière", done: !!subject },
          { label: competenceId ? "Compétence ✓" : "Compétence", done: !!competenceId },
          { label: leconId ? "Leçon ✓" : "Leçon", done: !!leconId },
        ].map((crumb, i) => (
          <span key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {i > 0 && <span style={{ color: "rgba(26,26,26,0.2)", fontSize: 11 }}>›</span>}
            <span style={{ fontSize: 12, color: crumb.done ? "#1d9e75" : "rgba(26,26,26,0.35)", fontWeight: crumb.done ? 600 : 400 }}>
              {crumb.label}
            </span>
          </span>
        ))}
      </div>

      <div style={{ flex: 1, overflowY: "auto" }}>
        {/* Step 1: Subject */}
        {step === "subject" && (
          <div style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", marginBottom: 4 }}>Quelle matière ?</p>
            {subjects.map((s) => (
              <button
                key={s}
                onClick={() => { setSubject(s); setStep("competence"); }}
                style={{
                  ...BTN,
                  borderLeft: `4px solid ${SUBJECT_COLORS[s] ?? "#1d9e75"}`,
                  fontWeight: 600,
                }}
              >
                {SUBJECT_LABELS[s] ?? s}
              </button>
            ))}
          </div>
        )}

        {/* Step 2: Competence */}
        {step === "competence" && (
          <div style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", marginBottom: 4 }}>Quelle compétence ?</p>
            {competencesForSubject.map((c) => (
              <button
                key={c.id}
                onClick={() => { setCompetenceId(c.id); setStep("lecon"); }}
                style={BTN}
              >
                <span style={{ display: "block", fontSize: 11, color: "#1d9e75", fontWeight: 600, marginBottom: 3 }}>{c.id}</span>
                {c.libelle}
              </button>
            ))}
            <button onClick={() => setStep("subject")} style={BACK_BTN}>← Retour</button>
          </div>
        )}

        {/* Step 3: Leçon */}
        {step === "lecon" && (
          <div style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", marginBottom: 4 }}>Quelle leçon ?</p>
            {leconsForCompetence.map((l) => (
              <button key={l.leconId} onClick={() => generate(l.leconId)} style={BTN}>
                {l.leconTitre}
              </button>
            ))}
            <button onClick={() => setStep("competence")} style={BACK_BTN}>← Retour</button>
          </div>
        )}

        {/* Generating / Done */}
        {(step === "generating" || step === "done") && (
          <div ref={planRef} style={{ padding: "20px 16px 100px" }}>
            {step === "generating" && !planText && (
              <p style={{ fontSize: 14, color: "rgba(26,26,26,0.35)" }}>Génération en cours…</p>
            )}
            <MarkdownRenderer text={planText} />
            {step === "generating" && planText && <StreamingCursor />}
          </div>
        )}
      </div>

      {/* Action footer */}
      {step === "done" && planText && (
        <div
          style={{
            flexShrink: 0,
            padding: "12px 16px 28px",
            borderTop: "1px solid rgba(26,26,26,0.08)",
            background: "#fff",
            display: "flex",
            gap: 10,
          }}
        >
          <button
            onClick={copyPlan}
            style={{
              flex: 1,
              padding: "15px",
              borderRadius: 14,
              border: "none",
              background: "#1d9e75",
              color: "#fff",
              fontSize: 14,
              fontWeight: 700,
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            {copying ? "Copié ✓" : "Copier la fiche"}
          </button>
          <button
            onClick={reset}
            style={{
              padding: "15px 16px",
              borderRadius: 14,
              border: "1px solid rgba(26,26,26,0.1)",
              background: "#fff",
              color: "#1a1a1a",
              fontSize: 14,
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            Nouvelle
          </button>
        </div>
      )}
    </div>
  );
}
