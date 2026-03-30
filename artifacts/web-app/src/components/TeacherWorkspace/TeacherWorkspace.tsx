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
      <div className="flex items-center justify-center h-48 text-sm text-gray-400">
        Chargement…
      </div>
    );
  }

  if (error || !dashData) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-red-500 px-4 text-center">
        {error ?? "Erreur de chargement."}
      </div>
    );
  }

  const flaggedCount = flagged.length;

  const TAB_CONFIG: Array<{ id: Tab; label: string; badge?: number }> = [
    { id: "plan", label: "Fiche de cours" },
    { id: "heatmap", label: "Maîtrise" },
    { id: "flagged", label: "Signalements", badge: flaggedCount > 0 ? flaggedCount : undefined },
    { id: "grading", label: "Corrections", badge: pendingGradingCount > 0 ? pendingGradingCount : undefined },
  ];

  return (
    <div className="flex flex-col h-screen max-h-screen bg-white">
      {/* Header */}
      <div className="px-4 pt-4 pb-2 border-b border-gray-100 shrink-0">
        <p className="text-xs text-gray-400">Espace enseignant</p>
        <p className="text-sm font-semibold text-gray-800">{dashData.fullName ?? "Enseignant"}</p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-100 shrink-0">
        {TAB_CONFIG.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 py-2.5 text-xs font-medium relative ${
              tab === t.id
                ? "text-green-700 border-b-2 border-green-700"
                : "text-gray-400"
            }`}
          >
            {t.label}
            {t.badge !== undefined && (
              <span className="ml-1 inline-flex items-center justify-center w-4 h-4 text-xs bg-red-500 text-white rounded-full">
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0 overflow-hidden">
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
          <div className="h-full overflow-y-auto">
            <MasteryHeatmap
              cells={heatmap.cells ?? []}
              totalStudents={heatmap.totalStudents ?? 0}
            />
          </div>
        )}
        {tab === "flagged" && (
          <div className="h-full overflow-y-auto">
            <FlaggedSessionsList sessions={flagged} />
          </div>
        )}
        {tab === "grading" && (
          <div className="h-full overflow-y-auto">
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
