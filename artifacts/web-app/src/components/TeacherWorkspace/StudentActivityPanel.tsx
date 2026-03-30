import { useState, useEffect } from "react";

interface StudentRow {
  studentId: string;
  studentName: string;
  gender: string | null;
  className: string;
  studentUrl: string;
  sessionsThisWeek: number;
  lastSessionAt: string | null;
}

interface SessionRow {
  sessionId: string;
  mode: string;
  leconTitre: string | null;
  tpTitre: string | null;
  startedAt: string | null;
  durationMinutes: number | null;
  turnsCount: number;
  flaggedForTeacher: boolean;
  flagReason: string | null;
}

interface Props {
  teacherId: string;
  apiBase?: string;
}

function timeAgo(iso: string | null): string {
  if (!iso) return "jamais";
  const diff = Date.now() - new Date(iso).getTime();
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor(diff / 3600000);
  if (days > 6) return `il y a ${Math.floor(days / 7)}sem`;
  if (days > 0) return `il y a ${days}j`;
  if (hours > 0) return `il y a ${hours}h`;
  return "aujourd'hui";
}

function copyLink(relativeUrl: string, onCopied: () => void) {
  const full = window.location.origin + relativeUrl;
  navigator.clipboard.writeText(full).then(onCopied).catch(() => {});
}

