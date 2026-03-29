# Edukaci — Student Dashboard Replit Agent Prompt
## Version: v1.0 | March 2026
## Feature: Student-facing app — /student/:studentId

---

## CONTEXT FOR THE AGENT

All six backend stages are complete. Every endpoint a student needs is live.
What's missing is the student-facing frontend: the page a student lands on
when they open the app.

This prompt builds the complete student experience as a set of React components
wired to the existing backend.

---

## VISUAL DESIGN DIRECTION

The target user is a 13–14 year old student in Abidjan, likely on a mid-range
Android phone (4–5 inch screen), often in low-light conditions (evenings,
studying after school). The product is educational but must feel engaging
— not institutional.

**Aesthetic direction: warm, focused, West African.**
- Background: very dark warm near-black (`#0f0d0b`) — easy on the eyes at night
- Primary accent: Edukaci green (`#1d9e75`) — used for active states and CTAs
- Subject color coding:
  - Maths: amber (`#f59e0b`) — energy, precision
  - PC (Physique-Chimie): sky blue (`#38bdf8`) — science, clarity
  - SVT: leaf green (`#4ade80`) — biology, nature
- Typography: `Sora` (Google Fonts, friendly but crisp) for headings;
  system-ui for body text (no extra font load for body)
- Cards: rounded `border-radius: 20px`, subtle warm border (`rgba(255,255,255,0.08)`)
- No harsh whites — use `#f5f0e8` (warm off-white) for text on dark backgrounds
- Mastery scores: color-banded pill (red < 40, amber 40–69, green ≥ 70)

The overall feel: focused dark workspace with warm light. Like a student's
desk lamp at night — everything unnecessary is in shadow, what matters glows.

Import `Sora` from Google Fonts in the HTML template `<head>`:
```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700&display=swap" rel="stylesheet">
```

---

## ARCHITECTURE

The student experience is a single-page app with an internal view stack —
no page reloads between views. The URL stays at `/student/:studentId` throughout.

View stack (push/pop like a mobile app):
```
Home (3 subject cards)
  └── SubjectView (leçons list for one subject)
        ├── TutorChat (for a specific leçon)
        ├── VirtualLab (already exists — wrap it)
        └── AssessmentView (already exists — wrap it)
  └── SubscriptionView (payment flow)
```

All views are managed with a `useViewStack` hook — a simple array of view
state objects. The back button pops the stack. No React Router changes needed.

---

## EXECUTION ORDER

1. Create `useViewStack.ts` hook (Part 1)
2. Create `StudentApp.tsx` — root component, manages view stack (Part 2)
3. Create `HomeScreen.tsx` — 3 subject cards (Part 3)
4. Create `SubjectView.tsx` — leçon list for one subject (Part 4)
5. Create `TutorChat.tsx` — Socratic chat UI (Part 5)
6. Wire VirtualLab and AssessmentView into the stack (Part 6)
7. Create `SubscriptionView.tsx` — subscription status + payment (Part 7)
8. Register `/student/:studentId` route in `App.tsx` (Part 8)
9. Verification checklist (Part 9)

---

## PART 1 — VIEW STACK HOOK

Create `[frontend]/src/hooks/useViewStack.ts`:

```typescript
import { useState, useCallback } from "react";

export type ViewType =
  | { type: "home" }
  | { type: "subject"; subject: string }
  | { type: "tutor"; leconId: string; leconTitre: string; competenceLibelle: string }
  | { type: "lab"; tpFicheId: string }
  | { type: "assessment"; assessmentId: string; competenceLibelle: string; questions: unknown[] }
  | { type: "subscription" };

export function useViewStack(initial: ViewType = { type: "home" }) {
  const [stack, setStack] = useState<ViewType[]>([initial]);

  const push = useCallback((view: ViewType) => {
    setStack((s) => [...s, view]);
  }, []);

  const pop = useCallback(() => {
    setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  }, []);

  const reset = useCallback(() => {
    setStack([initial]);
  }, [initial]);

  const current = stack[stack.length - 1];
  const canGoBack = stack.length > 1;

  return { current, canGoBack, push, pop, reset };
}
```

---

## PART 2 — STUDENT APP ROOT

Create `[frontend]/src/components/StudentApp/StudentApp.tsx`:

