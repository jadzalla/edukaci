interface HeatmapCell {
  leconId: string;
  leconTitre: string;
  competenceId: string;
  competenceLibelle: string;
  subject: string;
  averageScore: number;
  studentsScored: number;
  totalStudents: number;
}

interface Props {
  cells: HeatmapCell[];
  totalStudents: number;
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

function scoreBadge(score: number, studentsScored: number): { bg: string; color: string; text: string } {
  if (studentsScored === 0) return { bg: "rgba(26,26,26,0.06)", color: "rgba(26,26,26,0.3)", text: "—" };
  if (score < 40) return { bg: "rgba(239,68,68,0.1)", color: "#dc2626", text: `${score}` };
  if (score < 70) return { bg: "rgba(245,158,11,0.12)", color: "#d97706", text: `${score}` };
  return { bg: "rgba(29,158,117,0.12)", color: "#1d9e75", text: `${score}` };
}

export function MasteryHeatmap({ cells, totalStudents }: Props) {
  if (cells.length === 0) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: 200,
          fontSize: 14,
          color: "rgba(26,26,26,0.35)",
          textAlign: "center",
          padding: "0 24px",
          lineHeight: 1.6,
        }}
      >
        Les scores apparaîtront ici après les premières sessions des élèves.
      </div>
    );
  }

  const bySubject = cells.reduce<Record<string, Record<string, HeatmapCell[]>>>((acc, c) => {
    if (!acc[c.subject]) acc[c.subject] = {};
    if (!acc[c.subject][c.competenceId]) acc[c.subject][c.competenceId] = [];
    acc[c.subject][c.competenceId].push(c);
    return acc;
  }, {});

  return (
    <div style={{ padding: "16px 16px 32px" }}>
      <p style={{ fontSize: 12, color: "rgba(26,26,26,0.35)", marginBottom: 16 }}>
        {totalStudents} élève{totalStudents > 1 ? "s" : ""} dans vos classes
      </p>

      {Object.entries(bySubject).map(([subj, byComp]) => (
        <div key={subj} style={{ marginBottom: 24 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 12,
            }}
          >
            <div style={{ width: 3, height: 14, borderRadius: 2, background: SUBJECT_COLORS[subj] ?? "#1d9e75" }} />
            <p style={{ fontSize: 12, fontWeight: 700, color: "#1a1a1a", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              {SUBJECT_LABELS[subj] ?? subj}
            </p>
          </div>

          {Object.entries(byComp).map(([compId, compCells]) => (
            <div key={compId} style={{ marginBottom: 16 }}>
              <p style={{ fontSize: 11, color: "rgba(26,26,26,0.45)", marginBottom: 8, lineHeight: 1.4 }}>
                <span style={{ fontWeight: 700, color: "#1d9e75" }}>{compId}</span>
                {" — "}{compCells[0].competenceLibelle}
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {compCells.map((cell) => {
                  const badge = scoreBadge(cell.averageScore, cell.studentsScored);
                  return (
                    <div
                      key={cell.leconId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        background: "#fff",
                        borderRadius: 10,
                        padding: "10px 12px",
                        border: "1px solid rgba(26,26,26,0.07)",
                      }}
                    >
                      <span style={{ fontSize: 13, color: "#1a1a1a", flex: 1, lineHeight: 1.3 }}>
                        {cell.leconTitre}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          background: badge.bg,
                          color: badge.color,
                          borderRadius: 8,
                          padding: "3px 8px",
                          flexShrink: 0,
                        }}
                      >
                        {badge.text}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ))}

      <p style={{ fontSize: 11, color: "rgba(26,26,26,0.3)", textAlign: "center", marginTop: 8 }}>
        Vert ≥ 70 · Ambre 40–69 · Rouge &lt; 40
      </p>
    </div>
  );
}
