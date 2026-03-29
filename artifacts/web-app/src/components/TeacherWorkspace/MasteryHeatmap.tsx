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

function scoreColor(score: number): string {
  if (score === 0) return "bg-gray-100 text-gray-400";
  if (score < 40) return "bg-red-100 text-red-700";
  if (score < 70) return "bg-amber-100 text-amber-700";
  return "bg-green-100 text-green-700";
}

export function MasteryHeatmap({ cells, totalStudents }: Props) {
  if (cells.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-gray-400 text-center px-4">
        Aucune donnée de maîtrise encore disponible.{"\n"}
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

  const SUBJECT_LABELS: Record<string, string> = {
    MATHS: "Mathématiques",
    PC: "Physique-Chimie",
    SVT: "SVT",
  };

  return (
    <div className="p-4 space-y-5">
      <p className="text-xs text-gray-500">{totalStudents} élève(s) dans vos classes</p>
      {Object.entries(bySubject).map(([subj, byComp]) => (
        <div key={subj}>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
            {SUBJECT_LABELS[subj] ?? subj}
          </p>
          {Object.entries(byComp).map(([compId, compCells]) => (
            <div key={compId} className="mb-4">
              <p className="text-xs text-gray-600 mb-1.5">
                <span className="font-medium">{compId}</span>
                {" — "}{compCells[0].competenceLibelle}
              </p>
              <div className="space-y-1.5">
                {compCells.map((cell) => (
                  <div key={cell.leconId} className="flex items-center gap-2">
                    <span className="text-xs text-gray-700 flex-1 truncate">{cell.leconTitre}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${scoreColor(cell.averageScore)}`}>
                      {cell.studentsScored === 0 ? "—" : `${cell.averageScore}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
      <p className="text-xs text-gray-400">Vert ≥ 70 · Ambre 40–69 · Rouge &lt; 40</p>
    </div>
  );
}