```tsx
import { useState, useEffect } from "react";
import { useViewStack } from "../../hooks/useViewStack";
import { HomeScreen } from "./HomeScreen";
import { SubjectView } from "./SubjectView";
import { TutorChat } from "./TutorChat";
import { VirtualLab } from "../VirtualLab/VirtualLab";
import { AssessmentView } from "../Assessment/AssessmentView";
import { SubscriptionView } from "./SubscriptionView";
import { SubscriptionStatus as SubStatusBar } from "../Subscription/SubscriptionStatus";

interface SubscriptionStatus {
  canAccess: boolean;
  isPilotBypass: boolean;
  hasActiveSubscription: boolean;
  tierId?: string | null;
  subjectsAllowed: string[];
  expiresAt?: string | null;
}

interface Props {
  studentId: string;
  apiBase?: string;
}

export function StudentApp({ studentId, apiBase = "/api" }: Props) {
  const { current, canGoBack, push, pop } = useViewStack({ type: "home" });
  const [subStatus, setSubStatus] = useState<SubscriptionStatus | null>(null);
  const [studentName, setStudentName] = useState<string>("");

  // Load subscription status once on mount
  useEffect(() => {
    fetch(`${apiBase}/payments/status/${studentId}`)
      .then((r) => r.json())
      .then(setSubStatus)
      .catch(() => {});
  }, [studentId, apiBase]);

  // Load student name from a tutor session start or from a lightweight profile
  // For now derive from DB via a simple curriculum endpoint side-effect
  // The name is set when TutorChat mounts and gets the session opener response
  const onNameResolved = (name: string) => setStudentName(name);

  return (
    <div
      style={{
        background: "#0f0d0b",
        minHeight: "100dvh",
        maxWidth: 480,
        margin: "0 auto",
        fontFamily: "'Sora', system-ui, sans-serif",
        color: "#f5f0e8",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Top bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "16px 20px 12px",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {canGoBack && (
            <button
              onClick={pop}
              style={{
                background: "none",
                border: "none",
                color: "#f5f0e8",
                cursor: "pointer",
                fontSize: 20,
                padding: "0 8px 0 0",
                lineHeight: 1,
              }}
              aria-label="Retour"
            >
              ←
            </button>
          )}
          <span
            style={{
              fontWeight: 700,
              fontSize: 18,
              letterSpacing: "-0.5px",
              color: "#1d9e75",
            }}
          >
            Edukaci
          </span>
          {studentName && (
            <span style={{ fontSize: 13, color: "rgba(245,240,232,0.5)" }}>
              · {studentName.split(" ")[0]}
            </span>
          )}
        </div>

        <button
          onClick={() => push({ type: "subscription" })}
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            padding: 0,
          }}
          aria-label="Abonnement"
        >
          {subStatus && (
            <SubStatusBar
              status={subStatus}
              compact
            />
          )}
        </button>
      </div>

      {/* View content */}
      <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        {current.type === "home" && (
          <HomeScreen
            studentId={studentId}
            apiBase={apiBase}
            onSubjectSelect={(subject) => push({ type: "subject", subject })}
          />
        )}

        {current.type === "subject" && (
          <SubjectView
            studentId={studentId}
            subject={current.subject}
            apiBase={apiBase}
            onStartTutor={(leconId, leconTitre, competenceLibelle) =>
              push({ type: "tutor", leconId, leconTitre, competenceLibelle })
            }
            onStartLab={(tpFicheId) => push({ type: "lab", tpFicheId })}
            onStartAssessment={(assessmentId, competenceLibelle, questions) =>
              push({ type: "assessment", assessmentId, competenceLibelle, questions })
            }
          />
        )}

        {current.type === "tutor" && (
          <TutorChat
            studentId={studentId}
            leconId={current.leconId}
            leconTitre={current.leconTitre}
            competenceLibelle={current.competenceLibelle}
            apiBase={apiBase}
            onNameResolved={onNameResolved}
          />
        )}

        {current.type === "lab" && (
          <VirtualLab
            studentId={studentId}
            tpFicheId={current.tpFicheId}
            apiBase={apiBase}
          />
        )}

        {current.type === "assessment" && (
          <AssessmentView
            assessmentId={current.assessmentId}
            studentId={studentId}
            questions={current.questions as never[]}
            competenceLibelle={current.competenceLibelle}
            apiBase={apiBase}
          />
        )}

        {current.type === "subscription" && (
          <SubscriptionView
            studentId={studentId}
            subStatus={subStatus}
            apiBase={apiBase}
            onStatusChange={setSubStatus}
          />
        )}
      </div>
    </div>
  );
}
```

