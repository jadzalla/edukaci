import { useEffect, useState } from "react";

interface Lecon {
  id: string;
  leconNumero: number;
  leconTitre: string;
  sessionOpener: string | null;
}

interface Competence {
  id: string;
  libelle: string;
  subject: string;
  leconCount: number;
  lecons?: Lecon[];
}

interface TpFiche {
  id: string;
  titre: string;
  subject: string;
  customSimRequired: boolean;
  phetSimUrl?: string | null;
  phases: { prediction: string; observation: string; analyse: string };
}

interface Props {
  studentId: string;
  subject: string;
  apiBase: string;
  onStartTutor: (leconId: string, leconTitre: string, competenceLibelle: string) => void;
  onStartLab: (tpFicheId: string) => void;
  onStartAssessment: (assessmentId: string, competenceLibelle: string, questions: unknown[]) => void;
}

const SUBJECT_META: Record<string, { label: string; color: string; bg: string }> = {
  MATHS: { label: "Mathématiques", color: "#f59e0b", bg: "rgba(245,158,11,0.08)" },
  PC: { label: "Physique-Chimie", color: "#38bdf8", bg: "rgba(56,189,248,0.08)" },
  SVT: { label: "SVT", color: "#4ade80", bg: "rgba(74,222,128,0.08)" },
};

interface AssignedAssessment {
  classAssessmentId: string;
  assessmentId: string;
  subject: string;
  competenceId: string | null;
  assessmentType: string;
  className: string;
  assignedAt: string;
}

