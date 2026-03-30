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

// ─── Inline markdown: **bold**, *italic* ──────────────────────────────────────
function parseInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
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

// ─── Table cell parser: splits "| A | B | C |" → ["A","B","C"] ────────────────
function parseTableRow(line: string): string[] {
  return line
    .split("|")
    .map((c) => c.trim())
    .filter((_, i, arr) => i > 0 && i < arr.length - 1);
}

function isTableSeparator(line: string): boolean {
  return /^\|[\s\-|:]+\|$/.test(line);
}

// ─── Full block renderer ──────────────────────────────────────────────────────
function MarkdownRenderer({ text }: { text: string }) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let listBuffer: string[] = [];
  let tableBuffer: string[] = [];
  let elKey = 0;

  const flushList = () => {
    if (!listBuffer.length) return;
    elements.push(
      <ul key={elKey++} style={{ margin: "6px 0 10px 0", paddingLeft: 20, lineHeight: 1.75 }}>
        {listBuffer.map((item, i) => (
          <li key={i} style={{ fontSize: 14, color: "#1a1a1a" }}>{parseInline(item)}</li>
        ))}
      </ul>
    );
    listBuffer = [];
  };

  const flushTable = () => {
    if (!tableBuffer.length) return;
    const rows = tableBuffer.filter((l) => !isTableSeparator(l));
    if (rows.length === 0) { tableBuffer = []; return; }
    const [headerRow, ...dataRows] = rows;
    const headers = parseTableRow(headerRow);
    elements.push(
      <div key={elKey++} style={{ overflowX: "auto", margin: "10px 0 14px" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th
                  key={i}
                  style={{
                    textAlign: "left",
                    padding: "8px 10px",
                    background: "#f0faf5",
                    borderBottom: "2px solid #1d9e75",
                    color: "#1d9e75",
                    fontWeight: 700,
                    whiteSpace: "nowrap",
                  }}
                >
                  {parseInline(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dataRows.filter((r) => r.trim() !== "|" && r.trim() !== "").map((row, ri) => {
              const cells = parseTableRow(row);
              return (
                <tr key={ri} style={{ borderBottom: "1px solid rgba(26,26,26,0.07)" }}>
                  {cells.map((cell, ci) => (
                    <td key={ci} style={{ padding: "7px 10px", color: "#1a1a1a", verticalAlign: "top" }}>
                      {parseInline(cell)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
    tableBuffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();

    // Table row (starts and ends with |)
    if (line.startsWith("|") && line.endsWith("|")) {
      flushList();
      tableBuffer.push(line);
      continue;
    }

    // Not a table row — flush pending table
    if (tableBuffer.length) {
      flushTable();
    }

    // Horizontal rule
    if (/^-{3,}$/.test(line)) {
      flushList();
      elements.push(
        <hr key={elKey++} style={{ border: "none", borderTop: "1px solid rgba(26,26,26,0.1)", margin: "14px 0" }} />
      );
      continue;
    }

    // H4
    if (line.startsWith("#### ")) {
      flushList();
      elements.push(
        <h4 key={elKey++} style={{ fontSize: 13, fontWeight: 700, color: "#1d9e75", margin: "16px 0 4px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
          {parseInline(line.slice(5))}
        </h4>
      );
      continue;
    }

    // H3
    if (line.startsWith("### ")) {
      flushList();
      elements.push(
        <h3 key={elKey++} style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", margin: "20px 0 6px", borderBottom: "1px solid rgba(26,26,26,0.08)", paddingBottom: 4 }}>
          {parseInline(line.slice(4))}
        </h3>
      );
      continue;
    }

    // H2
    if (line.startsWith("## ")) {
      flushList();
      elements.push(
        <h2 key={elKey++} style={{ fontSize: 17, fontWeight: 800, color: "#1a1a1a", margin: "4px 0 14px" }}>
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

    // Bullet list item
    if (/^[•\-]\s+/.test(line)) {
      listBuffer.push(line.replace(/^[•\-]\s+/, ""));
      continue;
    }

    // Blank line — flush buffers
    if (line === "") {
      flushList();
      continue;
    }

    // Regular paragraph
    flushList();
    elements.push(
      <p key={elKey++} style={{ fontSize: 14, color: "#1a1a1a", lineHeight: 1.75, margin: "4px 0" }}>
        {parseInline(line)}
      </p>
    );
  }

  flushList();
  flushTable();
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

// ─── Main component ───────────────────────────────────────────────────────────
export function LessonPlanGenerator({ teacher, quickPickOptions, apiBase = "/api" }: Props) {
  const [step, setStep] = useState<"subject" | "competence" | "lecon" | "generating" | "done">("subject");
  const [subject, setSubject] = useState<string | null>(null);
  const [competenceId, setCompetenceId] = useState<string | null>(null);
  const [selectedLecon, setSelectedLecon] = useState<LeconOption | null>(null);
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

  const generate = async (lecon: LeconOption, force = false) => {
    setSelectedLecon(lecon);
    setStep("generating");
    setPlanText("");
    try {
      const url = `${apiBase}/teachers/${teacher.id}/lesson-plan${force ? "?force=true" : ""}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leconId: lecon.leconId, className }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
      setStep("done");
    } catch {
      setPlanText("Erreur lors de la génération. Vérifie ta connexion et réessaie.");
      setStep("done");
    }
  };

  // Copy as rich HTML → pastes formatted into Word, Google Docs, Gmail, WhatsApp Web
  const copyPlan = async () => {
    const html = planRef.current?.innerHTML ?? "";
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([`<meta charset="utf-8">${html}`], { type: "text/html" }),
          "text/plain": new Blob([planText], { type: "text/plain" }),
        }),
      ]);
      setCopying(true);
      setTimeout(() => setCopying(false), 1800);
    } catch {
      // Fallback: plain text
      try {
        await navigator.clipboard.writeText(planText);
        setCopying(true);
        setTimeout(() => setCopying(false), 1800);
      } catch { /* clipboard unavailable */ }
    }
  };

  // Open formatted print window → use browser "Save as PDF"
  const printPlan = () => {
    const html = planRef.current?.innerHTML ?? "";
    const leconTitle = selectedLecon?.leconTitre ?? "Fiche de préparation";
    const win = window.open("", "_blank", "width=860,height=1100");
    if (!win) return;
    win.document.write(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>${leconTitle} — Edukaci</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700;800&display=swap');
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Sora', 'Georgia', serif;
      font-size: 13px;
      line-height: 1.75;
      color: #1a1a1a;
      max-width: 750px;
      margin: 0 auto;
      padding: 48px 40px;
    }
    .print-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #1d9e75;
      padding-bottom: 10px;
      margin-bottom: 24px;
    }
    .print-header .brand { font-size: 11px; color: #1d9e75; font-weight: 700; letter-spacing: 0.08em; }
    .print-header .teacher { font-size: 12px; color: rgba(26,26,26,0.5); }
    h1 { font-size: 20px; font-weight: 900; margin: 0 0 18px; }
    h2 { font-size: 17px; font-weight: 800; margin: 0 0 14px; }
    h3 { font-size: 15px; font-weight: 700; margin: 20px 0 6px; border-bottom: 1px solid rgba(26,26,26,0.1); padding-bottom: 4px; }
    h4 { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #1d9e75; margin: 16px 0 4px; }
    p { margin: 4px 0; }
    ul { margin: 6px 0 10px; padding-left: 20px; }
    li { margin: 2px 0; }
    hr { border: none; border-top: 1px solid rgba(26,26,26,0.1); margin: 14px 0; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0 14px; font-size: 12px; }
    th { text-align: left; padding: 7px 10px; background: #f0faf5; border-bottom: 2px solid #1d9e75; color: #1d9e75; font-weight: 700; }
    td { padding: 6px 10px; border-bottom: 1px solid rgba(26,26,26,0.07); vertical-align: top; }
    .print-footer { margin-top: 32px; font-size: 10px; color: rgba(26,26,26,0.3); text-align: center; }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="print-header">
    <span class="brand">EDUKACI — DPFC APC</span>
    <span class="teacher">${teacher.fullName} · ${className}</span>
  </div>
  ${html}
  <div class="print-footer">Généré par Edukaci · edukaci.ci</div>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`);
    win.document.close();
  };

  const reset = () => {
    setStep("subject");
    setSubject(null);
    setCompetenceId(null);
    setSelectedLecon(null);
    setPlanText("");
  };

  // ── Breadcrumb (clickable to navigate back) ──────────────────────────────
  const crumbs = [
    {
      label: subject ? SUBJECT_LABELS[subject] ?? subject : "Matière",
      done: !!subject,
      color: subject ? SUBJECT_COLORS[subject] : undefined,
      onClick: subject && step !== "generating"
        ? () => { setStep("subject"); setSubject(null); setCompetenceId(null); setSelectedLecon(null); setPlanText(""); }
        : undefined,
    },
    {
      label: competenceId ? "Compétence ✓" : "Compétence",
      done: !!competenceId,
      onClick: competenceId && step !== "generating"
        ? () => { setStep("competence"); setCompetenceId(null); setSelectedLecon(null); setPlanText(""); }
        : undefined,
    },
    {
      label: selectedLecon ? "Leçon ✓" : "Leçon",
      done: !!selectedLecon,
      onClick: undefined,
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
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
        {crumbs.map((crumb, i) => (
          <span key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {i > 0 && <span style={{ color: "rgba(26,26,26,0.2)", fontSize: 11 }}>›</span>}
            <span
              onClick={crumb.onClick}
              style={{
                fontSize: 12,
                color: crumb.color ?? (crumb.done ? "#1d9e75" : "rgba(26,26,26,0.35)"),
                fontWeight: crumb.done ? 600 : 400,
                cursor: crumb.onClick ? "pointer" : "default",
                textDecoration: crumb.onClick ? "underline" : "none",
                textDecorationColor: "rgba(29,158,117,0.4)",
              }}
            >
              {crumb.label}
            </span>
          </span>
        ))}
      </div>

      {/* Scrollable content */}
      <div style={{ flex: 1, overflowY: "auto" }}>

        {/* Step 1: Subject */}
        {step === "subject" && (
          <div style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", margin: "0 0 4px" }}>Quelle matière ?</p>
            {subjects.map((s) => (
              <button
                key={s}
                onClick={() => { setSubject(s); setStep("competence"); }}
                style={{ ...BTN, borderLeft: `4px solid ${SUBJECT_COLORS[s] ?? "#1d9e75"}`, fontWeight: 600 }}
              >
                {SUBJECT_LABELS[s] ?? s}
              </button>
            ))}
          </div>
        )}

        {/* Step 2: Competence */}
        {step === "competence" && (
          <div style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", margin: "0 0 4px" }}>Quelle compétence ?</p>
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
            <button onClick={() => { setStep("subject"); setSubject(null); }} style={BACK_BTN}>← Retour</button>
          </div>
        )}

        {/* Step 3: Leçon */}
        {step === "lecon" && (
          <div style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", margin: "0 0 4px" }}>Quelle leçon ?</p>
            {leconsForCompetence.map((l) => (
              <button key={l.leconId} onClick={() => generate(l)} style={BTN}>
                {l.leconTitre}
              </button>
            ))}
            <button onClick={() => { setStep("competence"); setCompetenceId(null); }} style={BACK_BTN}>← Retour</button>
          </div>
        )}

        {/* Generating / Done */}
        {(step === "generating" || step === "done") && (
          <div ref={planRef} style={{ padding: "20px 16px 110px" }}>
            {step === "generating" && !planText && (
              <p style={{ fontSize: 14, color: "rgba(26,26,26,0.35)" }}>Génération en cours…</p>
            )}
            <MarkdownRenderer text={planText} />
            {step === "generating" && planText && <StreamingCursor />}
          </div>
        )}
      </div>

      {/* Footer — shown only when done */}
      {step === "done" && planText && (
        <div
          style={{
            flexShrink: 0,
            padding: "10px 16px 28px",
            borderTop: "1px solid rgba(26,26,26,0.08)",
            background: "#fff",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {/* Primary row: PDF + Copy */}
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={printPlan}
              style={{
                flex: 1,
                padding: "14px",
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
              Enregistrer PDF
            </button>
            <button
              onClick={copyPlan}
              style={{
                flex: 1,
                padding: "14px",
                borderRadius: 14,
                border: "1px solid rgba(26,26,26,0.15)",
                background: "#fff",
                color: "#1a1a1a",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              {copying ? "Copié ✓" : "Copier"}
            </button>
          </div>
          {/* Secondary row: Regénérer + Nouvelle */}
          <div style={{ display: "flex", gap: 8 }}>
            {selectedLecon && (
              <button
                onClick={() => generate(selectedLecon, true)}
                title="Nouvelle version (ignore le cache)"
                style={{
                  flex: 1,
                  padding: "11px",
                  borderRadius: 12,
                  border: "1px solid rgba(26,26,26,0.1)",
                  background: "rgba(26,26,26,0.03)",
                  color: "rgba(26,26,26,0.55)",
                  fontSize: 12,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                ↺ Regénérer
              </button>
            )}
            <button
              onClick={reset}
              style={{
                flex: 1,
                padding: "11px",
                borderRadius: 12,
                border: "1px solid rgba(26,26,26,0.1)",
                background: "rgba(26,26,26,0.03)",
                color: "rgba(26,26,26,0.55)",
                fontSize: 12,
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              Nouvelle leçon
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