**Update `SubscriptionStatus` component** to accept an optional `compact` prop that
renders a tiny pill instead of the full bar — used in the top bar:

In `[frontend]/src/components/Subscription/SubscriptionStatus.tsx`, add:
```tsx
interface Props {
  status: SubscriptionStatus;
  onSubscribe?: () => void;
  compact?: boolean; // NEW
}
```

When `compact` is true, render:
```tsx
if (compact) {
  if (status.isPilotBypass) {
    return (
      <span style={{
        fontSize: 11, fontWeight: 600,
        background: "rgba(29,158,117,0.2)",
        color: "#1d9e75",
        padding: "3px 8px",
        borderRadius: 20,
        border: "1px solid rgba(29,158,117,0.3)",
      }}>
        Pilote ✓
      </span>
    );
  }
  if (status.hasActiveSubscription) {
    return (
      <span style={{
        fontSize: 11, fontWeight: 600,
        background: "rgba(29,158,117,0.2)",
        color: "#1d9e75",
        padding: "3px 8px",
        borderRadius: 20,
        border: "1px solid rgba(29,158,117,0.3)",
      }}>
        Actif ✓
      </span>
    );
  }
  return (
    <span style={{
      fontSize: 11, fontWeight: 600,
      background: "rgba(245,158,11,0.15)",
      color: "#f59e0b",
      padding: "3px 8px",
      borderRadius: 20,
      border: "1px solid rgba(245,158,11,0.3)",
    }}>
      S'abonner
    </span>
  );
}
```

---

## PART 3 — HOME SCREEN

Create `[frontend]/src/components/StudentApp/HomeScreen.tsx`:

```tsx
import { useEffect, useState } from "react";

interface MasteryScore {
  leconId: string;
  score: number;
}

interface Props {
  studentId: string;
  apiBase: string;
  onSubjectSelect: (subject: string) => void;
}

const SUBJECTS = [
  {
    id: "MATHS",
    label: "Mathématiques",
    emoji: "∑",
    color: "#f59e0b",
    bg: "rgba(245,158,11,0.12)",
    border: "rgba(245,158,11,0.25)",
    desc: "Calculs, géométrie, fonctions",
  },
  {
    id: "PC",
    label: "Physique-Chimie",
    emoji: "⚗",
    color: "#38bdf8",
    bg: "rgba(56,189,248,0.12)",
    border: "rgba(56,189,248,0.25)",
    desc: "Optique, électricité, réactions",
  },
  {
    id: "SVT",
    label: "SVT",
    emoji: "🌿",
    color: "#4ade80",
    bg: "rgba(74,222,128,0.12)",
    border: "rgba(74,222,128,0.25)",
    desc: "Nutrition, sols, vie & santé",
  },
];

export function HomeScreen({ studentId, apiBase, onSubjectSelect }: Props) {
  const [masteryBySubject, setMasteryBySubject] = useState<
    Record<string, number>
  >({});

  // Load mastery summary: average score per subject for this student
  useEffect(() => {
    // Aggregate from the teacher heatmap is teacher-scoped.
    // For student view, compute from mastery scores via curriculum endpoint.
    // For now, derive from the tutor sessions mastery scores.
    // This is a best-effort display — empty/zero is fine for pilot day 1.
    fetch(`${apiBase}/curriculum/competences`)
      .then((r) => r.json())
      .then(() => {
        // Mastery per subject not yet in a student-specific endpoint.
        // Leave at 0 for launch — heatmap covers the teacher view.
        // TODO Stage 7: add GET /api/students/:id/mastery summary endpoint.
      })
      .catch(() => {});
  }, [studentId, apiBase]);

  return (
    <div
      style={{
        flex: 1,
        overflowY: "auto",
        padding: "24px 20px 32px",
      }}
    >
      {/* Welcome headline */}
      <div style={{ marginBottom: 32 }}>
        <p
          style={{
            fontSize: 13,
            color: "rgba(245,240,232,0.45)",
            marginBottom: 6,
            letterSpacing: "0.5px",
            textTransform: "uppercase",
          }}
        >
          Classe de 3ème · BEPC
        </p>
        <h1
          style={{
            fontSize: 26,
            fontWeight: 700,
            lineHeight: 1.2,
            letterSpacing: "-0.5px",
            color: "#f5f0e8",
          }}
        >
          Quelle matière
          <br />
          aujourd'hui ?
        </h1>
      </div>

      {/* Subject cards */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {SUBJECTS.map((s, i) => (
          <button
            key={s.id}
            onClick={() => onSubjectSelect(s.id)}
            style={{
              background: s.bg,
              border: `1px solid ${s.border}`,
              borderRadius: 20,
              padding: "22px 24px",
              cursor: "pointer",
              textAlign: "left",
              transition: "transform 0.12s, opacity 0.12s",
              animationDelay: `${i * 80}ms`,
              width: "100%",
            }}
            onMouseDown={(e) =>
              (e.currentTarget.style.transform = "scale(0.98)")
            }
            onMouseUp={(e) => (e.currentTarget.style.transform = "scale(1)")}
            onTouchStart={(e) =>
              (e.currentTarget.style.transform = "scale(0.98)")
            }
            onTouchEnd={(e) => (e.currentTarget.style.transform = "scale(1)")}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 28,
                    lineHeight: 1,
                    marginBottom: 10,
                    fontFamily: "serif",
                    color: s.color,
                  }}
                >
                  {s.emoji}
                </div>
                <div
                  style={{
                    fontSize: 19,
                    fontWeight: 700,
                    color: "#f5f0e8",
                    marginBottom: 4,
                    letterSpacing: "-0.3px",
                  }}
                >
                  {s.label}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    color: "rgba(245,240,232,0.5)",
                  }}
                >
                  {s.desc}
                </div>
              </div>

              {/* Arrow */}
              <div
                style={{
                  color: s.color,
                  fontSize: 20,
                  opacity: 0.7,
                  marginTop: 4,
                  flexShrink: 0,
                }}
              >
                →
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Subtle DPFC note */}
      <p
        style={{
          marginTop: 36,
          fontSize: 11,
          color: "rgba(245,240,232,0.2)",
          textAlign: "center",
          lineHeight: 1.5,
        }}
      >
        Programme DPFC APC · Côte d'Ivoire
      </p>
    </div>
  );
}
```

