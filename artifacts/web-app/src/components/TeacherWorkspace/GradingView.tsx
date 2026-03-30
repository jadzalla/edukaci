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

const WRITING_LABELS = [
  { score: 0, label: "Fragment / non structuré", color: "#ef4444" },
  { score: 1, label: "Complet mais mal structuré", color: "#f59e0b" },
  { score: 2, label: "Bien rédigé et structuré", color: "#1d9e75" },
];

export function GradingView({ teacherId, apiBase = "/api", onPendingCountChange }: Props) {
  const [responses, setResponses] = useState<PendingResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [scores, setScores] = useState<Record<string, number | "">>({});
  const [writingScores, setWritingScores] = useState<Record<string, number | null>>({});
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
      const ws = writingScores[r.responseId];
      await fetch(`${apiBase}/teachers/${teacherId}/grade-response`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          responseId: r.responseId,
          scoreAwarded: Number(score),
          ...(ws !== null && ws !== undefined ? { writingScore: ws } : {}),
        }),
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
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 200, fontSize: 14, color: "rgba(26,26,26,0.35)" }}>
        Chargement…
      </div>
    );
  }

  if (pending.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 240, gap: 10, padding: "0 32px", textAlign: "center" }}>
        <span style={{ fontSize: 28 }}>✓</span>
        <p style={{ fontSize: 14, fontWeight: 700, color: "#1d9e75" }}>
          {gradedCount > 0
            ? `${gradedCount} réponse${gradedCount > 1 ? "s" : ""} corrigée${gradedCount > 1 ? "s" : ""} cette session.`
            : "Aucune réponse en attente."}
        </p>
        <p style={{ fontSize: 12, color: "rgba(26,26,26,0.35)", lineHeight: 1.5 }}>
          Les nouvelles réponses apparaîtront ici automatiquement.
        </p>
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 16px 32px" }}>
      <p style={{ fontSize: 12, color: "rgba(26,26,26,0.35)", marginBottom: 14 }}>
        {pending.length} réponse{pending.length > 1 ? "s" : ""} en attente
        {gradedCount > 0 && ` · ${gradedCount} corrigée${gradedCount > 1 ? "s" : ""} cette session`}
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {pending.map((r) => (
          <div
            key={r.responseId}
            style={{
              background: "#fff",
              border: "1px solid rgba(26,26,26,0.09)",
              borderRadius: 16,
              overflow: "hidden",
            }}
          >
            {/* Card header */}
            <div
              style={{
                padding: "12px 16px",
                background: "rgba(26,26,26,0.02)",
                borderBottom: "1px solid rgba(26,26,26,0.07)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, color: "#1a1a1a" }}>{r.studentName}</p>
                <p style={{ fontSize: 11, color: "rgba(26,26,26,0.4)", marginTop: 2 }}>
                  {ASSESSMENT_TYPE_LABELS[r.assessmentType] ?? r.assessmentType}
                  {" · "}
                  <span style={{ fontFamily: "monospace", color: "#1d9e75" }}>{r.competenceId}</span>
                  {r.submittedAt && <> · {timeAgo(r.submittedAt)}</>}
                </p>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "rgba(26,26,26,0.4)",
                  background: "rgba(26,26,26,0.06)",
                  borderRadius: 10,
                  padding: "3px 8px",
                  flexShrink: 0,
                }}
              >
                /{r.maxScore} pts
              </span>
            </div>

            {/* Question */}
            <div style={{ padding: "12px 16px 8px" }}>
              <p style={{ fontSize: 10, fontWeight: 700, color: "rgba(26,26,26,0.35)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>
                Question
              </p>
              <p style={{ fontSize: 13, color: "#1a1a1a", lineHeight: 1.6 }}>{r.questionText}</p>
            </div>

            {/* Student response */}
            <div style={{ padding: "0 16px 10px" }}>
              <p style={{ fontSize: 10, fontWeight: 700, color: "rgba(26,26,26,0.35)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>
                Réponse de l'élève
              </p>
              <div
                style={{
                  background: "rgba(56,189,248,0.06)",
                  border: "1px solid rgba(56,189,248,0.2)",
                  borderRadius: 10,
                  padding: "10px 12px",
                }}
              >
                <p style={{ fontSize: 13, color: "#1a1a1a", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                  {r.responseText}
                </p>
              </div>
            </div>

            {/* Model answer toggle */}
            <div style={{ padding: "0 16px 10px" }}>
              <button
                onClick={() => setShowAnswer((s) => ({ ...s, [r.responseId]: !s[r.responseId] }))}
                style={{
                  background: "none",
                  border: "none",
                  padding: "4px 0",
                  fontSize: 12,
                  color: "#1d9e75",
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                {showAnswer[r.responseId] ? "▲ Masquer les éléments de réponse" : "▼ Voir les éléments de réponse"}
              </button>
              {showAnswer[r.responseId] && (
                <div
                  style={{
                    marginTop: 8,
                    background: "rgba(29,158,117,0.05)",
                    border: "1px solid rgba(29,158,117,0.15)",
                    borderRadius: 10,
                    padding: "10px 12px",
                  }}
                >
                  <p style={{ fontSize: 11, fontWeight: 700, color: "#1d9e75", marginBottom: 6 }}>Réponse attendue</p>
                  <p style={{ fontSize: 13, color: "#1a1a1a", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{r.correctAnswer}</p>
                  {r.explanation && r.explanation !== r.correctAnswer && (
                    <>
                      <p style={{ fontSize: 11, fontWeight: 700, color: "#1d9e75", marginTop: 10, marginBottom: 4 }}>Explication</p>
                      <p style={{ fontSize: 12, color: "rgba(26,26,26,0.6)", lineHeight: 1.5 }}>{r.explanation}</p>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Writing quality */}
            <div style={{ padding: "10px 16px 0", borderTop: "1px solid rgba(26,26,26,0.07)" }}>
              <p style={{ fontSize: 10, fontWeight: 700, color: "rgba(26,26,26,0.35)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 }}>
                Qualité d'expression <span style={{ fontSize: 9, fontWeight: 400, letterSpacing: 0 }}>(optionnel)</span>
              </p>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {WRITING_LABELS.map(({ score: ws, label, color }) => {
                  const selected = writingScores[r.responseId] === ws;
                  return (
                    <button
                      key={ws}
                      onClick={() =>
                        setWritingScores((s) => ({
                          ...s,
                          [r.responseId]: selected ? null : ws,
                        }))
                      }
                      style={{
                        padding: "5px 10px",
                        borderRadius: 8,
                        border: selected ? "none" : `1px solid ${color}40`,
                        background: selected ? color : `${color}10`,
                        color: selected ? "#fff" : color,
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        transition: "background 0.12s, color 0.12s",
                      }}
                    >
                      {ws} — {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Score input */}
            <div
              style={{
                padding: "10px 16px 16px",
                display: "flex",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, color: "rgba(26,26,26,0.5)", flexShrink: 0 }}>Note :</span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {Array.from({ length: r.maxScore + 1 }, (_, i) => i).map((n) => (
                    <button
                      key={n}
                      onClick={() => setScores((s) => ({ ...s, [r.responseId]: n }))}
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        border: scores[r.responseId] === n ? "none" : "1px solid rgba(26,26,26,0.15)",
                        background: scores[r.responseId] === n ? "#1d9e75" : "#fff",
                        color: scores[r.responseId] === n ? "#fff" : "#1a1a1a",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        transition: "background 0.12s, color 0.12s",
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <span style={{ fontSize: 13, color: "rgba(26,26,26,0.35)", flexShrink: 0 }}>/ {r.maxScore}</span>
              </div>

              <button
                onClick={() => submitGrade(r)}
                disabled={scores[r.responseId] === "" || scores[r.responseId] === undefined || grading[r.responseId]}
                style={{
                  padding: "10px 20px",
                  borderRadius: 12,
                  border: "none",
                  background: scores[r.responseId] !== undefined && scores[r.responseId] !== "" ? "#1d9e75" : "rgba(29,158,117,0.2)",
                  color: scores[r.responseId] !== undefined && scores[r.responseId] !== "" ? "#fff" : "rgba(29,158,117,0.5)",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: scores[r.responseId] !== undefined && scores[r.responseId] !== "" ? "pointer" : "default",
                  fontFamily: "inherit",
                  flexShrink: 0,
                  transition: "background 0.12s, color 0.12s",
                }}
              >
                {grading[r.responseId] ? "…" : "Valider"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
