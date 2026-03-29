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
      <div className="flex items-center justify-center h-48 text-sm text-gray-400 px-4 text-center">
        Aucune session signalée pour l'instant.
      </div>
    );
  }

  return (
    <div className="p-4 space-y-3">
      <p className="text-xs text-gray-500">{sessions.length} session(s) signalée(s)</p>
      {sessions.map((s) => (
        <div key={s.sessionId} className="border border-red-200 rounded-xl p-3 bg-red-50">
          <div className="flex items-start justify-between gap-2 mb-1">
            <span className="text-sm font-medium text-red-900">{s.studentName}</span>
            <span className="text-xs text-red-400 shrink-0">
              {new Date(s.flaggedAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}
            </span>
          </div>
          {s.leconTitre && (
            <p className="text-xs text-red-700 mb-1">{s.leconTitre}</p>
          )}
          {s.flagReason && (
            <p className="text-xs text-red-600 italic">"{s.flagReason}"</p>
          )}
        </div>
      ))}
    </div>
  );
}