---

## PART 4 — SUBJECT VIEW

Create `[frontend]/src/components/StudentApp/SubjectView.tsx`:

```tsx
import { useEffect, useState } from "react";

interface Lecon {
  id: string;
  leconNumero: number;
  leconTitre: string;
  sessionOpener: string | null;
}

interface Competence {
  id: string;
  libelle: string;
  subject: string;
  leconCount: number;
  lecons?: Lecon[];
}

interface TpFiche {
  id: string;
  titre: string;
  subject: string;
  customSimRequired: boolean;
  phetSimUrl?: string | null;
  phases: { prediction: string; observation: string; analyse: string };
}

interface Props {
  studentId: string;
  subject: string;
  apiBase: string;
  onStartTutor: (leconId: string, leconTitre: string, competenceLibelle: string) => void;
  onStartLab: (tpFicheId: string) => void;
  onStartAssessment: (assessmentId: string, competenceLibelle: string, questions: unknown[]) => void;
}

const SUBJECT_META: Record<string, { label: string; color: string; bg: string }> = {
  MATHS: { label: "Mathématiques", color: "#f59e0b", bg: "rgba(245,158,11,0.08)" },
  PC: { label: "Physique-Chimie", color: "#38bdf8", bg: "rgba(56,189,248,0.08)" },
  SVT: { label: "SVT", color: "#4ade80", bg: "rgba(74,222,128,0.08)" },
};

function scoreColor(score: number | null): string {
  if (score === null) return "rgba(245,240,232,0.15)";
  if (score >= 70) return "#1d9e75";
  if (score >= 40) return "#f59e0b";
  return "#ef4444";
}

export function SubjectView({
  studentId, subject, apiBase, onStartTutor, onStartLab, onStartAssessment,
}: Props) {
  const [competences, setCompetences] = useState<Competence[]>([]);
  const [expandedComp, setExpandedComp] = useState<string | null>(null);
  const [leconsByComp, setLeconsByComp] = useState<Record<string, Lecon[]>>({});
  const [tpFiches, setTpFiches] = useState<TpFiche[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingAssessment, setGeneratingAssessment] = useState<string | null>(null);

  const meta = SUBJECT_META[subject] ?? SUBJECT_META.MATHS;

  useEffect(() => {
    Promise.all([
      fetch(`${apiBase}/curriculum/competences?subject=${subject}`).then((r) => r.json()),
      fetch(`${apiBase}/curriculum/tp-fiches?subject=${subject === "PC" ? "PC" : subject === "SVT" ? "SVT" : ""}`).then((r) => r.json()).catch(() => []),
    ])
      .then(([comps, tps]) => {
        setCompetences(comps);
        setTpFiches(Array.isArray(tps) ? tps : []);
      })
      .finally(() => setLoading(false));
  }, [subject, apiBase]);

  const expandCompetence = async (comp: Competence) => {
    if (expandedComp === comp.id) {
      setExpandedComp(null);
      return;
    }
    setExpandedComp(comp.id);
    if (!leconsByComp[comp.id]) {
      const detail = await fetch(`${apiBase}/curriculum/competences/${comp.id}`).then((r) => r.json());
      setLeconsByComp((prev) => ({ ...prev, [comp.id]: detail.lecons ?? [] }));
    }
  };

  const generateAndStartAssessment = async (competenceId: string, libelle: string) => {
    setGeneratingAssessment(competenceId);
    try {
      // Generate formative questions
      const generated = await fetch(`${apiBase}/assessments/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competenceId, type: "formative", questionCount: 3 }),
      }).then((r) => r.json());

      // Persist
      const saved = await fetch(`${apiBase}/assessments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "formative",
          subject,
          competenceId,
          questions: generated.questions,
          markdownText: generated.markdownText,
        }),
      }).then((r) => r.json());

      onStartAssessment(saved.assessmentId, libelle, generated.questions);
    } catch {
      // silent — student can retry
    } finally {
      setGeneratingAssessment(null);
    }
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ color: "rgba(245,240,232,0.3)", fontSize: 14 }}>Chargement…</span>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 32px" }}>
      {/* Subject header */}
      <div style={{ marginBottom: 24 }}>
        <h2
          style={{
            fontSize: 22,
            fontWeight: 700,
            color: meta.color,
            letterSpacing: "-0.3px",
            marginBottom: 4,
          }}
        >
          {meta.label}
        </h2>
        <p style={{ fontSize: 13, color: "rgba(245,240,232,0.4)" }}>
          {competences.length} compétence(s) · Programme 3ème DPFC
        </p>
      </div>

      {/* Competences */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 28 }}>
        {competences.map((comp) => {
          const isExpanded = expandedComp === comp.id;
          const compLecons = leconsByComp[comp.id] ?? [];

          return (
            <div
              key={comp.id}
              style={{
                background: isExpanded ? meta.bg : "rgba(255,255,255,0.04)",
                border: `1px solid ${isExpanded ? meta.color + "40" : "rgba(255,255,255,0.08)"}`,
                borderRadius: 16,
                overflow: "hidden",
                transition: "background 0.2s, border-color 0.2s",
              }}
            >
              {/* Competence header — tap to expand */}
              <button
                onClick={() => expandCompetence(comp)}
                style={{
                  width: "100%",
                  background: "none",
                  border: "none",
                  padding: "16px 18px",
                  cursor: "pointer",
                  textAlign: "left",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                }}
              >
                <div style={{ flex: 1 }}>
                  <span
                    style={{
                      fontSize: 10,
                      color: meta.color,
                      fontWeight: 600,
                      letterSpacing: "0.5px",
                      textTransform: "uppercase",
                      display: "block",
                      marginBottom: 4,
                    }}
                  >
                    {comp.id}
                  </span>
                  <span
                    style={{
                      fontSize: 14,
                      color: "#f5f0e8",
                      fontWeight: 600,
                      lineHeight: 1.4,
                    }}
                  >
                    {comp.libelle}
                  </span>
                </div>
                <span
                  style={{
                    color: meta.color,
                    fontSize: 18,
                    transition: "transform 0.2s",
                    transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)",
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  →
                </span>
              </button>

              {/* Leçons list */}
              {isExpanded && (
                <div
                  style={{
                    borderTop: "1px solid rgba(255,255,255,0.06)",
                    padding: "10px 18px 14px",
                  }}
                >
                  {compLecons.length === 0 && (
                    <p style={{ fontSize: 13, color: "rgba(245,240,232,0.3)", padding: "8px 0" }}>
                      Chargement…
                    </p>
                  )}
                  {compLecons.map((lecon) => (
                    <button
                      key={lecon.id}
                      onClick={() => onStartTutor(lecon.id, lecon.leconTitre, comp.libelle)}
                      style={{
                        width: "100%",
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid rgba(255,255,255,0.07)",
                        borderRadius: 12,
                        padding: "12px 14px",
                        cursor: "pointer",
                        textAlign: "left",
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        marginBottom: 8,
                      }}
                    >
                      <span
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: "50%",
                          background: meta.color + "20",
                          color: meta.color,
                          fontSize: 12,
                          fontWeight: 700,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        {lecon.leconNumero}
                      </span>
                      <span style={{ fontSize: 14, color: "#f5f0e8", flex: 1, lineHeight: 1.3 }}>
                        {lecon.leconTitre}
                      </span>
                      <span style={{ color: "rgba(245,240,232,0.3)", fontSize: 16, flexShrink: 0 }}>
                        →
                      </span>
                    </button>
                  ))}

                  {/* Quick formative assessment for this competence */}
                  <button
                    onClick={() => generateAndStartAssessment(comp.id, comp.libelle)}
                    disabled={generatingAssessment === comp.id}
                    style={{
                      width: "100%",
                      background: "none",
                      border: `1px dashed ${meta.color}50`,
                      borderRadius: 12,
                      padding: "10px 14px",
                      cursor: "pointer",
                      textAlign: "left",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      color: meta.color,
                      fontSize: 13,
                      opacity: generatingAssessment === comp.id ? 0.5 : 0.8,
                    }}
                  >
                    <span style={{ fontSize: 16 }}>✦</span>
                    {generatingAssessment === comp.id
                      ? "Génération des questions…"
                      : "S'auto-évaluer sur cette compétence"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* TP Fiches section — only for PC and SVT */}
      {(subject === "PC" || subject === "SVT") && tpFiches.length > 0 && (
        <div>
          <h3
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: "rgba(245,240,232,0.5)",
              letterSpacing: "0.5px",
              textTransform: "uppercase",
              marginBottom: 12,
            }}
          >
            Travaux Pratiques
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {tpFiches.map((tp) => (
              <button
                key={tp.id}
                onClick={() => onStartLab(tp.id)}
                style={{
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 14,
                  padding: "14px 16px",
                  cursor: "pointer",
                  textAlign: "left",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <span style={{ fontSize: 20, flexShrink: 0 }}>
                  {tp.customSimRequired ? "🧪" : "⚗️"}
                </span>
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: 14, color: "#f5f0e8", display: "block", lineHeight: 1.3 }}>
                    {tp.titre}
                  </span>
                  <span style={{ fontSize: 11, color: "rgba(245,240,232,0.35)", marginTop: 2, display: "block" }}>
                    {tp.phetSimUrl ? "Simulation PhET" : "Simulation interactive"}
                  </span>
                </div>
                <span style={{ color: "rgba(245,240,232,0.3)", fontSize: 16 }}>→</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
```

---

## PART 5 — TUTOR CHAT

Create `[frontend]/src/components/StudentApp/TutorChat.tsx`:

```tsx
import { useState, useEffect, useRef, useCallback } from "react";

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
}

export function TutorChat({
  studentId, leconId, leconTitre, competenceLibelle, apiBase, onNameResolved,
}: Props) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch(`${apiBase}/tutor/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, leconId }),
    })
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((data) => {
        setSessionId(data.sessionId);
        setMessages([{ role: "assistant", content: data.sessionOpener }]);
        // The session opener is in the student's name context — extract it later
      })
      .catch(() => setError("Impossible de démarrer la session."))
      .finally(() => setLoading(false));
  }, [studentId, leconId, apiBase]);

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
        <span style={{ color: "#ef4444", fontSize: 14, textAlign: "center" }}>{error}</span>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Leçon label */}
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

      {/* Messages */}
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
                borderRadius:
                  msg.role === "user"
                    ? "18px 18px 4px 18px"
                    : "18px 18px 18px 4px",
                background:
                  msg.role === "user"
                    ? "#1d9e75"
                    : "rgba(255,255,255,0.07)",
                border:
                  msg.role === "user"
                    ? "none"
                    : "1px solid rgba(255,255,255,0.1)",
                fontSize: 15,
                lineHeight: 1.6,
                color: msg.role === "user" ? "#fff" : "#f5f0e8",
              }}
            >
              {msg.content ||
                (streaming && i === messages.length - 1 ? (
                  <span style={{ opacity: 0.4 }}>…</span>
                ) : null)}
            </div>
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>

      {/* Input */}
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
    </div>
  );
}
```

---

## PART 6 — WIRE VIRTUALLAB AND ASSESSMENTVIEW

`VirtualLab` and `AssessmentView` already exist. They are rendered directly
in `StudentApp.tsx` via the view stack — no changes needed to those components.

The VirtualLab component uses its own dark-ish styling (white background on
the sim iframe, chat below). It will contrast slightly against the dark shell
but this is acceptable for the pilot — the sim content needs a light background
for readability. No restyling of VirtualLab is required.

---

## PART 7 — SUBSCRIPTION VIEW

Create `[frontend]/src/components/StudentApp/SubscriptionView.tsx`:

```tsx
import { useState, useEffect } from "react";
import { PaymentFlow } from "../Subscription/PaymentFlow";
import { SubscriptionStatus } from "../Subscription/SubscriptionStatus";

