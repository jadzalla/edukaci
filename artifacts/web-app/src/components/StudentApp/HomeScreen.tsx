import { useEffect, useState } from "react";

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
  const [, setMasteryBySubject] = useState<Record<string, number>>({});

  useEffect(() => {
    fetch(`${apiBase}/curriculum/competences`)
      .then((r) => r.json())
      .then(() => {
        // TODO Stage 7: GET /api/students/:id/mastery summary endpoint
        // For now mastery display is deferred — heatmap covers teacher view
      })
      .catch(() => {});
  }, [studentId, apiBase]);

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: "24px 20px 32px" }}>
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
            onMouseDown={(e) => (e.currentTarget.style.transform = "scale(0.98)")}
            onMouseUp={(e) => (e.currentTarget.style.transform = "scale(1)")}
            onTouchStart={(e) => (e.currentTarget.style.transform = "scale(0.98)")}
            onTouchEnd={(e) => (e.currentTarget.style.transform = "scale(1)")}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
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
                <div style={{ fontSize: 13, color: "rgba(245,240,232,0.5)" }}>
                  {s.desc}
                </div>
              </div>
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
