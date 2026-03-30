// ═══════════════════════════════════════════════════════════════════════════════
// BACKEND — ADD TO artifacts/api-server/src/routes/teachersWorkspace.ts
// ═══════════════════════════════════════════════════════════════════════════════
//
// Add these two imports to the existing imports at the top of the file:
//
//   import { assessments, assessmentQuestions, assessmentResponses } from "@workspace/db/schema";
//   (assessments and assessmentQuestions may already be imported — check first)
//
// Then add these two route handlers before `export default router;`
// ───────────────────────────────────────────────────────────────────────────────

// ─── GET /api/teachers/:id/pending-grades ─────────────────────────────────────
// Returns all ungraded open-question responses for students in this teacher's
// classes. Ordered oldest first so teachers work through them chronologically.

router.get("/:id/pending-grades", async (req, res) => {
  const { id } = req.params;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: `Teacher not found: ${id}` }); return; }

  const links = await db
    .select({ studentId: teacherStudents.studentId })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  const studentIds = links.map((l) => l.studentId);
  if (studentIds.length === 0) { res.json([]); return; }

  // Load ungraded open responses for these students
  const pending = await db
    .select({
      responseId: assessmentResponses.id,
      studentId: assessmentResponses.studentId,
      studentName: students.fullName,
      assessmentId: assessmentResponses.assessmentId,
      assessmentType: assessments.type,
      questionId: assessmentResponses.questionId,
      responseText: assessmentResponses.responseText,
      maxScore: assessmentResponses.maxScore,
      submittedAt: assessmentResponses.createdAt,
      // From the question record
      questionText: sql<string>`(${assessmentQuestions.questionJson}->>'question')`,
      correctAnswer: sql<string>`(${assessmentQuestions.questionJson}->>'correctAnswer')`,
      explanation: sql<string>`(${assessmentQuestions.questionJson}->>'explanation')`,
      competenceId: sql<string>`(${assessmentQuestions.questionJson}->>'competenceId')`,
    })
    .from(assessmentResponses)
    .innerJoin(students, eq(assessmentResponses.studentId, students.id))
    .innerJoin(assessments, eq(assessmentResponses.assessmentId, assessments.id))
    .innerJoin(assessmentQuestions, eq(assessmentResponses.questionId, assessmentQuestions.id))
    .where(
      and(
        inArray(assessmentResponses.studentId, studentIds),
        // Only open questions (MCQ is auto-graded, scoreAwarded is always set)
        sql`(${assessmentQuestions.questionJson}->>'type') = 'open'`,
        // Only ungraded
        sql`${assessmentResponses.scoreAwarded} IS NULL`
      )
    )
    .orderBy(sql`${assessmentResponses.createdAt} asc`)
    .limit(100);

  res.json(pending.map((r) => ({
    responseId: r.responseId,
    studentId: r.studentId,
    studentName: r.studentName,
    assessmentId: r.assessmentId,
    assessmentType: r.assessmentType,
    questionId: r.questionId,
    responseText: r.responseText,
    maxScore: r.maxScore,
    submittedAt: r.submittedAt?.toISOString() ?? null,
    questionText: r.questionText ?? "",
    correctAnswer: r.correctAnswer ?? "",
    explanation: r.explanation ?? "",
    competenceId: r.competenceId ?? "",
  })));
});

// ─── POST /api/teachers/:id/grade-response ────────────────────────────────────
// Teacher submits a score for a single open-question response.
// Score must be between 0 and the response's maxScore.

router.post("/:id/grade-response", async (req, res) => {
  const { id } = req.params;
  const { responseId, scoreAwarded } = req.body as {
    responseId: string;
    scoreAwarded: number;
  };

  if (!responseId || typeof scoreAwarded !== "number") {
    res.status(400).json({ error: "responseId and scoreAwarded required" });
    return;
  }

  const [response] = await db
    .select()
    .from(assessmentResponses)
    .where(eq(assessmentResponses.id, responseId));

  if (!response) {
    res.status(404).json({ error: `Response not found: ${responseId}` });
    return;
  }

  const clamped = Math.max(0, Math.min(scoreAwarded, response.maxScore));

  await db
    .update(assessmentResponses)
    .set({ scoreAwarded: clamped, gradedAt: new Date() })
    .where(eq(assessmentResponses.id, responseId));

  res.json({ responseId, scoreAwarded: clamped, maxScore: response.maxScore });
});


// ═══════════════════════════════════════════════════════════════════════════════
// FRONTEND — CREATE [frontend]/src/components/TeacherWorkspace/GradingView.tsx
// ═══════════════════════════════════════════════════════════════════════════════

import { useState, useEffect } from "react";

interface PendingResponse {
  responseId: string;
  studentId: string;
  studentName: string;
  assessmentType: string;
  questionText: string;
  responseText: string;
  correctAnswer: string;
  explanation: string;
  competenceId: string;
  maxScore: number;
  submittedAt: string | null;
}