interface Tier {
  id: string;
  labelFr: string;
  priceXof: number;
  durationDays: number;
  subjectsAllowed: string[];
}

interface SubStatus {
  canAccess: boolean;
  isPilotBypass: boolean;
  hasActiveSubscription: boolean;
  tierId?: string | null;
  subjectsAllowed: string[];
  expiresAt?: string | null;
}

interface Props {
  studentId: string;
  subStatus: SubStatus | null;
  apiBase: string;
  onStatusChange: (status: SubStatus) => void;
}

export function SubscriptionView({ studentId, subStatus, apiBase, onStatusChange }: Props) {
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [showPayment, setShowPayment] = useState(false);

  useEffect(() => {
    fetch(`${apiBase}/payments/tiers`)
      .then((r) => r.json())
      .then(setTiers)
      .catch(() => {});
  }, [apiBase]);

  const refreshStatus = () => {
    fetch(`${apiBase}/payments/status/${studentId}`)
      .then((r) => r.json())
      .then(onStatusChange)
      .catch(() => {});
  };

  return (
    <div
      style={{
        flex: 1,
        overflowY: "auto",
        padding: "24px 20px 40px",
      }}
    >
      <h2
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: "#f5f0e8",
          marginBottom: 20,
          letterSpacing: "-0.3px",
        }}
      >
        Abonnement
      </h2>

      {/* Current status */}
      {subStatus && (
        <div style={{ marginBottom: 28 }}>
          <SubscriptionStatus
            status={subStatus}
            onSubscribe={() => setShowPayment(true)}
          />
        </div>
      )}

      {/* Pilot bypass note */}
      {subStatus?.isPilotBypass && (
        <div
          style={{
            background: "rgba(29,158,117,0.1)",
            border: "1px solid rgba(29,158,117,0.2)",
            borderRadius: 14,
            padding: "16px 18px",
            marginBottom: 24,
          }}
        >
          <p style={{ fontSize: 14, color: "#1d9e75", fontWeight: 600, marginBottom: 4 }}>
            Accès pilote actif
          </p>
          <p style={{ fontSize: 13, color: "rgba(245,240,232,0.5)", lineHeight: 1.5 }}>
            Ton école participe au programme pilote Edukaci. Tu as accès gratuit
            à toutes les matières pendant toute la durée du pilote.
          </p>
        </div>
      )}

      {/* Payment flow — shown when subscribing */}
      {(!subStatus?.isPilotBypass) && (
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 600, color: "#f5f0e8", marginBottom: 16 }}>
            Nos offres
          </h3>
          <PaymentFlow
            studentId={studentId}
            tiers={tiers}
            apiBase={apiBase}
            onSuccess={refreshStatus}
          />
        </div>
      )}
    </div>
  );
}
```

---

## PART 8 — REGISTER ROUTE IN APP.TSX

In the main `App.tsx` (or wherever routes are defined), add:

```tsx
import { StudentApp } from "./components/StudentApp/StudentApp";

