import { useState, useRef } from "react";

interface Teacher {
  id: string;
  fullName: string;
  subjectAssignments: string[];
  classAssignments: string[];
  lastPreparedLeconId?: string | null;
}

interface LeconOption {
  leconId: string;
  leconTitre: string;
  competenceId: string;
  competenceLibelle: string;
  subject: string;
}

interface Props {
  teacher: Teacher;
  quickPickOptions: LeconOption[];
  apiBase?: string;
}

const SUBJECT_LABELS: Record<string, string> = {
  MATHS: "Mathématiques",
  PC: "Physique-Chimie",
  SVT: "SVT",
};

export function LessonPlanGenerator({ teacher, quickPickOptions, apiBase = "/api" }: Props) {
  const [step, setStep] = useState<"subject" | "competence" | "lecon" | "generating" | "done">("subject");
  const [subject, setSubject] = useState<string | null>(null);
  const [competenceId, setCompetenceId] = useState<string | null>(null);
  const [leconId, setLeconId] = useState<string | null>(null);
  const [planText, setPlanText] = useState("");
  const [copying, setCopying] = useState(false);
  const planRef = useRef<HTMLDivElement>(null);

  const className = teacher.classAssignments[0] ?? "3ème";

  const subjects = teacher.subjectAssignments.length > 0
    ? teacher.subjectAssignments
    : ["MATHS", "PC", "SVT"];

  const competencesForSubject = subject
    ? [...new Map(
        quickPickOptions
          .filter((o) => o.subject === subject)
          .map((o) => [o.competenceId, { id: o.competenceId, libelle: o.competenceLibelle }])
      ).values()]
    : [];

  const leconsForCompetence = competenceId
    ? quickPickOptions.filter((o) => o.competenceId === competenceId)
    : [];

  const generate = async (lid: string) => {
    setLeconId(lid);
    setStep("generating");
    setPlanText("");

    try {
      const res = await fetch(`${apiBase}/teachers/${teacher.id}/lesson-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leconId: lid, className }),
      });
      if (!res.ok) throw new Error();
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of dec.decode(value, { stream: true }).split("\n")) {
          if (!line.startsWith("data: ")) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.type === "token") {
              buf += ev.delta;
              setPlanText(buf);
            } else if (ev.type === "done") {
              setStep("done");
            }
          } catch { /* skip malformed SSE line */ }
        }
      }
    } catch {
      setPlanText("Erreur lors de la génération. Vérifie ta connexion et réessaie.");
      setStep("done");
    }
  };

  const copyPlan = async () => {
    try {
      await navigator.clipboard.writeText(planText);
      setCopying(true);
      setTimeout(() => setCopying(false), 1800);
    } catch { /* clipboard not available */ }
  };

  const reset = () => {
    setStep("subject");
    setSubject(null);
    setCompetenceId(null);
    setLeconId(null);
    setPlanText("");
  };

  return (
    <div className="flex flex-col h-full">
      {/* Progress breadcrumb */}
      <div className="flex items-center gap-1.5 px-4 py-3 text-xs text-gray-500 border-b border-gray-100 shrink-0 flex-wrap">
        <span className={subject ? "text-green-700 font-medium" : "text-gray-400"}>
          {subject ? SUBJECT_LABELS[subject] : "Matière"}
        </span>
        <span className="text-gray-300">›</span>
        <span className={competenceId ? "text-green-700 font-medium" : "text-gray-400"}>
          {competenceId ? "Compétence ✓" : "Compétence"}
        </span>
        <span className="text-gray-300">›</span>
        <span className={leconId ? "text-green-700 font-medium" : "text-gray-400"}>
          {leconId ? "Leçon ✓" : "Leçon"}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Step 1: Subject */}
        {step === "subject" && (
          <div className="p-4 space-y-3">
            <p className="text-sm font-medium text-gray-700">Quelle matière ?</p>
            {subjects.map((s) => (
              <button
                key={s}
                onClick={() => { setSubject(s); setStep("competence"); }}
                className="w-full text-left px-4 py-3 rounded-xl border border-gray-200 text-sm font-medium text-gray-800 active:bg-green-50 active:border-green-300"
              >
                {SUBJECT_LABELS[s] ?? s}
              </button>
            ))}
          </div>
        )}

        {/* Step 2: Competence */}
        {step === "competence" && (
          <div className="p-4 space-y-3">
            <p className="text-sm font-medium text-gray-700">Quelle compétence ?</p>
            {competencesForSubject.map((c) => (
              <button
                key={c.id}
                onClick={() => { setCompetenceId(c.id); setStep("lecon"); }}
                className="w-full text-left px-4 py-3 rounded-xl border border-gray-200 text-sm text-gray-800 active:bg-green-50 active:border-green-300"
              >
                <span className="block text-xs text-gray-400 mb-0.5">{c.id}</span>
                {c.libelle}
              </button>
            ))}
            <button onClick={() => setStep("subject")} className="text-xs text-gray-400 pt-1">
              ← Retour
            </button>
          </div>
        )}

        {/* Step 3: Leçon */}
        {step === "lecon" && (
          <div className="p-4 space-y-3">
            <p className="text-sm font-medium text-gray-700">Quelle leçon ?</p>
            {leconsForCompetence.map((l) => (
              <button
                key={l.leconId}
                onClick={() => generate(l.leconId)}
                className="w-full text-left px-4 py-3 rounded-xl border border-gray-200 text-sm text-gray-800 active:bg-green-50 active:border-green-300"
              >
                {l.leconTitre}
              </button>
            ))}
            <button onClick={() => setStep("competence")} className="text-xs text-gray-400 pt-1">
              ← Retour
            </button>
          </div>
        )}

        {/* Generating / Done */}
        {(step === "generating" || step === "done") && (
          <div className="p-4">
            {step === "generating" && !planText && (
              <p className="text-sm text-gray-400 animate-pulse">Génération en cours…</p>
            )}
            <div
              ref={planRef}
              className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed"
            >
              {planText}
            </div>
          </div>
        )}
      </div>

      {/* Action buttons */}
      {step === "done" && planText && (
        <div className="shrink-0 px-4 pb-4 pt-2 border-t border-gray-100 flex gap-2">
          <button
            onClick={copyPlan}
            className="flex-1 py-2.5 rounded-xl bg-green-700 text-white text-sm font-medium active:bg-green-800"
          >
            {copying ? "Copié ✓" : "Copier la fiche"}
          </button>
          <button
            onClick={reset}
            className="py-2.5 px-4 rounded-xl border border-gray-200 text-sm text-gray-600 active:bg-gray-50"
          >
            Nouvelle fiche
          </button>
        </div>
      )}
    </div>
  );
}
