import { useState, useEffect } from "react";

interface PendingResponse {
  responseId: string;
  studentId: string;
  studentName: string;
  assessmentType: string;
  questionText: string;
  responseText: string;
  correctAnswer: string;
  explanation: string;
  competenceId: string;
  maxScore: number;
  submittedAt: string | null;
}

interface Props {
  teacherId: string;
  apiBase?: string;
  onPendingCountChange?: (count: number) => void;
}

const ASSESSMENT_TYPE_LABELS: Record<string, string> = {
  pre_pilot: "Pré-pilote",
  post_pilot: "Post-pilote",
  formative: "Formatif",
};

function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `il y a ${days}j`;
  if (hours > 0) return `il y a ${hours}h`;
  if (mins > 0) return `il y a ${mins} min`;
  return "à l'instant";
}

export function GradingView({ teacherId, apiBase = "/api", onPendingCountChange }: Props) {
  const [responses, setResponses] = useState<PendingResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [scores, setScores] = useState<Record<string, number | "">>({});
  const [grading, setGrading] = useState<Record<string, boolean>>({});
  const [graded, setGraded] = useState<Record<string, boolean>>({});
  const [showAnswer, setShowAnswer] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetch(`${apiBase}/teachers/${teacherId}/pending-grades`)
      .then((r) => r.json())
      .then((data: PendingResponse[]) => {
        setResponses(data);
        onPendingCountChange?.(data.length);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [teacherId, apiBase, onPendingCountChange]);

  const submitGrade = async (r: PendingResponse) => {
    const score = scores[r.responseId];
    if (score === "" || score === undefined) return;
    setGrading((g) => ({ ...g, [r.responseId]: true }));

    try {
      await fetch(`${apiBase}/teachers/${teacherId}/grade-response`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responseId: r.responseId, scoreAwarded: Number(score) }),
      });
      setGraded((g) => ({ ...g, [r.responseId]: true }));
      const newCount = responses.filter(
        (resp) => !graded[resp.responseId] && resp.responseId !== r.responseId
      ).length;
      onPendingCountChange?.(newCount);
    } catch {
      // silent — teacher can retry
    } finally {
      setGrading((g) => ({ ...g, [r.responseId]: false }));
    }
  };

  const pending = responses.filter((r) => !graded[r.responseId]);
  const gradedCount = Object.values(graded).filter(Boolean).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-gray-400">
        Chargement…
      </div>
    );
  }

  if (pending.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-48 gap-2 px-4 text-center">
        <span className="text-2xl">✓</span>
        <p className="text-sm font-medium text-green-600">
          {gradedCount > 0
            ? `${gradedCount} réponse${gradedCount > 1 ? "s" : ""} corrigée${gradedCount > 1 ? "s" : ""} cette session.`
            : "Aucune réponse en attente de correction."}
        </p>
        <p className="text-xs text-gray-400">
          Les nouvelles réponses apparaîtront ici automatiquement.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4">
      <p className="text-xs text-gray-500">
        {pending.length} réponse{pending.length > 1 ? "s" : ""} en attente
        {gradedCount > 0 && ` · ${gradedCount} corrigée${gradedCount > 1 ? "s" : ""} cette session`}
      </p>

      {pending.map((r) => (
        <div
          key={r.responseId}
          className="border border-gray-200 rounded-xl overflow-hidden bg-white"
        >
          {/* Card header */}
          <div className="px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-gray-800">{r.studentName}</p>
              <p className="text-xs text-gray-400 mt-0.5">
                {ASSESSMENT_TYPE_LABELS[r.assessmentType] ?? r.assessmentType}
                {" · "}
                <span className="font-mono text-gray-500">{r.competenceId}</span>
                {r.submittedAt && <> · {timeAgo(r.submittedAt)}</>}
              </p>
            </div>
            <span className="text-xs font-bold text-gray-500 shrink-0 bg-gray-100 px-2 py-1 rounded-full">
              /{r.maxScore} pts
            </span>
          </div>

          {/* Question */}
          <div className="px-4 pt-3 pb-2">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              Question
            </p>
            <p className="text-sm text-gray-800 leading-relaxed">{r.questionText}</p>
          </div>

          {/* Student response */}
          <div className="px-4 pb-3">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              Réponse de l'élève
            </p>
            <div className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-2.5">
              <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">
                {r.responseText}
              </p>
            </div>
          </div>

          {/* Model answer — toggle */}
          <div className="px-4 pb-3">
            <button
              onClick={() =>
                setShowAnswer((s) => ({ ...s, [r.responseId]: !s[r.responseId] }))
              }
              className="text-xs text-green-600 font-medium"
            >
              {showAnswer[r.responseId]
                ? "▲ Masquer les éléments de réponse"
                : "▼ Voir les éléments de réponse"}
            </button>
            {showAnswer[r.responseId] && (
              <div className="mt-2 bg-green-50 border border-green-100 rounded-lg px-3 py-2.5 space-y-1.5">
                <p className="text-xs font-semibold text-green-700">Réponse attendue</p>
                <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                  {r.correctAnswer}
                </p>
                {r.explanation && r.explanation !== r.correctAnswer && (
                  <>
                    <p className="text-xs font-semibold text-green-700 mt-1.5">Explication</p>
                    <p className="text-xs text-gray-600 leading-relaxed">{r.explanation}</p>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Score input */}
          <div className="px-4 pb-4 flex items-center gap-3">
            <div className="flex items-center gap-2 flex-1">
              <span className="text-sm text-gray-500 shrink-0">Note :</span>
              <div className="flex gap-1 flex-wrap">
                {Array.from({ length: r.maxScore + 1 }, (_, i) => i).map((n) => (
                  <button
                    key={n}
                    onClick={() => setScores((s) => ({ ...s, [r.responseId]: n }))}
                    className={`w-8 h-8 rounded-lg text-sm font-semibold border transition-colors ${
                      scores[r.responseId] === n
                        ? "bg-green-600 border-green-600 text-white"
                        : "border-gray-200 text-gray-600 bg-white"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <span className="text-sm text-gray-400 shrink-0">/ {r.maxScore}</span>
            </div>

            <button
              onClick={() => submitGrade(r)}
              disabled={
                scores[r.responseId] === "" ||
                scores[r.responseId] === undefined ||
                grading[r.responseId]
              }
              className="shrink-0 px-4 py-2 rounded-xl bg-green-600 text-white text-sm font-semibold disabled:opacity-40 active:bg-green-700"
            >
              {grading[r.responseId] ? "…" : "Valider"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