// Add this route (exact path depends on your router setup):
<Route path="/student/:studentId" element={<StudentAppWrapper />} />

// Wrapper to extract param:
function StudentAppWrapper() {
  const { studentId } = useParams<{ studentId: string }>();
  if (!studentId) return <div>Student ID manquant</div>;
  return <StudentApp studentId={studentId} />;
}
```

Also create `[frontend]/src/components/StudentApp/index.ts`:
```typescript
export { StudentApp } from "./StudentApp";
```

---

## PART 9 — VERIFICATION CHECKLIST

**Route:**
- [ ] `http://localhost:[port]/student/<seeded-student-uuid>` loads without errors
- [ ] Page title shows "Edukaci" in the top bar with green color
- [ ] Pilot bypass badge visible in top bar ("Pilote ✓")
- [ ] Dark background (`#0f0d0b` or close) visible
- [ ] Sora font loaded (check in DevTools Network tab)

**Home screen:**
- [ ] 3 subject cards visible (Mathématiques, Physique-Chimie, SVT)
- [ ] Cards have correct color coding (amber, sky blue, leaf green)
- [ ] Tapping a card navigates to SubjectView (no page reload)
- [ ] Back arrow appears in top bar after navigating

**Subject view — Maths:**
- [ ] All 3 competences listed (CI-MATHS-3E-C01, C02, C03)
- [ ] Tapping a competence expands it to show leçons
- [ ] All 6 leçons visible under C01
- [ ] Tapping a leçon navigates to TutorChat
- [ ] "S'auto-évaluer" button visible under each expanded competence
- [ ] No TP fiches section shown for Maths (correct — Maths has no TPs)

