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

export function LessonPlanGenerator({ teacher, quickPickOptions, apiBase = "/api" }: Props) {
  const [step, setStep] = useState<"subject" | "competence" | "lecon" | "generating" | "done">("subject");
  const [subject, setSubject] = useState<string | null>(null);
  const [competenceId, setCompetenceId] = useState<string | null>(null);
  const [leconId, setLeconId] = useState<string | null>(null);
  const [planText, setPlanText] = useState("");
  const [copying, setCopying] = useState(false);
  const planRef = useRef<HTMLDivElement>(null);

  const className = teacher.classAssignments[0] ?? "3ème";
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
          <div style={{ padding: "20px 16px" }}>
            {step === "generating" && !planText && (
              <p style={{ fontSize: 14, color: "rgba(26,26,26,0.35)" }}>Génération en cours…</p>
            )}
            <div
              ref={planRef}
              style={{ fontSize: 14, color: "#1a1a1a", whiteSpace: "pre-wrap", lineHeight: 1.7 }}
            >
              {planText}
            </div>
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
