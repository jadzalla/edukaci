import { useState } from "react";

interface CompetenceOption {
  id: string;
  libelle: string;
  domaine: string;
}

interface GeneratedQuestion {
  id: string;
  type: string;
  question: string;
  choices?: string[];
  correctAnswer: string;
  explanation: string;
  maxScore: number;
}

interface AssessmentPreview {
  classAssessmentId: string;
  assessmentId: string;
  questionCount: number;
  totalPoints: number;
  questions: GeneratedQuestion[];
  markdownText: string;
}

type AssessmentType = "formative" | "pre_pilot" | "post_pilot";

interface Props {
  teacherId: string;
  subject: string;
  competences: CompetenceOption[];
  apiBase?: string;
}

const TYPE_LABELS: Record<AssessmentType, string> = {
  formative: "Formative (fin de leçon)",
  pre_pilot: "Pré-pilote (baseline)",
  post_pilot: "Post-pilote (impact)",
};

export function TeacherAssessmentCreator({ teacherId, subject, competences, apiBase = "/api" }: Props) {
  const [step, setStep] = useState<"type" | "competence" | "generating" | "preview" | "done">("type");
  const [assessmentType, setAssessmentType] = useState<AssessmentType | null>(null);
  const [competenceId, setCompetenceId] = useState<string>("");
  const [preview, setPreview] = useState<AssessmentPreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    if (!assessmentType || !competenceId) return;
    setStep("generating");
    setError(null);
    try {
      const res = await fetch(`${apiBase}/teachers/${teacherId}/create-class-assessment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          competenceId,
          assessmentType,
          questionCount: assessmentType === "formative" ? 3 : 5,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Erreur serveur");
      }
      const data = await res.json();
      setPreview(data);
      setStep("preview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
      setStep("competence");
    }
  };

  const reset = () => {
    setStep("type");
    setAssessmentType(null);
    setCompetenceId("");
    setPreview(null);
    setError(null);
  };

  const s: Record<string, React.CSSProperties> = {
    card: { background: "#f9fafb", borderRadius: 16, padding: 16, marginBottom: 12 },
    label: { fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase" as const, letterSpacing: "0.05em", marginBottom: 8, display: "block" },
    btn: { width: "100%", padding: "12px 16px", borderRadius: 14, border: "1px solid #e5e7eb", background: "white", textAlign: "left" as const, cursor: "pointer", fontSize: 14, color: "#374151", marginBottom: 8 },
    btnActive: { borderColor: "#6366f1", background: "#eef2ff", color: "#4338ca" },
    primary: { width: "100%", padding: "14px 16px", borderRadius: 14, border: "none", background: "#4f46e5", color: "white", fontSize: 14, fontWeight: 600, cursor: "pointer" },
    secondary: { width: "100%", padding: "12px 16px", borderRadius: 14, border: "1px solid #e5e7eb", background: "white", color: "#374151", fontSize: 14, cursor: "pointer" },
    back: { background: "none", border: "none", fontSize: 12, color: "#6b7280", cursor: "pointer", padding: "0 0 12px", display: "block" },
  };

  if (step === "type") {
    return (
      <div style={{ padding: 16 }}>
        <span style={s.label}>Type d'évaluation</span>
        {(Object.entries(TYPE_LABELS) as [AssessmentType, string][]).map(([type, label]) => (
          <button
            key={type}
            onClick={() => { setAssessmentType(type); setStep("competence"); }}
            style={{ ...s.btn, ...(assessmentType === type ? s.btnActive : {}) }}
          >
            <span style={{ fontWeight: 600 }}>{label}</span>
            <span style={{ display: "block", fontSize: 11, color: "#9ca3af", marginTop: 2 }}>
              {type === "formative" && "3 questions · vérification rapide fin de leçon"}
              {type === "pre_pilot" && "5 questions · baseline avant le pilote"}
              {type === "post_pilot" && "5 questions · mesure d'impact après le pilote"}
            </span>
          </button>
        ))}
      </div>
    );
  }

  if (step === "competence") {
    return (
      <div style={{ padding: 16 }}>
        <button onClick={() => setStep("type")} style={s.back}>← Retour</button>
        <span style={s.label}>Choisir la compétence ({subject})</span>
        {error && (
          <div style={{ padding: "10px 12px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 12, marginBottom: 12, fontSize: 12, color: "#dc2626" }}>
            {error}
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
          {competences.map((c) => (
            <button
              key={c.id}
              onClick={() => setCompetenceId(c.id)}
              style={{
                ...s.btn, marginBottom: 0,
                ...(competenceId === c.id ? s.btnActive : {}),
              }}
            >
              <span style={{ fontWeight: 600, fontSize: 13 }}>{c.id}</span>
              <span style={{ display: "block", fontSize: 12, marginTop: 2 }}>{c.libelle}</span>
              <span style={{ display: "block", fontSize: 11, color: "#9ca3af", marginTop: 2 }}>{c.domaine}</span>
            </button>
          ))}
        </div>
        <button
          onClick={generate}
          disabled={!competenceId}
          style={{ ...s.primary, opacity: competenceId ? 1 : 0.4 }}
        >
          Générer l'évaluation →
        </button>
      </div>
    );
  }

  if (step === "generating") {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "48px 24px", textAlign: "center" }}>
        <span style={{ fontSize: 28 }}>🤖</span>
        <p style={{ fontSize: 14, fontWeight: 600, color: "#374151", margin: 0 }}>Génération en cours…</p>
        <p style={{ fontSize: 12, color: "#9ca3af", margin: 0 }}>Claude prépare les questions pour votre classe.</p>
      </div>
    );
  }

  if (step === "preview" && preview) {
    return (
      <div style={{ padding: 16 }}>
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 14, padding: "12px 14px", marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: "#15803d", margin: 0 }}>
            ✓ Évaluation assignée à la classe
          </p>
          <p style={{ fontSize: 11, color: "#166534", margin: "4px 0 0" }}>
            {preview.questionCount} questions · {preview.totalPoints} pts · ID {preview.classAssessmentId.slice(0, 8)}
          </p>
        </div>

        <span style={s.label}>Aperçu des questions</span>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
          {preview.questions.map((q, i) => (
            <div key={q.id} style={{ background: "white", border: "1px solid #f3f4f6", borderRadius: 12, padding: "10px 12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 20, background: q.type === "mcq" ? "#dbeafe" : "#fef9c3", color: q.type === "mcq" ? "#1d4ed8" : "#854d0e" }}>
                  {q.type === "mcq" ? "Choix multiple" : "Ouverte"}
                </span>
                <span style={{ fontSize: 11, color: "#9ca3af" }}>{q.maxScore} pt{q.maxScore > 1 ? "s" : ""}</span>
              </div>
              <p style={{ fontSize: 13, color: "#374151", margin: 0, fontWeight: 500 }}>Q{i + 1}. {q.question}</p>
              {q.type === "mcq" && q.choices && (
                <div style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 2 }}>
                  {q.choices.map((c, ci) => (
                    <p key={ci} style={{ fontSize: 11, color: c.startsWith(q.correctAnswer) ? "#16a34a" : "#6b7280", margin: 0 }}>
                      {c.startsWith(q.correctAnswer) ? "✓ " : ""}{c}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <button onClick={reset} style={s.secondary}>
          + Créer une autre évaluation
        </button>
      </div>
    );
  }

  return null;
}