**Subject view — PC:**
- [ ] Competences expand correctly
- [ ] TP Fiches section visible at bottom
- [ ] CI-TP-PC-3E-01 and CI-TP-PC-3E-02 listed
- [ ] Tapping a TP fiche navigates to VirtualLab

**Subject view — SVT:**
- [ ] TP Fiches section shows CI-TP-SVT-3E-15/16/17
- [ ] Custom sim fiches show "Simulation interactive" label

**Tutor chat:**
- [ ] Session starts automatically — no blank screen
- [ ] Session opener appears as first assistant message
- [ ] Session opener is non-null and grounded in the DPFC situation
- [ ] Typing a message and pressing Enter sends it
- [ ] Response streams progressively (not all at once)
- [ ] Response ends with a question mark (Socratic constraint)
- [ ] 402 for non-pilot student shows subscription error (not a crash)

**Assessment flow:**
- [ ] Tapping "S'auto-évaluer" shows "Génération des questions…" state
- [ ] After ~3-5 seconds, AssessmentView renders with 3 questions
- [ ] MCQ choices are tappable
- [ ] Submit button activates after all questions answered
- [ ] Results show after submission with explanation per question

**Subscription view:**
- [ ] Tapping the "Pilote ✓" badge in top bar opens SubscriptionView
- [ ] Pilot bypass message displayed correctly
- [ ] Tiers list not shown for pilot students (or shown greyed — either is fine)

