interface ResponseStructure {
  type: "explain" | "compare" | "calculate" | "describe" | "free";
  prompts: string[];
}

interface Question {
  id: string;
  type: "open" | "mcq";
  question: string;
  choices?: string[];
  correctAnswer: string;
  maxScore: number;
  responseStructure?: ResponseStructure;
}

interface Props {
  question: Question;
  index: number;
  value: string;
  onChange: (questionId: string, value: string) => void;
  submitted: boolean;
  isCorrect?: boolean | null;
  explanation?: string;
}

const STRUCTURE_COLORS: Record<string, string> = {
  explain: "#1d9e75",
  compare: "#8b5cf6",
  calculate: "#f59e0b",
  describe: "#38bdf8",
  free: "#1d9e75",
};

export function QuestionCard({
  question, index, value, onChange, submitted, isCorrect: _isCorrect, explanation,
}: Props) {
  const isOpen = question.type === "open";
  const rs = isOpen && question.responseStructure && question.responseStructure.type !== "free" && question.responseStructure.prompts.length > 0
    ? question.responseStructure
    : null;

  const sectionValues = rs
    ? rs.prompts.map((_, i) => {
        const parts = (value || "").split("\n\n");
        return parts[i] ?? "";
      })
    : [];

  const updateSection = (i: number, newVal: string) => {
    if (!rs) return;
    const current = (value || "").split("\n\n");
    const updated = rs.prompts.map((_, idx) => (idx === i ? newVal : (current[idx] ?? "")));
    onChange(question.id, updated.join("\n\n"));
  };

  const accentColor = rs ? STRUCTURE_COLORS[rs.type] : "#1d9e75";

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
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          marginBottom: 14,
        }}
      >
        <p style={{ fontSize: 14, color: "#f5f0e8", lineHeight: 1.6, flex: 1 }}>
          <span style={{ color: "rgba(245,240,232,0.35)", marginRight: 6 }}>{index}.</span>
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
                  <span style={{ fontSize: 11, fontWeight: 600, flexShrink: 0, opacity: 0.9 }}>
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {isOpen && rs && (
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              marginBottom: 10,
              padding: "6px 10px",
              background: `${accentColor}14`,
              border: `1px solid ${accentColor}30`,
              borderRadius: 8,
            }}
          >
            <span style={{ fontSize: 11, color: accentColor, fontWeight: 600 }}>
              Structure de réponse BEPC
            </span>
            <span style={{ fontSize: 10, color: "rgba(245,240,232,0.35)" }}>
              — remplis chaque section
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {rs.prompts.map((prompt, i) => (
              <div key={i}>
                <label
                  style={{
                    fontSize: 11,
                    color: accentColor,
                    fontWeight: 700,
                    display: "block",
                    marginBottom: 4,
                    letterSpacing: "0.3px",
                  }}
                >
                  {prompt}
                </label>
                <textarea
                  value={sectionValues[i] ?? ""}
                  onChange={(e) => updateSection(i, e.target.value)}
                  disabled={submitted}
                  rows={2}
                  placeholder={`Ta réponse pour « ${prompt.replace(":", "")} »…`}
                  lang="fr"
                  spellCheck
                  style={{
                    width: "100%",
                    resize: "none",
                    background: submitted
                      ? "rgba(255,255,255,0.03)"
                      : "rgba(255,255,255,0.07)",
                    border: `1px solid ${submitted ? "rgba(255,255,255,0.07)" : `${accentColor}30`}`,
                    borderRadius: 10,
                    padding: "10px 12px",
                    fontSize: 13,
                    color: submitted ? "rgba(245,240,232,0.5)" : "#f5f0e8",
                    outline: "none",
                    fontFamily: "inherit",
                    lineHeight: 1.6,
                    boxSizing: "border-box",
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {isOpen && !rs && (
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

      {submitted && (
        <div style={{ marginTop: 12 }}>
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