interface Props {
  teacherId: string;
  apiBase?: string;
  // Badge count sync — call this whenever graded count changes
  onPendingCountChange?: (count: number) => void;
}

const ASSESSMENT_TYPE_LABELS: Record<string, string> = {
  pre_pilot: "Pré-pilote",
  post_pilot: "Post-pilote",
  formative: "Formatif",
};

function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `il y a ${days}j`;
  if (hours > 0) return `il y a ${hours}h`;
  if (mins > 0) return `il y a ${mins} min`;
  return "à l'instant";
}

export function GradingView({ teacherId, apiBase = "/api", onPendingCountChange }: Props) {
  const [responses, setResponses] = useState<PendingResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [scores, setScores] = useState<Record<string, number | "">>({});
  const [grading, setGrading] = useState<Record<string, boolean>>({});
  const [graded, setGraded] = useState<Record<string, boolean>>({});
  const [showAnswer, setShowAnswer] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetch(`${apiBase}/teachers/${teacherId}/pending-grades`)
      .then((r) => r.json())
      .then((data: PendingResponse[]) => {
        setResponses(data);
        onPendingCountChange?.(data.length);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [teacherId, apiBase, onPendingCountChange]);

  const submitGrade = async (r: PendingResponse) => {
    const score = scores[r.responseId];
    if (score === "" || score === undefined) return;
    setGrading((g) => ({ ...g, [r.responseId]: true }));

    try {
      await fetch(`${apiBase}/teachers/${teacherId}/grade-response`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responseId: r.responseId, scoreAwarded: Number(score) }),
      });
      setGraded((g) => ({ ...g, [r.responseId]: true }));
      const newCount = responses.filter(
        (resp) => !graded[resp.responseId] && resp.responseId !== r.responseId
      ).length;
      onPendingCountChange?.(newCount);
    } catch {
      // silent — teacher can retry
    } finally {
      setGrading((g) => ({ ...g, [r.responseId]: false }));
    }
  };

  const pending = responses.filter((r) => !graded[r.responseId]);
  const gradedCount = Object.values(graded).filter(Boolean).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-gray-400">
        Chargement…
      </div>
    );
  }

  if (pending.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-48 gap-2 px-4 text-center">
        <span className="text-2xl">✓</span>
        <p className="text-sm font-medium text-green-600">
          {gradedCount > 0
            ? `${gradedCount} réponse${gradedCount > 1 ? "s" : ""} corrigée${gradedCount > 1 ? "s" : ""} cette session.`
            : "Aucune réponse en attente de correction."}
        </p>
        <p className="text-xs text-gray-400">
          Les nouvelles réponses apparaîtront ici automatiquement.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4">
      <p className="text-xs text-gray-500">
        {pending.length} réponse{pending.length > 1 ? "s" : ""} en attente
        {gradedCount > 0 && ` · ${gradedCount} corrigée${gradedCount > 1 ? "s" : ""} cette session`}
      </p>

      {pending.map((r) => (
        <div
          key={r.responseId}
          className="border border-gray-200 rounded-xl overflow-hidden bg-white"
        >
          {/* Card header */}
          <div className="px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-gray-800">{r.studentName}</p>
              <p className="text-xs text-gray-400 mt-0.5">
                {ASSESSMENT_TYPE_LABELS[r.assessmentType] ?? r.assessmentType}
                {" · "}
                <span className="font-mono text-gray-500">{r.competenceId}</span>
                {r.submittedAt && (
                  <> · {timeAgo(r.submittedAt)}</>
                )}
              </p>
            </div>
            <span className="text-xs font-bold text-gray-500 shrink-0 bg-gray-100 px-2 py-1 rounded-full">
              /{r.maxScore} pts
            </span>
          </div>

          {/* Question */}
          <div className="px-4 pt-3 pb-2">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              Question
            </p>
            <p className="text-sm text-gray-800 leading-relaxed">{r.questionText}</p>
          </div>

          {/* Student response */}
          <div className="px-4 pb-3">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">
              Réponse de l'élève
            </p>
            <div className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-2.5">
              <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">
                {r.responseText}
              </p>
            </div>
          </div>

          {/* Model answer — toggle */}
          <div className="px-4 pb-3">
            <button
              onClick={() =>
                setShowAnswer((s) => ({ ...s, [r.responseId]: !s[r.responseId] }))
              }
              className="text-xs text-green-600 font-medium"
            >
              {showAnswer[r.responseId] ? "▲ Masquer les éléments de réponse" : "▼ Voir les éléments de réponse"}
            </button>
            {showAnswer[r.responseId] && (
              <div className="mt-2 bg-green-50 border border-green-100 rounded-lg px-3 py-2.5 space-y-1.5">
                <p className="text-xs font-semibold text-green-700">Réponse attendue</p>
                <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                  {r.correctAnswer}
                </p>
                {r.explanation && r.explanation !== r.correctAnswer && (
                  <>
                    <p className="text-xs font-semibold text-green-700 mt-1.5">Explication</p>
                    <p className="text-xs text-gray-600 leading-relaxed">{r.explanation}</p>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Score input */}
          <div className="px-4 pb-4 flex items-center gap-3">
            <div className="flex items-center gap-2 flex-1">
              <span className="text-sm text-gray-500 shrink-0">Note :</span>
              <div className="flex gap-1">
                {Array.from({ length: r.maxScore + 1 }, (_, i) => i).map((n) => (
                  <button
                    key={n}
                    onClick={() =>
                      setScores((s) => ({ ...s, [r.responseId]: n }))
                    }
                    className={`w-8 h-8 rounded-lg text-sm font-semibold border transition-colors ${
                      scores[r.responseId] === n
                        ? "bg-green-600 border-green-600 text-white"
                        : "border-gray-200 text-gray-600 bg-white"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <span className="text-sm text-gray-400 shrink-0">/ {r.maxScore}</span>
            </div>

            <button
              onClick={() => submitGrade(r)}
              disabled={
                scores[r.responseId] === "" ||
                scores[r.responseId] === undefined ||
                grading[r.responseId]
              }
              className="shrink-0 px-4 py-2 rounded-xl bg-green-600 text-white text-sm font-semibold disabled:opacity-40 active:bg-green-700"
            >
              {grading[r.responseId] ? "…" : "Valider"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}


// ═══════════════════════════════════════════════════════════════════════════════
// FRONTEND — UPDATE [frontend]/src/components/TeacherWorkspace/TeacherWorkspace.tsx
// ═══════════════════════════════════════════════════════════════════════════════
//
// 1. Add import:
//    import { GradingView } from "./GradingView";
//
// 2. Add "grading" to the Tab type:
//    type Tab = "plan" | "heatmap" | "flagged" | "grading";
//
// 3. Add to TAB_CONFIG array (after flagged):
//    { id: "grading", label: "Corrections", badge: pendingGradingCount > 0 ? pendingGradingCount : undefined },
//
// 4. Add pendingGradingCount state:
//    const [pendingGradingCount, setPendingGradingCount] = useState(0);
//
// 5. Add to parallel fetch in useEffect — append to the Promise.all:
//    fetch(`${apiBase}/teachers/${teacherId}/pending-grades`).then((r) => r.json())
//
//    And in the .then() handler:
//    const [dash, heat, flags, pending] = await Promise.all([...])
//    setPendingGradingCount(Array.isArray(pending) ? pending.length : 0);
//
// 6. Add tab panel after the "flagged" panel:
//    {tab === "grading" && (
//      <div className="h-full overflow-y-auto">
//        <GradingView
//          teacherId={teacherId}
//          apiBase={apiBase}
//          onPendingCountChange={setPendingGradingCount}
//        />
//      </div>
//    )}
// ═══════════════════════════════════════════════════════════════════════════════


// ═══════════════════════════════════════════════════════════════════════════════
// VERIFICATION CHECKLIST
// ═══════════════════════════════════════════════════════════════════════════════
//
// Backend:
// [ ] GET /api/teachers/:id/pending-grades returns [] when no open responses exist
// [ ] POST /api/teachers/:id/grade-response with valid responseId + scoreAwarded
//     returns { responseId, scoreAwarded, maxScore }
// [ ] Score is clamped to [0, maxScore] — test with scoreAwarded: 999
// [ ] gradedAt timestamp is set on the assessment_responses record after grading
//
// To create a test pending response:
//   1. Generate a formative assessment with at least one open question via
//      POST /api/assessments/generate (type: "formative")
//   2. Persist it: POST /api/assessments
//   3. Submit a student response: POST /api/assessments/:id/respond
//   4. GET /api/teachers/:id/pending-grades should now return that response
//
// Frontend:
// [ ] "Corrections" tab appears in TeacherWorkspace tab bar
// [ ] Badge shows count of pending responses when > 0
// [ ] Card shows student name, competence ID, time ago
// [ ] Student response text is displayed in blue box
// [ ] "Voir les éléments de réponse" toggle shows correct answer + explanation
// [ ] Score buttons render correctly for maxScore = 2, 4, 6, 10
// [ ] Only one score button is active at a time per card
// [ ] "Valider" disabled until a score is selected
// [ ] After grading, card disappears from the list
// [ ] Empty state shows after all cards are graded
// [ ] Badge count decrements as responses are graded
//
// TypeScript:
// pnpm --filter @workspace/api-server tsc --noEmit  → 0 errors
// pnpm --filter @workspace/web-app tsc --noEmit    → 0 errors