**Mobile layout:**
- [ ] Open in Chrome DevTools mobile viewport (375px width)
- [ ] All cards readable without horizontal scroll
- [ ] Input textarea and send button both accessible above keyboard
- [ ] No text overflow on any card

**TypeScript:**
```
pnpm --filter @workspace/web-app tsc --noEmit
```
- [ ] Zero errors

**Commit when all checks pass:**
```
feat: student dashboard — home screen, subject view, tutor chat, lab/assessment/subscription integration
```

---

## DESIGN NOTES FOR THE AGENT

The dark theme is intentional and load-bearing — do not switch to a light
theme. The target users study at night under desk lamps. A white screen in
a dark room is painful. The dark warm palette reduces eye strain and signals
that this is a serious study tool, not a game.

The Sora font import must be in the HTML template `<head>`, not in a CSS file
that loads after render. Without it, the heading "Quelle matière aujourd'hui?"
renders in fallback system-ui and the design loses its character.

The view stack approach (push/pop) gives a native mobile app feel without
React Router complexity. The back arrow appears automatically when the stack
depth is > 1. No scroll position needs to be managed between views because
each view is independently scrollable within its container.

The "S'auto-évaluer" button generates a new formative assessment on every tap.
This is intentional — assessment questions are generated fresh each time so
the student gets varied practice. The generation takes 3-5 seconds. The
"Génération des questions…" loading state is the correct UX for this delay.

---

*Edukaci Student Dashboard Prompt v1.0*
*March 2026 — student-facing frontend, all six backend stages complete*
*Railway EU (Belgium / GCP eu-west) — ARTCI Loi n°2013-450 compliant*
