import { useState, useEffect } from "react";
import { LessonPlanGenerator } from "./LessonPlanGenerator";
import { MasteryHeatmap } from "./MasteryHeatmap";
import { FlaggedSessionsList } from "./FlaggedSessionsList";
import { GradingView } from "./GradingView";

type Tab = "plan" | "heatmap" | "flagged" | "grading";

interface Props {
  teacherId: string;
  apiBase?: string;
}

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "plan",    label: "Cours",    icon: "📋" },
  { id: "heatmap", label: "Maîtrise", icon: "📊" },
  { id: "flagged", label: "Alertes",  icon: "🚩" },
  { id: "grading", label: "Corriger", icon: "✏️" },
];

export function TeacherWorkspace({ teacherId, apiBase = "/api" }: Props) {
  const [tab, setTab] = useState<Tab>("plan");
  const [dashData, setDashData] = useState<any>(null);
  const [heatmap, setHeatmap] = useState<any>(null);
  const [flagged, setFlagged] = useState<any[]>([]);
  const [pendingGradingCount, setPendingGradingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100dvh",
          background: "#f9f7f4",
          fontFamily: "'Sora', system-ui, sans-serif",
          fontSize: 14,
          color: "rgba(26,26,26,0.4)",
        }}
      >
        Chargement…
      </div>
    );
  }

  if (error || !dashData) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100dvh",
          background: "#f9f7f4",
          fontFamily: "'Sora', system-ui, sans-serif",
          fontSize: 14,
          color: "#ef4444",
          padding: "0 24px",
          textAlign: "center",
        }}
      >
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

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100dvh",
        background: "#f9f7f4",
        fontFamily: "'Sora', system-ui, sans-serif",
        WebkitFontSmoothing: "antialiased",
        color: "#1a1a1a",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "16px 20px 12px",
          borderBottom: "1px solid rgba(26,26,26,0.08)",
          background: "#fff",
          flexShrink: 0,
        }}
      >
        <p style={{ fontSize: 10, fontWeight: 600, color: "rgba(26,26,26,0.35)", letterSpacing: "0.5px", textTransform: "uppercase", marginBottom: 3 }}>
          Espace enseignant
        </p>
        <p style={{ fontSize: 17, fontWeight: 700, color: "#1a1a1a", letterSpacing: "-0.3px" }}>
          {dashData.fullName ?? "Enseignant"}
        </p>
      </div>

      {/* Tab bar — horizontally scrollable so labels never clip */}
      <div
        style={{
          display: "flex",
          borderBottom: "1px solid rgba(26,26,26,0.08)",
          background: "#fff",
          flexShrink: 0,
        }}
      >
        {TABS.map((t) => {
          const badge = badgeFor(t.id);
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                flex: 1,
                padding: "12px 4px",
                fontSize: 12,
                fontWeight: active ? 700 : 500,
                color: active ? "#1d9e75" : "rgba(26,26,26,0.45)",
                background: "none",
                border: "none",
                borderBottom: active ? "2px solid #1d9e75" : "2px solid transparent",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
                fontFamily: "inherit",
                transition: "color 0.15s",
                minHeight: 44,
              }}
            >
              <span style={{ fontSize: 14 }}>{t.icon}</span>
              {t.label}
              {badge !== null && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    background: "#ef4444",
                    color: "#fff",
                    borderRadius: 10,
                    padding: "1px 5px",
                    lineHeight: "14px",
                    minWidth: 16,
                    textAlign: "center",
                  }}
                >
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
            <FlaggedSessionsList sessions={flagged} />
          </div>
        )}
        {tab === "grading" && (
          <div style={{ height: "100%", overflowY: "auto" }}>
            <GradingView
              teacherId={teacherId}
              apiBase={apiBase}
              onPendingCountChange={setPendingGradingCount}
            />
          </div>
        )}
      </div>
    </div>
  );
}
