interface FlaggedSession {
  sessionId: string;
  studentId: string;
  studentName: string;
  leconId?: string | null;
  leconTitre?: string | null;
  flagReason?: string | null;
  flaggedAt: string;
}

interface Props {
  sessions: FlaggedSession[];
}

export function FlaggedSessionsList({ sessions }: Props) {
  if (sessions.length === 0) {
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
        }}
      >
        Aucune session signalée pour l'instant.
      </div>
    );
  }

  return (
    <div style={{ padding: "16px 16px 32px" }}>
      <p style={{ fontSize: 12, color: "rgba(26,26,26,0.35)", marginBottom: 12 }}>
        {sessions.length} session{sessions.length > 1 ? "s" : ""} signalée{sessions.length > 1 ? "s" : ""}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {sessions.map((s) => (
          <div
            key={s.sessionId}
            style={{
              background: "rgba(239,68,68,0.05)",
              border: "1px solid rgba(239,68,68,0.2)",
              borderRadius: 14,
              padding: "14px 16px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 6 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: "#1a1a1a" }}>{s.studentName}</span>
              <span style={{ fontSize: 11, color: "rgba(239,68,68,0.7)", flexShrink: 0 }}>
                {new Date(s.flaggedAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}
              </span>
            </div>
            {s.leconTitre && (
              <p style={{ fontSize: 12, color: "#dc2626", marginBottom: 4 }}>{s.leconTitre}</p>
            )}
            {s.flagReason && (
              <p style={{ fontSize: 12, color: "rgba(220,38,38,0.8)", fontStyle: "italic" }}>"{s.flagReason}"</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
