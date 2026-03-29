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
  assessmentId, studentId, questions, competenceLibelle, apiBase = "/api", onComplete
}: Props) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<QuestionResult[] | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState<{
    totalScored: number; totalPossible: number; pending: number;
  } | null>(null);

  const handleChange = (questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const canSubmit = questions.every((q) => answers[q.id]?.trim());

  const submit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${apiBase}/assessments/${assessmentId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          responses: Object.entries(answers).map(([questionId, responseText]) => ({
            questionId,
            responseText,
          })),
        }),
      });
      const data = await res.json();
      setResults(data.results);
      setSummary({
        totalScored: data.totalScored,
        totalPossible: data.totalPossibleAutoGraded,
        pending: data.pendingManualGrading,
      });
      onComplete?.(data.totalScored, data.totalPossibleAutoGraded);
    } catch {
      // silent — student can retry
    } finally {
      setSubmitting(false);
    }
  };

  const resultMap = new Map(results?.map((r) => [r.questionId, r]) ?? []);

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-4 pb-2 border-b border-gray-100 shrink-0">
        <p className="text-xs text-gray-400">Évaluation</p>
        <p className="text-sm font-semibold text-gray-800 line-clamp-2">{competenceLibelle}</p>
        <p className="text-xs text-gray-500 mt-0.5">{questions.length} question(s)</p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3">
        {questions.map((q, i) => {
          const r = resultMap.get(q.id);
          return (
            <QuestionCard
              key={q.id}
              question={q}
              index={i + 1}
              value={answers[q.id] ?? ""}
              onChange={handleChange}
              showResult={results !== null}
              isCorrect={r?.isCorrect ?? null}
              explanation={r?.explanation ?? q.explanation}
            />
          );
        })}
      </div>

      {summary && (
        <div className="shrink-0 px-4 py-3 bg-green-50 border-t border-green-200 text-center">
          <p className="text-sm font-semibold text-green-800">
            {summary.totalScored}/{summary.totalPossible} pts (questions à choix)
          </p>
          {summary.pending > 0 && (
            <p className="text-xs text-amber-700 mt-1">
              {summary.pending} question(s) ouverte(s) en attente de correction par le professeur
            </p>
          )}
        </div>
      )}

      {!results && (
        <div className="shrink-0 px-4 pb-4 pt-2 border-t border-gray-100">
          <button
            onClick={submit}
            disabled={!canSubmit || submitting}
            className="w-full py-3 rounded-xl bg-green-700 text-white text-sm font-medium disabled:opacity-40 active:bg-green-800"
          >
            {submitting ? "Envoi en cours…" : "Soumettre mes réponses"}
          </button>
          {!canSubmit && (
            <p className="text-xs text-gray-400 text-center mt-1">
              Réponds à toutes les questions avant de soumettre.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