export function SubjectView({
  studentId, subject, apiBase, onStartTutor, onStartLab, onStartAssessment,
}: Props) {
  const [competences, setCompetences] = useState<Competence[]>([]);
  const [expandedComp, setExpandedComp] = useState<string | null>(null);
  const [leconsByComp, setLeconsByComp] = useState<Record<string, Lecon[]>>({});
  const [tpFiches, setTpFiches] = useState<TpFiche[]>([]);
  const [assignedAssessments, setAssignedAssessments] = useState<AssignedAssessment[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingAssessment, setGeneratingAssessment] = useState<string | null>(null);

  const meta = SUBJECT_META[subject] ?? SUBJECT_META.MATHS;

  useEffect(() => {
    const tpSubject = subject === "PC" || subject === "SVT" ? subject : "";
    Promise.all([
      fetch(`${apiBase}/curriculum/competences?subject=${subject}`).then((r) => r.json()),
      tpSubject
        ? fetch(`${apiBase}/curriculum/tp-fiches?subject=${tpSubject}`).then((r) => r.json()).catch(() => [])
        : Promise.resolve([]),
    ])
      .then(([comps, tps]) => {
        setCompetences(Array.isArray(comps) ? comps : []);
        setTpFiches(Array.isArray(tps) ? tps : []);
      })
      .finally(() => setLoading(false));

    fetch(`${apiBase}/assessments/available?studentId=${studentId}&subject=${subject}`)
      .then((r) => r.json())
      .then((data) => setAssignedAssessments(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [subject, apiBase, studentId]);

  const expandCompetence = async (comp: Competence) => {
    if (expandedComp === comp.id) {
      setExpandedComp(null);
      return;
    }
    setExpandedComp(comp.id);
    if (!leconsByComp[comp.id]) {
      const detail = await fetch(`${apiBase}/curriculum/competences/${comp.id}`).then((r) => r.json());
      setLeconsByComp((prev) => ({ ...prev, [comp.id]: detail.lecons ?? [] }));
    }
  };

  const generateAndStartAssessment = async (competenceId: string, libelle: string) => {
    setGeneratingAssessment(competenceId);
    try {
      const generated = await fetch(`${apiBase}/assessments/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competenceId, type: "formative", questionCount: 3 }),
      }).then((r) => r.json());

      // Replace "q1","q2",... with real UUIDs — Zod requires uuid() on the create endpoint
      const questionsWithUuids = (generated.questions as Array<Record<string, unknown>>).map((q) => ({
        ...q,
        id: crypto.randomUUID(),
      }));

      const saved = await fetch(`${apiBase}/assessments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "formative",
          subject,
          competenceId,
          questions: questionsWithUuids,
          markdownText: generated.markdownText,
        }),
      }).then((r) => r.json());

      if (!saved.assessmentId || !Array.isArray(saved.questionIds)) {
        throw new Error("Sauvegarde échouée");
      }

      // Remap questions to their DB UUIDs so respond endpoint can find them
      const questionsWithDbIds = questionsWithUuids.map((q, i) => ({
        ...q,
        id: saved.questionIds[i] as string,
      }));

      onStartAssessment(saved.assessmentId as string, libelle, questionsWithDbIds);
    } catch {
      // silent — button becomes active again for retry
    } finally {
      setGeneratingAssessment(null);
    }
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ color: "rgba(245,240,232,0.3)", fontSize: 14 }}>Chargement…</span>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 32px" }}>
      <div style={{ marginBottom: 24 }}>
        <h2
          style={{
            fontSize: 22,
            fontWeight: 700,
            color: meta.color,
            letterSpacing: "-0.3px",
            marginBottom: 4,
          }}
        >
          {meta.label}
        </h2>
        <p style={{ fontSize: 13, color: "rgba(245,240,232,0.4)" }}>
          {competences.length} compétence(s) · Programme 3ème DPFC
        </p>
      </div>

      {assignedAssessments.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <p style={{ fontSize: 11, fontWeight: 600, color: meta.color, textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 }}>
            Évaluation assignée par ton professeur
          </p>
          {assignedAssessments.map((a) => (
            <button
              key={a.classAssessmentId}
              onClick={() => onStartAssessment(a.assessmentId, a.competenceId ?? "", [])}
              style={{
                width: "100%", background: `${meta.color}15`,
                border: `1px solid ${meta.color}40`, borderRadius: 14,
                padding: "14px 16px", cursor: "pointer", textAlign: "left",
                display: "flex", alignItems: "center", gap: 12, marginBottom: 8,
              }}
            >
              <span style={{ fontSize: 20, flexShrink: 0 }}>📝</span>
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 14, color: "#f5f0e8", fontWeight: 600, display: "block" }}>
                  {a.assessmentType === "pre_pilot" ? "Évaluation pré-pilote" :
                   a.assessmentType === "post_pilot" ? "Évaluation post-pilote" :
                   "Évaluation formative"}
                </span>
                <span style={{ fontSize: 11, color: "rgba(245,240,232,0.4)", display: "block", marginTop: 2 }}>
                  Assignée par ton professeur · {a.className}
                </span>
              </div>
              <span style={{ color: meta.color, fontSize: 16, opacity: 0.7 }}>→</span>
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 28 }}>
        {competences.map((comp) => {
          const isExpanded = expandedComp === comp.id;
          const compLecons = leconsByComp[comp.id] ?? [];

          return (
            <div
              key={comp.id}
              style={{
                background: isExpanded ? meta.bg : "rgba(255,255,255,0.04)",
                border: `1px solid ${isExpanded ? meta.color + "40" : "rgba(255,255,255,0.08)"}`,
                borderRadius: 16,
                overflow: "hidden",
                transition: "background 0.2s, border-color 0.2s",
              }}
            >
              <button
                onClick={() => expandCompetence(comp)}
                style={{
                  width: "100%",
                  background: "none",
                  border: "none",
                  padding: "16px 18px",
                  cursor: "pointer",
                  textAlign: "left",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                }}
              >
                <div style={{ flex: 1 }}>
                  <span
                    style={{
                      fontSize: 10,
                      color: meta.color,
                      fontWeight: 600,
                      letterSpacing: "0.5px",
                      textTransform: "uppercase",
                      display: "block",
                      marginBottom: 4,
                    }}
                  >
                    {comp.id}
                  </span>
                  <span style={{ fontSize: 14, color: "#f5f0e8", fontWeight: 600, lineHeight: 1.4 }}>
                    {comp.libelle}
                  </span>
                </div>
                <span
                  style={{
                    color: meta.color,
                    fontSize: 18,
                    transition: "transform 0.2s",
                    transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)",
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  →
                </span>
              </button>

              {isExpanded && (
                <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)", padding: "10px 18px 14px" }}>
                  {leconsByComp[comp.id] === undefined && (
                    <p style={{ fontSize: 13, color: "rgba(245,240,232,0.3)", padding: "8px 0" }}>
                      Chargement…
                    </p>
                  )}
                  {leconsByComp[comp.id] !== undefined && compLecons.length === 0 && (
                    <p style={{ fontSize: 13, color: "rgba(245,240,232,0.3)", padding: "8px 0" }}>
                      Aucune leçon disponible pour cette compétence.
                    </p>
                  )}
                  {compLecons.map((lecon) => (
                    <button
                      key={lecon.id}
                      onClick={() => onStartTutor(lecon.id, lecon.leconTitre, comp.libelle)}
                      style={{
                        width: "100%",
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid rgba(255,255,255,0.07)",
                        borderRadius: 12,
                        padding: "12px 14px",
                        cursor: "pointer",
                        textAlign: "left",
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        marginBottom: 8,
                      }}
                    >
                      <span
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: "50%",
                          background: meta.color + "20",
                          color: meta.color,
                          fontSize: 12,
                          fontWeight: 700,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        {lecon.leconNumero}
                      </span>
                      <span style={{ fontSize: 14, color: "#f5f0e8", flex: 1, lineHeight: 1.3 }}>
                        {lecon.leconTitre}
                      </span>
                      <span style={{ color: "rgba(245,240,232,0.3)", fontSize: 16, flexShrink: 0 }}>→</span>
                    </button>
                  ))}

                  <button
                    onClick={() => generateAndStartAssessment(comp.id, comp.libelle)}
                    disabled={generatingAssessment === comp.id}
                    style={{
                      width: "100%",
                      background: "none",
                      border: `1px dashed ${meta.color}50`,
                      borderRadius: 12,
                      padding: "10px 14px",
                      cursor: generatingAssessment === comp.id ? "default" : "pointer",
                      textAlign: "left",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      color: meta.color,
                      fontSize: 13,
                      opacity: generatingAssessment === comp.id ? 0.5 : 0.8,
                    }}
                  >
                    <span style={{ fontSize: 16 }}>✦</span>
                    {generatingAssessment === comp.id
                      ? "Génération des questions…"
                      : "S'auto-évaluer sur cette compétence"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {(subject === "PC" || subject === "SVT") && tpFiches.length > 0 && (
        <div>
          <h3
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: "rgba(245,240,232,0.5)",
              letterSpacing: "0.5px",
              textTransform: "uppercase",
              marginBottom: 12,
            }}
          >
            Travaux Pratiques
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {tpFiches.map((tp) => (
              <button
                key={tp.id}
                onClick={() => onStartLab(tp.id)}
                style={{
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 14,
                  padding: "14px 16px",
                  cursor: "pointer",
                  textAlign: "left",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <span style={{ fontSize: 20, flexShrink: 0 }}>
                  {tp.customSimRequired ? "🧪" : "⚗️"}
                </span>
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: 14, color: "#f5f0e8", display: "block", lineHeight: 1.3 }}>
                    {tp.titre}
                  </span>
                  <span style={{ fontSize: 11, color: "rgba(245,240,232,0.35)", marginTop: 2, display: "block" }}>
                    {tp.phetSimUrl ? "Simulation PhET" : "Simulation interactive"}
                  </span>
                </div>
                <span style={{ color: "rgba(245,240,232,0.3)", fontSize: 16 }}>→</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

