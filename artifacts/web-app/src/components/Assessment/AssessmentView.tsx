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
  responseStructure?: {
    type: "explain" | "compare" | "calculate" | "describe" | "free";
    prompts: string[];
  };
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
        typeof data.totalPossibleAutoGraded === "number" ? data.totalPossibleAutoGraded : 0;
      const pending =
        typeof data.pendingManualGrading === "number" ? data.pendingManualGrading : 0;

      setSummary({ totalScored: scored, totalPossible: possible, pendingManualGrading: pending });
      setSubmitted(true);
      onComplete?.(scored, possible);
    } catch {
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
      <div style={{ flex: 1, overflowY: "auto", padding: "16px 16px 8px" }}>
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
                {Math.round(summary.totalScored)}/{summary.totalPossible} pt
                {summary.totalPossible > 1 ? "s" : ""} (questions à choix)
              </p>
            )}
            {summary.pendingManualGrading > 0 && (
              <p style={{ fontSize: 12, color: "#fbbf24", lineHeight: 1.4 }}>
                {summary.pendingManualGrading} question
                {summary.pendingManualGrading > 1 ? "s ouvertes" : " ouverte"} envoyée
                {summary.pendingManualGrading > 1 ? "s" : ""} à ton professeur pour correction.
              </p>
            )}
          </div>
        )}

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
