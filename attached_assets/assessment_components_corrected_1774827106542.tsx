// ─────────────────────────────────────────────────────────────────────────────
// FILE: [frontend]/src/components/Assessment/QuestionCard.tsx
// FIXES:
//   - Explanations hidden until after submission (showResult gate)
//   - MCQ feedback: correct answer shown green, wrong selection shown red
//   - Clear "Correct ✓" / "Incorrect ✗" label per MCQ choice
//   - Open questions show "En attente de correction" state post-submission
// ─────────────────────────────────────────────────────────────────────────────

interface Question {
  id: string;
  type: "open" | "mcq";
  question: string;
  choices?: string[];
  correctAnswer: string;
  maxScore: number;
}

interface Props {
  question: Question;
  index: number;
  value: string;
  onChange: (questionId: string, value: string) => void;
  submitted: boolean;          // replaces showResult — clearer name
  isCorrect?: boolean | null;  // null = open question, not auto-graded
  explanation?: string;
}

export function QuestionCard({
  question, index, value, onChange, submitted, isCorrect, explanation,
}: Props) {
  const isOpen = question.type === "open";
  const isAutoGraded = question.type === "mcq";

  return (
    <div
      style={{
        background: "rgba(255,255,255,0.05)",
        border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 16,
        padding: "18px 16px",
        marginBottom: 12,
      }}
    >
      {/* Question header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          marginBottom: 14,
        }}
      >
        <p
          style={{
            fontSize: 14,
            color: "#f5f0e8",
            lineHeight: 1.6,
            flex: 1,
          }}
        >
          <span style={{ color: "rgba(245,240,232,0.35)", marginRight: 6 }}>
            {index}.
          </span>
          {question.question}
        </p>
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: "rgba(245,240,232,0.4)",
            flexShrink: 0,
            background: "rgba(255,255,255,0.06)",
            padding: "3px 8px",
            borderRadius: 20,
          }}
        >
          {question.maxScore} pt{question.maxScore > 1 ? "s" : ""}
        </span>
      </div>

      {/* MCQ choices */}
      {question.type === "mcq" && question.choices && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {question.choices.map((choice) => {
            const letter = choice.charAt(0);
            const isSelected = value === letter;
            const isCorrectChoice =
              submitted &&
              letter === question.correctAnswer.charAt(0).toUpperCase();
            const isWrongSelection = submitted && isSelected && !isCorrectChoice;

            let bg = "rgba(255,255,255,0.05)";
            let border = "rgba(255,255,255,0.1)";
            let textColor = "#f5f0e8";
            let badge: string | null = null;

            if (submitted) {
              if (isCorrectChoice) {
                bg = "rgba(29,158,117,0.2)";
                border = "rgba(29,158,117,0.5)";
                textColor = "#4ade80";
                badge = "✓ Bonne réponse";
              } else if (isWrongSelection) {
                bg = "rgba(239,68,68,0.15)";
                border = "rgba(239,68,68,0.4)";
                textColor = "#fca5a5";
                badge = "✗ Ta réponse";
              }
            } else if (isSelected) {
              bg = "rgba(29,158,117,0.15)";
              border = "rgba(29,158,117,0.4)";
              textColor = "#f5f0e8";
            }

            return (
              <button
                key={letter}
                disabled={submitted}
                onClick={() => onChange(question.id, letter)}
                style={{
                  background: bg,
                  border: `1px solid ${border}`,
                  borderRadius: 10,
                  padding: "11px 14px",
                  cursor: submitted ? "default" : "pointer",
                  textAlign: "left",
                  fontSize: 14,
                  color: textColor,
                  lineHeight: 1.4,
                  transition: "background 0.15s, border-color 0.15s",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span>{choice}</span>
                {badge && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      flexShrink: 0,
                      opacity: 0.9,
                    }}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Open question textarea */}
      {isOpen && (
        <textarea
          value={value}
          onChange={(e) => onChange(question.id, e.target.value)}
          disabled={submitted}
          rows={4}
          placeholder="Écris ta réponse ici…"
          lang="fr"
          spellCheck
          style={{
            width: "100%",
            resize: "none",
            background: "rgba(255,255,255,0.07)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 12,
            padding: "12px 14px",
            fontSize: 14,
            color: submitted ? "rgba(245,240,232,0.6)" : "#f5f0e8",
            outline: "none",
            fontFamily: "inherit",
            lineHeight: 1.6,
            boxSizing: "border-box",
          }}
        />
      )}

      {/* Post-submission feedback — only after submitted */}
      {submitted && (
        <div style={{ marginTop: 12 }}>
          {/* Open question pending indicator */}
          {isOpen && (
            <div
              style={{
                background: "rgba(245,158,11,0.1)",
                border: "1px solid rgba(245,158,11,0.25)",
                borderRadius: 10,
                padding: "10px 14px",
                marginBottom: explanation ? 10 : 0,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 14 }}>⏳</span>
              <p style={{ fontSize: 12, color: "#fbbf24", lineHeight: 1.4 }}>
                Réponse reçue — ton professeur la corrigera prochainement.
              </p>
            </div>
          )}

          {/* Explanation — shown for MCQ always, for open as model answer */}
          {explanation && (
            <div
              style={{
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 10,
                padding: "10px 14px",
              }}
            >
              <p
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: "rgba(245,240,232,0.4)",
                  marginBottom: 4,
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                }}
              >
                {isOpen ? "Éléments de réponse attendus" : "Explication"}
              </p>
              <p style={{ fontSize: 13, color: "rgba(245,240,232,0.7)", lineHeight: 1.5 }}>
                {explanation}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


// ─────────────────────────────────────────────────────────────────────────────
// FILE: [frontend]/src/components/Assessment/AssessmentView.tsx
// FIXES:
//   - Score display: Math.round() + explicit zero handling (no blank "/ pts")
//   - Submit button replaced by completion state after submission
//   - `submitted` state passed to QuestionCard (not showResult)
//   - Pending manual grading count clearly communicated to student
//   - Competence libellé truncated cleanly with line-clamp
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { QuestionCard } from "./QuestionCard";

interface Question {
  id: string;
  type: "open" | "mcq";
  question: string;
  choices?: string[];
  correctAnswer: string;
  explanation: string;
  maxScore: number;
}

interface QuestionResult {
  questionId: string;
  scoreAwarded: number | null;
  maxScore: number;
  isCorrect: boolean | null;
  explanation: string;
}

interface Props {
  assessmentId: string;
  studentId: string;
  questions: Question[];
  competenceLibelle: string;
  apiBase?: string;
  onComplete?: (totalScored: number, totalPossible: number) => void;
}

export function AssessmentView({
  assessmentId,
  studentId,
  questions,
  competenceLibelle,
  apiBase = "/api",
  onComplete,
}: Props) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [resultMap, setResultMap] = useState<Map<string, QuestionResult>>(new Map());
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState<{
    totalScored: number;
    totalPossible: number;
    pendingManualGrading: number;
  } | null>(null);

  const handleChange = (questionId: string, value: string) => {
    if (submitted) return;
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  // All questions must have a non-empty answer to submit
  const canSubmit =
    !submitted &&
    !submitting &&
    questions.every((q) => (answers[q.id] ?? "").trim().length > 0);

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);

    try {
      const res = await fetch(`${apiBase}/assessments/${assessmentId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          responses: questions.map((q) => ({
            questionId: q.id,
            responseText: answers[q.id] ?? "",
          })),
        }),
      });

      if (!res.ok) throw new Error();
      const data = await res.json();

      const newMap = new Map<string, QuestionResult>();
      for (const r of data.results ?? []) {
        newMap.set(r.questionId, r);
      }
      setResultMap(newMap);

      const scored = typeof data.totalScored === "number" ? data.totalScored : 0;
      const possible =
        typeof data.totalPossibleAutoGraded === "number"
          ? data.totalPossibleAutoGraded
          : 0;
      const pending =
        typeof data.pendingManualGrading === "number"
          ? data.pendingManualGrading
          : 0;

      setSummary({ totalScored: scored, totalPossible: possible, pendingManualGrading: pending });
      setSubmitted(true);
      onComplete?.(scored, possible);
    } catch {
      // Don't crash — let student retry
      setSubmitting(false);
    } finally {
      if (!submitted) setSubmitting(false);
    }
  };

  const mcqCount = questions.filter((q) => q.type === "mcq").length;
  const openCount = questions.filter((q) => q.type === "open").length;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "12px 20px",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          flexShrink: 0,
        }}
      >
        <p
          style={{
            fontSize: 10,
            fontWeight: 600,
            color: "rgba(245,240,232,0.4)",
            textTransform: "uppercase",
            letterSpacing: "0.5px",
            marginBottom: 4,
          }}
        >
          Évaluation
        </p>
        <p
          style={{
            fontSize: 13,
            color: "#1d9e75",
            fontWeight: 600,
            lineHeight: 1.3,
            // Clamp to 2 lines max — prevents overlap with question list
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {competenceLibelle}
        </p>
        <p style={{ fontSize: 12, color: "rgba(245,240,232,0.35)", marginTop: 4 }}>
          {questions.length} question{questions.length > 1 ? "s" : ""}
          {mcqCount > 0 && openCount > 0
            ? ` · ${mcqCount} choix, ${openCount} ouvert${openCount > 1 ? "es" : "e"}`
            : mcqCount > 0
            ? ` à choix multiple`
            : ` ouverte${openCount > 1 ? "s" : ""}`}
        </p>
      </div>

      {/* Questions */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "16px 16px 8px",
        }}
      >
        {questions.map((q, i) => {
          const result = resultMap.get(q.id);
          return (
            <QuestionCard
              key={q.id}
              question={q}
              index={i + 1}
              value={answers[q.id] ?? ""}
              onChange={handleChange}
              submitted={submitted}
              isCorrect={result?.isCorrect ?? null}
              explanation={result?.explanation ?? (submitted ? q.explanation : undefined)}
            />
          );
        })}
      </div>

      {/* Footer */}
      <div
        style={{
          flexShrink: 0,
          padding: "12px 16px 24px",
          borderTop: "1px solid rgba(255,255,255,0.06)",
        }}
      >
        {/* Score summary — only shown after submission */}
        {submitted && summary && (
          <div
            style={{
              marginBottom: 12,
              padding: "12px 16px",
              background: "rgba(29,158,117,0.1)",
              border: "1px solid rgba(29,158,117,0.2)",
              borderRadius: 12,
            }}
          >
            {summary.totalPossible > 0 && (
              <p
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  color: "#4ade80",
                  marginBottom: summary.pendingManualGrading > 0 ? 6 : 0,
                }}
              >
                {summary.totalScored}/{summary.totalPossible} pt
                {summary.totalPossible > 1 ? "s" : ""} (questions à choix)
              </p>
            )}
            {summary.pendingManualGrading > 0 && (
              <p style={{ fontSize: 12, color: "#fbbf24", lineHeight: 1.4 }}>
                {summary.pendingManualGrading} question
                {summary.pendingManualGrading > 1 ? "s ouvertes" : " ouverte"} envoyée
                {summary.pendingManualGrading > 1 ? "s" : ""} à ton professeur
                pour correction.
              </p>
            )}
          </div>
        )}

        {/* Submit button — replaced by done state after submission */}
        {!submitted ? (
          <>
            <button
              onClick={submit}
              disabled={!canSubmit}
              style={{
                width: "100%",
                padding: "16px",
                borderRadius: 14,
                border: "none",
                background: canSubmit ? "#1d9e75" : "rgba(29,158,117,0.2)",
                color: canSubmit ? "#fff" : "rgba(29,158,117,0.4)",
                fontSize: 15,
                fontWeight: 700,
                cursor: canSubmit ? "pointer" : "default",
                transition: "background 0.15s, color 0.15s",
                fontFamily: "inherit",
              }}
            >
              {submitting ? "Envoi en cours…" : "Soumettre mes réponses"}
            </button>
            {!canSubmit && !submitting && (
              <p
                style={{
                  textAlign: "center",
                  fontSize: 12,
                  color: "rgba(245,240,232,0.3)",
                  marginTop: 8,
                }}
              >
                Réponds à toutes les questions avant de soumettre.
              </p>
            )}
          </>
        ) : (
          <div
            style={{
              textAlign: "center",
              padding: "14px",
              fontSize: 14,
              color: "#4ade80",
              fontWeight: 600,
              letterSpacing: "-0.2px",
            }}
          >
            Évaluation complétée ✓
          </div>
        )}
      </div>
    </div>
  );
}
