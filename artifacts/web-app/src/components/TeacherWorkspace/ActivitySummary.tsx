import { useState, useEffect } from "react";

interface ActivityRow {
  studentId: string;
  studentName: string;
  gender: string | null;
  sessionsCount: number;
  totalMinutes: number;
  avgTurns: number;
  completionRate: number;
}

interface InactiveStudent {
  studentId: string;
  studentName: string;
  gender: string | null;
  className: string;
  studentUrl: string;
}

interface Summary {
  totalStudents: number;
  activeThisWeek: number;
  inactiveThisWeek: number;
  totalSessionsThisWeek: number;
  avgSessionsPerActiveStudent: number;
  avgCompletionRate: number;
  activeRows: ActivityRow[];
  inactiveStudents: InactiveStudent[];
}

interface Props {
  teacherId: string;
  apiBase?: string;
}

function copyLink(relativeUrl: string, setCopied: (v: boolean) => void) {
  const full = window.location.origin + relativeUrl;
  navigator.clipboard.writeText(full)
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })
    .catch(() => {});
}

export function ActivitySummary({ teacherId, apiBase = "/api" }: Props) {
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${apiBase}/teachers/${teacherId}/activity-summary`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [teacherId, apiBase]);

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 128, fontSize: 13, color: "#9ca3af" }}>
        Chargement…
      </div>
    );
  }

  if (!data || data.totalStudents === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "48px 24px", textAlign: "center" }}>
        <span style={{ fontSize: 32 }}>👥</span>
        <p style={{ fontSize: 14, fontWeight: 600, color: "#374151", margin: 0 }}>
          Aucun élève dans vos classes
        </p>
        <p style={{ fontSize: 12, color: "#9ca3af", margin: 0, lineHeight: 1.5, maxWidth: 280 }}>
          Les élèves apparaîtront ici une fois inscrits dans votre classe.
          Pendant le pilote, les inscriptions sont gérées par l'équipe Edukaci.
        </p>
      </div>
    );
  }

  if (data.totalStudents > 0 && data.activeThisWeek === 0) {
    return (
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "32px 16px", textAlign: "center", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 16 }}>
          <span style={{ fontSize: 28 }}>⏳</span>
          <p style={{ fontSize: 14, fontWeight: 600, color: "#92400e", margin: 0 }}>
            Aucune session cette semaine
          </p>
          <p style={{ fontSize: 12, color: "#b45309", margin: 0, lineHeight: 1.5 }}>
            Partagez les liens ci-dessous avec vos élèves pour qu'ils puissent commencer.
          </p>
        </div>

        <p style={{ fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", margin: 0 }}>
          Liens élèves à partager
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {data.inactiveStudents.map((s) => (
            <div key={s.studentId} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", background: "white", border: "1px solid #f3f4f6", borderRadius: 16 }}>
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: "#f3f4f6", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#6b7280", flexShrink: 0 }}>
                {s.studentName.charAt(0)}
              </div>
              <span style={{ fontSize: 14, color: "#374151", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {s.studentName}
              </span>
              <button
                onClick={() => copyLink(s.studentUrl, (v) => {
                  if (v) setCopiedId(s.studentId);
                  else setCopiedId(null);
                })}
                style={{
                  flexShrink: 0, fontSize: 12, fontWeight: 600, padding: "6px 10px", borderRadius: 10,
                  border: copiedId === s.studentId ? "1px solid #bbf7d0" : "1px solid #e5e7eb",
                  background: copiedId === s.studentId ? "#f0fdf4" : "white",
                  color: copiedId === s.studentId ? "#16a34a" : "#6b7280",
                  cursor: "pointer",
                }}
              >
                {copiedId === s.studentId ? "Copié ✓" : "Copier lien"}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {[
          {
            label: "Actifs cette semaine",
            value: `${data.activeThisWeek}/${data.totalStudents}`,
            color: data.activeThisWeek === data.totalStudents
              ? "#16a34a"
              : data.activeThisWeek >= data.totalStudents * 0.5
              ? "#d97706"
              : "#ef4444",
          },
          { label: "Sessions cette semaine", value: data.totalSessionsThisWeek, color: "#111827" },
          { label: "Sessions / élève actif", value: data.avgSessionsPerActiveStudent, color: "#111827" },
          {
            label: "Taux de complétion",
            value: `${data.avgCompletionRate}%`,
            color: data.avgCompletionRate >= 70 ? "#16a34a" : data.avgCompletionRate >= 40 ? "#d97706" : "#ef4444",
          },
        ].map((kpi) => (
          <div key={kpi.label} style={{ background: "#f9fafb", borderRadius: 16, padding: "12px 12px" }}>
            <p style={{ fontSize: 22, fontWeight: 700, color: kpi.color, margin: 0 }}>{kpi.value}</p>
            <p style={{ fontSize: 11, color: "#6b7280", margin: "2px 0 0", lineHeight: 1.3 }}>{kpi.label}</p>
          </div>
        ))}
      </div>

      {data.inactiveThisWeek > 0 && (
        <div style={{ background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 16, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={{ fontSize: 12, fontWeight: 600, color: "#92400e", margin: 0 }}>
            {data.inactiveThisWeek} élève{data.inactiveThisWeek > 1 ? "s" : ""} sans session cette semaine — partagez leur lien :
          </p>
          {data.inactiveStudents.map((s) => (
            <div key={s.studentId} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12, color: "#b45309", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {s.studentName}
              </span>
              <button
                onClick={() => copyLink(s.studentUrl, (v) => {
                  if (v) setCopiedId(s.studentId);
                  else setCopiedId(null);
                })}
                style={{
                  flexShrink: 0, fontSize: 12, fontWeight: 600, padding: "4px 8px", borderRadius: 8,
                  border: copiedId === s.studentId ? "1px solid #bbf7d0" : "1px solid #fcd34d",
                  background: copiedId === s.studentId ? "#f0fdf4" : "white",
                  color: copiedId === s.studentId ? "#16a34a" : "#b45309",
                  cursor: "pointer",
                }}
              >
                {copiedId === s.studentId ? "Copié ✓" : "Lien"}
              </button>
            </div>
          ))}
        </div>
      )}

      <div>
        <p style={{ fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8, marginTop: 0 }}>
          Activité par élève
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {data.activeRows.map((row) => (
            <div key={row.studentId} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", background: "white", border: "1px solid #f3f4f6", borderRadius: 16 }}>
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: "#dcfce7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#15803d", flexShrink: 0 }}>
                {row.studentName.charAt(0)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 14, fontWeight: 500, color: "#111827", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {row.studentName}
                  {row.gender && <span style={{ fontSize: 12, color: "#9ca3af", fontWeight: 400, marginLeft: 4 }}>({row.gender})</span>}
                </p>
                <p style={{ fontSize: 11, color: "#9ca3af", margin: 0 }}>
                  {row.totalMinutes} min · {row.avgTurns} échanges/session
                </p>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <p style={{ fontSize: 14, fontWeight: 700, margin: 0, color: row.sessionsCount >= 3 ? "#16a34a" : row.sessionsCount >= 1 ? "#d97706" : "#ef4444" }}>
                  {row.sessionsCount}×
                </p>
                <p style={{ fontSize: 11, margin: 0, color: row.completionRate >= 70 ? "#16a34a" : row.completionRate >= 40 ? "#d97706" : "#ef4444" }}>
                  {row.completionRate}%
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
