import { useState, useEffect } from "react";
import { LessonPlanGenerator } from "./LessonPlanGenerator";
import { MasteryHeatmap } from "./MasteryHeatmap";
import { FlaggedSessionsList } from "./FlaggedSessionsList";
import { GradingView } from "./GradingView";
import { ActivitySummary } from "./ActivitySummary";
import { StudentActivityPanel } from "./StudentActivityPanel";
import { TeacherAssessmentCreator } from "./TeacherAssessmentCreator";

type Tab = "plan" | "heatmap" | "flagged" | "grading" | "activite";

interface Props {
  teacherId: string;
  apiBase?: string;
}

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "plan",     label: "Cours",     icon: "📋" },
  { id: "heatmap",  label: "Maîtrise",  icon: "📊" },
  { id: "flagged",  label: "Alertes",   icon: "🚩" },
  { id: "grading",  label: "Corriger",  icon: "✏️" },
  { id: "activite", label: "Activité",  icon: "📈" },
];

export function TeacherWorkspace({ teacherId, apiBase = "/api" }: Props) {
  const [tab, setTab] = useState<Tab>("plan");
  const [dashData, setDashData] = useState<any>(null);
  const [heatmap, setHeatmap] = useState<any>(null);
  const [flagged, setFlagged] = useState<any[]>([]);
  const [pendingGradingCount, setPendingGradingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreator, setShowCreator] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch(`${apiBase}/teachers/${teacherId}/dashboard-data`).then((r) => r.json()),
      fetch(`${apiBase}/teachers/${teacherId}/heatmap`).then((r) => r.json()),
      fetch(`${apiBase}/teachers/${teacherId}/flagged-sessions`).then((r) => r.json()),
      fetch(`${apiBase}/teachers/${teacherId}/pending-grades`).then((r) => r.json()),
    ])
      .then(([dash, heat, flags, pending]) => {
        setDashData(dash);
        setHeatmap(heat);
        setFlagged(Array.isArray(flags) ? flags : []);
        setPendingGradingCount(Array.isArray(pending) ? pending.length : 0);
      })
      .catch(() => setError("Impossible de charger le tableau de bord."))
      .finally(() => setLoading(false));
  }, [teacherId, apiBase]);

  if (loading) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100dvh", background: "#f9f7f4",
        fontFamily: "'Sora', system-ui, sans-serif", fontSize: 14,
        color: "rgba(26,26,26,0.4)",
      }}>
        Chargement…
      </div>
    );
  }

  if (error || !dashData) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100dvh", background: "#f9f7f4",
        fontFamily: "'Sora', system-ui, sans-serif", fontSize: 14,
        color: "#ef4444", padding: "0 24px", textAlign: "center",
      }}>
        {error ?? "Erreur de chargement."}
      </div>
    );
  }

  const flaggedCount = flagged.length;

  const badgeFor = (t: Tab): number | null => {
    if (t === "flagged" && flaggedCount > 0) return flaggedCount;
    if (t === "grading" && pendingGradingCount > 0) return pendingGradingCount;
    return null;
  };

  const uniqueCompetences = (() => {
    const seen = new Set<string>();
    const out: Array<{ id: string; libelle: string; domaine: string; subject: string }> = [];
    for (const opt of (dashData.quickPickOptions ?? [])) {
      if (!seen.has(opt.competenceId)) {
        seen.add(opt.competenceId);
        out.push({ id: opt.competenceId, libelle: opt.competenceLibelle, domaine: "", subject: opt.subject });
      }
    }
    return out;
  })();

  const creatorSubject = dashData.subjectAssignments?.[0] ?? "";
  const creatorCompetences = uniqueCompetences.filter(
    (c) => !creatorSubject || c.subject === creatorSubject
  );

  return (
    <div style={{
      display: "flex", flexDirection: "column", height: "100dvh",
      background: "#f9f7f4", fontFamily: "'Sora', system-ui, sans-serif",
      WebkitFontSmoothing: "antialiased", color: "#1a1a1a", overflow: "hidden",
    }}>
      {/* Header */}
      <div style={{
        padding: "16px 20px 12px", borderBottom: "1px solid rgba(26,26,26,0.08)",
        background: "#fff", flexShrink: 0,
      }}>
        <p style={{ fontSize: 10, fontWeight: 600, color: "rgba(26,26,26,0.35)", letterSpacing: "0.5px", textTransform: "uppercase", marginBottom: 3 }}>
          Espace enseignant
        </p>
        <p style={{ fontSize: 17, fontWeight: 700, color: "#1a1a1a", letterSpacing: "-0.3px" }}>
          {dashData.fullName ?? "Enseignant"}
        </p>
      </div>

      {/* Tab bar */}
      <div style={{ display: "flex", borderBottom: "1px solid rgba(26,26,26,0.08)", background: "#fff", flexShrink: 0, overflowX: "auto" }}>
        {TABS.map((t) => {
          const badge = badgeFor(t.id);
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                flex: "1 0 0", padding: "12px 4px", fontSize: 11,
                fontWeight: active ? 700 : 500,
                color: active ? "#1d9e75" : "rgba(26,26,26,0.45)",
                background: "none", border: "none",
                borderBottom: active ? "2px solid #1d9e75" : "2px solid transparent",
                cursor: "pointer", display: "flex", alignItems: "center",
                justifyContent: "center", gap: 3, fontFamily: "inherit",
                transition: "color 0.15s", minHeight: 44, whiteSpace: "nowrap",
              }}
            >
              <span style={{ fontSize: 13 }}>{t.icon}</span>
              {t.label}
              {badge !== null && (
                <span style={{
                  fontSize: 10, fontWeight: 700, background: "#ef4444", color: "#fff",
                  borderRadius: 10, padding: "1px 5px", lineHeight: "14px",
                  minWidth: 16, textAlign: "center",
                }}>
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>

        {tab === "plan" && dashData && (
          <LessonPlanGenerator
            teacher={{
              id: teacherId,
              fullName: dashData.fullName,
              subjectAssignments: dashData.subjectAssignments ?? [],
              classAssignments: dashData.classAssignments ?? [],
            }}
            quickPickOptions={dashData.quickPickOptions ?? []}
            apiBase={apiBase}
          />
        )}

        {tab === "heatmap" && heatmap && (
          <div style={{ height: "100%", overflowY: "auto" }}>
            <MasteryHeatmap
              cells={heatmap.cells ?? []}
              totalStudents={heatmap.totalStudents ?? 0}
            />
          </div>
        )}

        {tab === "flagged" && (
          <div style={{ height: "100%", overflowY: "auto" }}>
            <div style={{ padding: "16px 16px 4px" }}>
              <h3 style={{ fontSize: 11, fontWeight: 600, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.05em", margin: 0 }}>
                Élèves · activité &amp; sessions
              </h3>
            </div>
            <StudentActivityPanel teacherId={teacherId} apiBase={apiBase} />

            {flagged.length > 0 && (
              <div style={{ borderTop: "1px solid #f3f4f6", marginTop: 8 }}>
                <div style={{ padding: "12px 16px 4px" }}>
                  <h3 style={{ fontSize: 11, fontWeight: 600, color: "#ef4444", textTransform: "uppercase", letterSpacing: "0.05em", margin: 0 }}>
                    Sessions signalées
                  </h3>
                </div>
                <FlaggedSessionsList sessions={flagged} />
              </div>
            )}
          </div>
        )}

        {tab === "grading" && (
          <div style={{ height: "100%", overflowY: "auto" }}>
            <div style={{ padding: "12px 16px", borderBottom: "1px solid #f3f4f6", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <p style={{ fontSize: 13, fontWeight: 600, color: "#374151", margin: 0 }}>Évaluations</p>
              <button
                onClick={() => setShowCreator((v) => !v)}
                style={{
                  fontSize: 12, fontWeight: 600, padding: "6px 12px", borderRadius: 20,
                  border: showCreator ? "1px solid #c7d2fe" : "1px solid #e5e7eb",
                  background: showCreator ? "#eef2ff" : "white",
                  color: showCreator ? "#4338ca" : "#374151",
                  cursor: "pointer",
                }}
              >
                {showCreator ? "✕ Fermer" : "+ Créer une évaluation"}
              </button>
            </div>

            {showCreator && creatorCompetences.length > 0 && (
              <div style={{ borderBottom: "1px solid #f3f4f6" }}>
                <TeacherAssessmentCreator
                  teacherId={teacherId}
                  subject={creatorSubject}
                  competences={creatorCompetences}
                  apiBase={apiBase}
                />
              </div>
            )}

            {showCreator && creatorCompetences.length === 0 && (
              <div style={{ padding: 16, fontSize: 13, color: "#9ca3af" }}>
                Aucune compétence disponible pour vos matières.
              </div>
            )}

            <GradingView
              teacherId={teacherId}
              apiBase={apiBase}
              onPendingCountChange={setPendingGradingCount}
            />
          </div>
        )}

        {tab === "activite" && (
          <div style={{ height: "100%", overflowY: "auto" }}>
            <ActivitySummary teacherId={teacherId} apiBase={apiBase} />
          </div>
        )}

      </div>
    </div>
  );
}