export function StudentActivityPanel({ teacherId, apiBase = "/api" }: Props) {
  const [studentRows, setStudentRows] = useState<StudentRow[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [sessionsByStudent, setSessionsByStudent] = useState<Record<string, SessionRow[]>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [genderEditing, setGenderEditing] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${apiBase}/teachers/${teacherId}/students`)
      .then((r) => r.json())
      .then((data) => setStudentRows(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [teacherId, apiBase]);

  const toggleExpand = async (studentId: string) => {
    if (expandedId === studentId) { setExpandedId(null); return; }
    setExpandedId(studentId);
    if (!sessionsByStudent[studentId]) {
      setLoadingId(studentId);
      try {
        const data = await fetch(
          `${apiBase}/teachers/${teacherId}/students/${studentId}/sessions`
        ).then((r) => r.json());
        setSessionsByStudent((prev) => ({ ...prev, [studentId]: Array.isArray(data) ? data : [] }));
      } catch {
        setSessionsByStudent((prev) => ({ ...prev, [studentId]: [] }));
      } finally {
        setLoadingId(null);
      }
    }
  };

  const handleCopyLink = (studentId: string, url: string) => {
    copyLink(url, () => {
      setCopiedId(studentId);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const updateGender = async (studentId: string, gender: "F" | "M" | null) => {
    setGenderEditing(studentId);
    try {
      await fetch(`${apiBase}/teachers/${teacherId}/students/${studentId}/gender`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gender }),
      });
      setStudentRows((rows) =>
        rows.map((r) => (r.studentId === studentId ? { ...r, gender } : r))
      );
    } catch { /* silent */ }
    finally { setGenderEditing(null); }
  };

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 96, fontSize: 13, color: "#9ca3af" }}>
        Chargement…
      </div>
    );
  }

  if (studentRows.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "32px 16px", textAlign: "center" }}>
        <p style={{ fontSize: 14, fontWeight: 500, color: "#4b5563", margin: 0 }}>Aucun élève inscrit</p>
        <p style={{ fontSize: 12, color: "#9ca3af", margin: 0 }}>
          Les inscriptions pilotes sont gérées par l'équipe Edukaci.
        </p>
      </div>
    );
  }

  return (
    <div style={{ borderTop: "1px solid #f3f4f6" }}>
      {studentRows.map((student) => {
        const isExpanded = expandedId === student.studentId;
        const sessions = sessionsByStudent[student.studentId] ?? [];

        return (
          <div key={student.studentId} style={{ borderBottom: "1px solid #f3f4f6" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px" }}>
              <div style={{ width: 32, height: 32, borderRadius: "50%", background: "#dcfce7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#15803d", flexShrink: 0 }}>
                {student.studentName.charAt(0)}
              </div>

              <button
                onClick={() => toggleExpand(student.studentId)}
                style={{ flex: 1, minWidth: 0, textAlign: "left", background: "none", border: "none", padding: 0, cursor: "pointer" }}
              >
                <p style={{ fontSize: 14, fontWeight: 500, color: "#111827", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {student.studentName}
                </p>
                <p style={{ fontSize: 12, color: "#9ca3af", margin: 0 }}>{student.className}</p>
              </button>

              <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                {(["F", "M"] as const).map((g) => (
                  <button
                    key={g}
                    onClick={() => updateGender(
                      student.studentId,
                      student.gender === g ? null : g
                    )}
                    disabled={genderEditing === student.studentId}
                    style={{
                      width: 24, height: 24, borderRadius: "50%", fontSize: 11, fontWeight: 600,
                      border: student.gender === g ? "1px solid #c4b5fd" : "1px solid #e5e7eb",
                      background: student.gender === g ? "#ede9fe" : "white",
                      color: student.gender === g ? "#6d28d9" : "#9ca3af",
                      cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                    }}
                  >
                    {g}
                  </button>
                ))}
              </div>

              <div style={{ textAlign: "right", flexShrink: 0, minWidth: 48 }}>
                <p style={{ fontSize: 12, fontWeight: 700, margin: 0, color: student.sessionsThisWeek >= 3 ? "#16a34a" : student.sessionsThisWeek >= 1 ? "#d97706" : "#ef4444" }}>
                  {student.sessionsThisWeek}×
                </p>
                <p style={{ fontSize: 11, color: "#9ca3af", margin: 0 }}>
                  {timeAgo(student.lastSessionAt)}
                </p>
              </div>

              <button
                onClick={() => handleCopyLink(student.studentId, student.studentUrl)}
                title="Copier le lien élève"
                style={{
                  fontSize: 12, padding: "4px 8px", borderRadius: 8, flexShrink: 0, cursor: "pointer",
                  border: copiedId === student.studentId ? "1px solid #bbf7d0" : "1px solid #e5e7eb",
                  background: copiedId === student.studentId ? "#f0fdf4" : "white",
                  color: copiedId === student.studentId ? "#16a34a" : "#9ca3af",
                }}
              >
                {copiedId === student.studentId ? "✓" : "🔗"}
              </button>

              <button
                onClick={() => toggleExpand(student.studentId)}
                style={{
                  color: "#9ca3af", fontSize: 16, flexShrink: 0, background: "none", border: "none",
                  cursor: "pointer", padding: 0, transform: isExpanded ? "rotate(90deg)" : "none",
                  transition: "transform 0.2s",
                }}
              >
                ›
              </button>
            </div>

            {isExpanded && (
              <div style={{ background: "#f9fafb", padding: "12px 16px", borderTop: "1px solid #f3f4f6" }}>
                {loadingId === student.studentId ? (
                  <p style={{ fontSize: 12, color: "#9ca3af", margin: 0 }}>Chargement…</p>
                ) : sessions.length === 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <p style={{ fontSize: 12, color: "#9ca3af", margin: 0 }}>
                      Aucune session — partagez ce lien avec l'élève :
                    </p>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, background: "white", border: "1px solid #e5e7eb", borderRadius: 10, padding: "8px 12px" }}>
                      <p style={{ fontSize: 11, color: "#4b5563", flex: 1, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: "monospace" }}>
                        {window.location.origin}{student.studentUrl}
                      </p>
                      <button
                        onClick={() => handleCopyLink(student.studentId, student.studentUrl)}
                        style={{ fontSize: 12, fontWeight: 600, color: "#16a34a", flexShrink: 0, background: "none", border: "none", cursor: "pointer" }}
                      >
                        {copiedId === student.studentId ? "Copié ✓" : "Copier"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <p style={{ fontSize: 12, fontWeight: 500, color: "#6b7280", margin: "0 0 4px" }}>
                      20 dernières sessions
                    </p>
                    {sessions.map((s) => (
                      <div key={s.sessionId} style={{
                        display: "flex", alignItems: "flex-start", gap: 8, padding: "8px 12px", borderRadius: 10, fontSize: 12,
                        background: s.flaggedForTeacher ? "#fef2f2" : "white",
                        border: s.flaggedForTeacher ? "1px solid #fecaca" : "1px solid #f3f4f6",
                      }}>
                        <span style={{ fontSize: 16, flexShrink: 0, marginTop: 2 }}>
                          {s.mode === "tp_supervisor" ? "🧪" : "💬"}
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontWeight: 500, color: "#374151", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {s.leconTitre ?? s.tpTitre ?? "Session"}
                          </p>
                          <p style={{ color: "#9ca3af", margin: "2px 0 0" }}>
                            {s.turnsCount} échange{s.turnsCount !== 1 ? "s" : ""}
                            {s.durationMinutes != null && ` · ${s.durationMinutes} min`}
                            {" · "}{timeAgo(s.startedAt)}
                          </p>
                          {s.flaggedForTeacher && s.flagReason && (
                            <p style={{ color: "#dc2626", margin: "4px 0 0", fontWeight: 500 }}>
                              ⚑ {s.flagReason}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
