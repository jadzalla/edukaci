# Edukaci — Teacher Workspace Enhancement Specs
## Version: v1.0 | March 2026
## Scope: All six recommendations from teacher workspace audit

---

## OVERVIEW

Six enhancements, grouped by delivery complexity:

| # | Enhancement | Tab | Complexity | Priority |
|---|---|---|---|---|
| 1 | Session count on mastery scores | Maîtrise | Low — DB query change only | High |
| 2 | Class average vs individual | Maîtrise | Medium — new aggregation + UI | High |
| 3 | Gender disaggregation in heatmap | Maîtrise | Low — filter on existing data | High |
| 4 | Student session history view | Alertes | Medium — new endpoint + component | Medium |
| 5 | Class-initiated assessment flow | Corriger | Medium — new UI flow | High |
| 6 | Session activity per student | New tab | Medium — new endpoint + component | High |

Enhancements 1, 2, 3 are all changes to existing backend and frontend.
Enhancement 4 extends the Alertes tab.
Enhancement 5 extends the Corriger tab.
Enhancement 6 requires a new "Activité" tab.

All changes are additive — nothing in the existing workspace is removed.

---

## ENHANCEMENT 1 — SESSION COUNT ON MASTERY SCORES

### What it fixes
Score 15 from 1 session means "barely started."
Score 15 from 8 sessions means "genuinely stuck — intervene."
Currently indistinguishable.

### Backend change
In `artifacts/api-server/src/routes/teachersWorkspace.ts`, the heatmap route
already computes `studentsScored` (count of students with a score record).
Add `totalSessions` — the sum of all sessions on that leçon for the teacher's students.

In the heatmap query, add a subquery join:

```typescript
// After loading masteryScores, also query session counts per leçon:
const sessionCounts = await db
  .select({
    leconId: sessions.leconId,
    totalSessions: count(),
  })
  .from(sessions)
  .where(
    and(
      inArray(sessions.studentId, studentIds),
      eq(sessions.mode, "tutor"),
      sql`${sessions.lecon_id} IS NOT NULL`
    )
  )
  .groupBy(sessions.leconId);

const sessionCountMap = new Map(
  sessionCounts.map((s) => [s.leconId, Number(s.totalSessions)])
);
```

Add `totalSessions` to the `HeatmapCell` response object:
```typescript
totalSessions: sessionCountMap.get(s.leconId) ?? 0,
```

### OpenAPI schema addition
Add to `HeatmapCell`:
```yaml
totalSessions:
  type: integer
  description: Total tutoring sessions on this leçon across all teacher's students
```

### Frontend change
In `MasteryHeatmap.tsx`, update the score pill to show session count:

```tsx
// Replace the single score pill with a two-element display:
<div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
  {cell.studentsScored === 0 ? (
    <span className="text-xs text-gray-400">—</span>
  ) : (
    <>
      <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${scoreColorClass(cell.averageScore)}`}>
        {cell.averageScore}
      </span>
      <span className="text-xs text-gray-400" title={`${cell.totalSessions} session(s)`}>
        ×{cell.totalSessions}
      </span>
    </>
  )}
</div>
```

The `×3` format reads as "3 sessions" — compact enough for mobile, informative
enough to change interpretation. A red score with ×1 means "needs more practice."
A red score with ×8 means "flag for intervention."

### Verification
- Score 15 × 1 → "barely started" read
- Score 15 × 8 → "intervention needed" read
- Zero session count does not render as "×0" — renders as "—"

---

## ENHANCEMENT 2 — CLASS AVERAGE VS INDIVIDUAL COMPARISON

### What it fixes
Currently: one aggregate number per leçon across all students.
Needed: see which individual students are below the class average.

### Backend change
The existing heatmap endpoint aggregates across all students. Extend it with
an optional `?detail=true` query parameter that returns per-student breakdown:

Add to `GET /api/teachers/:id/heatmap`:

```typescript
const { subject, detail } = req.query as { subject?: string; detail?: string };

if (detail === "true" && studentIds.length > 0) {
  // Return per-student scores in addition to aggregates
  const individualScores = await db
    .select({
      studentId: masteryScores.studentId,
      studentName: students.fullName,
      leconId: masteryScores.leconId,
      score: masteryScores.score,
      sessionsCount: masteryScores.sessionsCount,
    })
    .from(masteryScores)
    .innerJoin(students, eq(masteryScores.studentId, students.id))
    .where(inArray(masteryScores.studentId, studentIds));

  // Attach to cells
  // ... merge with existing cell data
}
```

Add `studentBreakdown` to `HeatmapCell` schema (only populated when `detail=true`):
```yaml
studentBreakdown:
  type: array
  nullable: true
  items:
    type: object
    properties:
      studentId:
        type: string
        format: uuid
      studentName:
        type: string
      score:
        type: integer
      sessionsCount:
        type: integer
```

### Frontend change
In `MasteryHeatmap.tsx`, make each leçon row expandable. Tapping a row
that has `studentsScored > 0` shows the individual breakdown below:

```tsx
const [expandedLecon, setExpandedLecon] = useState<string | null>(null);

// On each leçon row — make it tappable:
<button
  onClick={() => {
    if (cell.studentsScored > 0) {
      setExpandedLecon(expandedLecon === cell.leconId ? null : cell.leconId);
      // Fetch detail on first expand if not already loaded
      if (!detailMap[cell.leconId]) fetchDetail(cell.leconId);
    }
  }}
  className="w-full text-left flex items-center gap-2 py-1.5"
>
  <span className="text-xs text-gray-700 flex-1 truncate">{cell.leconTitre}</span>
  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
    <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${scoreColorClass(cell.averageScore)}`}>
      {cell.studentsScored === 0 ? "—" : `${cell.averageScore} moy.`}
    </span>
    {cell.studentsScored > 0 && (
      <span className="text-gray-400 text-xs">
        {expandedLecon === cell.leconId ? "▲" : "▼"}
      </span>
    )}
  </div>
</button>

{/* Per-student breakdown — shown when expanded */}
{expandedLecon === cell.leconId && detailMap[cell.leconId] && (
  <div className="ml-2 mt-1 mb-2 space-y-1 border-l-2 border-gray-100 pl-3">
    {detailMap[cell.leconId].map((s) => (
      <div key={s.studentId} className="flex items-center gap-2">
        <span className="text-xs text-gray-600 flex-1 truncate">{s.studentName}</span>
        <span className={`text-xs font-medium ${
          s.score >= 70 ? "text-green-600" :
          s.score >= 40 ? "text-amber-600" :
          "text-red-500"
        }`}>{s.score}</span>
        <span className="text-xs text-gray-400">×{s.sessionsCount}</span>
      </div>
    ))}
  </div>
)}
```

### Verification
- Default heatmap loads without `detail=true` — fast, no change to existing behavior
- Tapping a leçon row with scores fetches `?detail=true` and expands inline
- Below-average students visible in red, at-average in amber, above in green
- Tapping again collapses — second tap does not re-fetch

---

## ENHANCEMENT 3 — GENDER DISAGGREGATION IN HEATMAP

### What it fixes
Donor requirement (AFD, UNICEF): gender-disaggregated learning outcomes.
Currently invisible to teachers during the pilot — only visible in the post-pilot report.
Teachers should see it in real time so they can intervene if a gender gap emerges.

### Backend change
Extend `HeatmapCell` with gender-split averages. Minimal query addition:

```typescript
// After computing cells, add gender split:
const genderScores = await db
  .select({
    leconId: masteryScores.leconId,
    gender: students.gender,
    avgScore: avg(masteryScores.score),
    studentCount: count(),
  })
  .from(masteryScores)
  .innerJoin(students, eq(masteryScores.studentId, students.id))
  .where(inArray(masteryScores.studentId, studentIds))
  .groupBy(masteryScores.leconId, students.gender);

// Build gender map: leconId → { F: avg, M: avg, null: avg }
```

Add to `HeatmapCell` schema:
```yaml
genderBreakdown:
  type: object
  nullable: true
  properties:
    femaleAvg:
      type: number
      nullable: true
    maleAvg:
      type: number
      nullable: true
    femaleCount:
      type: integer
    maleCount:
      type: integer
```

### Frontend change
Add a gender toggle to the heatmap header:

```tsx
const [showGender, setShowGender] = useState(false);

// In the heatmap header:
<div className="flex justify-between items-center mb-2">
  <p className="text-xs text-gray-500">{totalStudents} élève(s)</p>
  <button
    onClick={() => setShowGender(g => !g)}
    className={`text-xs font-medium px-2 py-1 rounded-full border ${
      showGender
        ? "bg-purple-50 border-purple-200 text-purple-700"
        : "border-gray-200 text-gray-400"
    }`}
  >
    Par genre
  </button>
</div>
```

When `showGender` is true, replace the single score pill with two pills:
```tsx
{showGender && cell.genderBreakdown ? (
  <div className="flex gap-1.5 shrink-0">
    {cell.genderBreakdown.femaleAvg !== null && (
      <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${scoreColorClass(Math.round(cell.genderBreakdown.femaleAvg))}`}>
        F {Math.round(cell.genderBreakdown.femaleAvg)}
      </span>
    )}
    {cell.genderBreakdown.maleAvg !== null && (
      <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${scoreColorClass(Math.round(cell.genderBreakdown.maleAvg))}`}>
        M {Math.round(cell.genderBreakdown.maleAvg)}
      </span>
    )}
  </div>
) : (
  // existing single score pill
)}
```

Add a caveat note below the legend when gender toggle is active:
```tsx
{showGender && (
  <p className="text-xs text-gray-400 mt-2">
    * Les élèves sans genre renseigné ne sont pas inclus dans les moyennes par genre.
  </p>
)}
```

### Verification
- Toggle off: heatmap renders identically to current behavior
- Toggle on with no gender data: pills show "F —" and "M —"
- Toggle on with mixed data: F and M pills show, color-coded independently
- Gap visible: F 45 (amber) vs M 68 (amber) — teacher can see divergence

---

## ENHANCEMENT 4 — STUDENT SESSION HISTORY (ALERTES TAB)

### What it fixes
Alertes tab is currently a waiting room — teacher waits for Claude to flag a student.
Teacher needs to be able to proactively check any student's recent sessions.

### Backend change
New endpoint — add to `teachersWorkspace.ts`:

```typescript
// GET /api/teachers/:teacherId/students/:studentId/sessions
router.get("/:teacherId/students/:studentId/sessions", async (req, res) => {
  const { teacherId, studentId } = req.params;

  // Verify this student belongs to this teacher's classes
  const [link] = await db
    .select()
    .from(teacherStudents)
    .where(
      and(
        eq(teacherStudents.teacherId, teacherId),
        eq(teacherStudents.studentId, studentId)
      )
    );

  if (!link) {
    res.status(403).json({ error: "Student not in your classes" });
    return;
  }

  const recentSessions = await db
    .select({
      sessionId: sessions.id,
      mode: sessions.mode,
      leconId: sessions.leconId,
      leconTitre: lecons.leconTitre,
      tpFicheId: sessions.tpFicheId,
      tpTitre: tpFiches.titre,
      startedAt: sessions.startedAt,
      endedAt: sessions.endedAt,
      turnsCount: sql<number>`jsonb_array_length(${sessions.conversationHistory})`,
      flaggedForTeacher: sessions.flaggedForTeacher,
      flagReason: sessions.flagReason,
    })
    .from(sessions)
    .leftJoin(lecons, eq(sessions.leconId, lecons.id))
    .leftJoin(tpFiches, eq(sessions.tpFicheId, tpFiches.id))
    .where(eq(sessions.studentId, studentId))
    .orderBy(sql`${sessions.startedAt} desc`)
    .limit(20);

  res.json(recentSessions.map((s) => ({
    sessionId: s.sessionId,
    mode: s.mode,
    leconId: s.leconId ?? null,
    leconTitre: s.leconTitre ?? null,
    tpFicheId: s.tpFicheId ?? null,
    tpTitre: s.tpTitre ?? null,
    startedAt: s.startedAt?.toISOString() ?? null,
    endedAt: s.endedAt?.toISOString() ?? null,
    durationMinutes: s.startedAt && s.endedAt
      ? Math.round((s.endedAt.getTime() - s.startedAt.getTime()) / 60000)
      : null,
    turnsCount: Math.floor(Number(s.turnsCount) / 2), // divide by 2: each exchange = 1 user + 1 assistant
    flaggedForTeacher: s.flaggedForTeacher,
    flagReason: s.flagReason ?? null,
  })));
});
```

Also add a student list endpoint for the teacher:
```typescript
// GET /api/teachers/:id/students
router.get("/:id/students", async (req, res) => {
  const { id } = req.params;

  const studentRows = await db
    .select({
      studentId: students.id,
      studentName: students.fullName,
      gender: students.gender,
      className: teacherStudents.className,
      sessionsThisWeek: sql<number>`(
        SELECT COUNT(*) FROM sessions s
        WHERE s.student_id = ${students.id}
        AND s.started_at > NOW() - INTERVAL '7 days'
      )`,
      lastSessionAt: sql<Date | null>`(
        SELECT MAX(started_at) FROM sessions s
        WHERE s.student_id = ${students.id}
      )`,
    })
    .from(teacherStudents)
    .innerJoin(students, eq(teacherStudents.studentId, students.id))
    .where(eq(teacherStudents.teacherId, id))
    .orderBy(students.fullName);

  res.json(studentRows.map((s) => ({
    studentId: s.studentId,
    studentName: s.studentName,
    gender: s.gender ?? null,
    className: s.className,
    sessionsThisWeek: Number(s.sessionsThisWeek),
    lastSessionAt: s.lastSessionAt
      ? (s.lastSessionAt as Date).toISOString()
      : null,
  })));
});
```

### Frontend change — extend Alertes tab

Replace `FlaggedSessionsList` as the sole content of the Alertes tab with
a two-panel layout: student list on top, flagged sessions below.

Create `[frontend]/src/components/TeacherWorkspace/StudentActivityPanel.tsx`:

```tsx
import { useState, useEffect } from "react";

interface StudentRow {
  studentId: string;
  studentName: string;
  gender: string | null;
  className: string;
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

export function StudentActivityPanel({ teacherId, apiBase = "/api" }: Props) {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [studentSessions, setStudentSessions] = useState<SessionRow[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${apiBase}/teachers/${teacherId}/students`)
      .then((r) => r.json())
      .then((data) => setStudents(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [teacherId, apiBase]);

  const selectStudent = async (studentId: string) => {
    if (selectedStudentId === studentId) {
      setSelectedStudentId(null);
      setStudentSessions([]);
      return;
    }
    setSelectedStudentId(studentId);
    setLoadingSessions(true);
    try {
      const data = await fetch(
        `${apiBase}/teachers/${teacherId}/students/${studentId}/sessions`
      ).then((r) => r.json());
      setStudentSessions(Array.isArray(data) ? data : []);
    } catch {
      setStudentSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-gray-400">
        Chargement…
      </div>
    );
  }

  if (students.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-gray-400 px-4 text-center">
        Aucun élève dans vos classes pour l'instant.
      </div>
    );
  }

  return (
    <div className="divide-y divide-gray-100">
      {students.map((student) => {
        const isSelected = selectedStudentId === student.studentId;
        const isInactive = student.sessionsThisWeek === 0;

        return (
          <div key={student.studentId}>
            {/* Student row */}
            <button
              onClick={() => selectStudent(student.studentId)}
              className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-gray-50 transition-colors"
            >
              {/* Avatar initial */}
              <div className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center text-xs font-bold text-green-700 shrink-0">
                {student.studentName.charAt(0)}
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">
                  {student.studentName}
                </p>
                <p className="text-xs text-gray-400">
                  {student.className}
                  {student.gender && ` · ${student.gender === "F" ? "Fille" : "Garçon"}`}
                </p>
              </div>

              <div className="text-right shrink-0">
                <p className={`text-xs font-semibold ${
                  student.sessionsThisWeek >= 3 ? "text-green-600" :
                  student.sessionsThisWeek >= 1 ? "text-amber-600" :
                  "text-red-400"
                }`}>
                  {student.sessionsThisWeek} session{student.sessionsThisWeek !== 1 ? "s" : ""}
                </p>
                <p className="text-xs text-gray-400">
                  {timeAgo(student.lastSessionAt)}
                </p>
              </div>

              <span className={`text-gray-400 text-sm transition-transform ${isSelected ? "rotate-90" : ""}`}>
                ›
              </span>
            </button>

            {/* Session history — expanded */}
            {isSelected && (
              <div className="bg-gray-50 border-t border-gray-100 px-4 py-3">
                {loadingSessions ? (
                  <p className="text-xs text-gray-400 py-2">Chargement des sessions…</p>
                ) : studentSessions.length === 0 ? (
                  <p className="text-xs text-gray-400 py-2">
                    Aucune session enregistrée pour cet élève.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-gray-500 mb-1">
                      20 dernières sessions
                    </p>
                    {studentSessions.map((session) => (
                      <div
                        key={session.sessionId}
                        className={`flex items-start gap-2 px-3 py-2 rounded-lg text-xs ${
                          session.flaggedForTeacher
                            ? "bg-red-50 border border-red-200"
                            : "bg-white border border-gray-100"
                        }`}
                      >
                        <span className="text-base shrink-0 mt-0.5">
                          {session.mode === "tp_supervisor" ? "🧪" : "💬"}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-700 truncate">
                            {session.leconTitre ?? session.tpTitre ?? "Session"}
                          </p>
                          <p className="text-gray-400 mt-0.5">
                            {session.turnsCount} échange{session.turnsCount !== 1 ? "s" : ""}
                            {session.durationMinutes !== null && ` · ${session.durationMinutes} min`}
                            {" · "}{timeAgo(session.startedAt)}
                          </p>
                          {session.flaggedForTeacher && session.flagReason && (
                            <p className="text-red-600 mt-1">
                              ⚑ {session.flagReason}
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
```

### Update Alertes tab in `TeacherWorkspace.tsx`

Replace the Alertes tab content with a two-section layout:

```tsx
{tab === "alertes" && (
  <div className="h-full overflow-y-auto">
    {/* Section 1: Student activity list */}
    <div className="px-4 pt-4 pb-2">
      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
        Activité des élèves · 7 derniers jours
      </h3>
    </div>
    <StudentActivityPanel teacherId={teacherId} apiBase={apiBase} />

    {/* Section 2: Flagged sessions */}
    {flagged.length > 0 && (
      <div className="px-4 pt-4 pb-2 border-t border-gray-100 mt-2">
        <h3 className="text-xs font-semibold text-red-500 uppercase tracking-wide mb-3">
          Sessions signalées
        </h3>
        <FlaggedSessionsList sessions={flagged} />
      </div>
    )}
  </div>
)}
```

### Verification
- Student list shows all students linked to teacher via teacher_students
- Session count this week: 0 = red, 1-2 = amber, 3+ = green
- Last session timestamp shown as relative time
- Tapping a student expands their 20 most recent sessions
- Sessions show: leçon/TP title, exchange count, duration, time ago
- Flagged sessions appear with red background and flag reason
- Flagged sessions section only renders if flagged.length > 0

---

## ENHANCEMENT 5 — CLASS-INITIATED ASSESSMENT FLOW (CORRIGER TAB)

### What it fixes
Assessment creation is currently student-triggered (student taps "S'auto-évaluer").
Teacher cannot initiate an assessment and push it to their whole class.

### Design
The Corriger tab gains a two-panel layout:
- Top: "Créer une évaluation" — teacher generates and assigns an assessment
- Bottom: "Réponses à corriger" — existing GradingView

Teacher flow:
1. Select subject → competence → type (formatif | pré-pilote | post-pilote) → generate
2. Review the generated questions
3. Confirm → assessment is saved and becomes available to all students in the teacher's classes
4. Students see it on their dashboard under "Évaluations disponibles" (requires student dashboard addition — see note below)

### Backend change — new endpoint

Add to `teachersWorkspace.ts`:

```typescript
// POST /api/teachers/:id/create-class-assessment
// Teacher generates and saves an assessment for their class.
// Students in the teacher's classes can then access it.
router.post("/:id/create-class-assessment", async (req, res) => {
  const { id } = req.params;
  const { competenceId, type, questionCount = 5 } = req.body as {
    competenceId: string;
    type: "pre_pilot" | "post_pilot" | "formative";
    questionCount?: number;
  };

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: "Teacher not found" }); return; }

  // Generate via the same Claude call as POST /api/assessments/generate
  // Re-use the generation logic — call it internally rather than duplicating
  // For Replit Agent: extract the generation logic from assessments.ts into
  // a shared lib/generateAssessmentQuestions.ts function callable from both routes.

  // For now: forward to the generate endpoint internally
  const generated = await fetch(
    `${process.env.APP_URL}/api/assessments/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ competenceId, type, questionCount }),
    }
  ).then((r) => r.json());

  // Save with teacher attribution and className
  const className = teacher.classAssignments[0] ?? "3ème";
  const saved = await fetch(
    `${process.env.APP_URL}/api/assessments`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type,
        subject: generated.competenceId.split("-")[1], // extract MATHS/PC/SVT
        competenceId,
        createdByTeacherId: id,
        className,
        markdownText: generated.markdownText,
        questions: generated.questions,
      }),
    }
  ).then((r) => r.json());

  res.json({
    assessmentId: saved.assessmentId,
    questionCount: generated.questions.length,
    totalPoints: generated.totalPoints,
    markdownText: generated.markdownText,
    questions: generated.questions,
  });
});
```

Also add a new endpoint to list assessments available for a student:
```typescript
// GET /api/assessments/available?studentId=:studentId
// Returns assessments created by teachers of the student's school,
// that the student has not yet completed.
```

Add to `assessments.ts`:
```typescript
router.get("/available", async (req, res) => {
  const { studentId } = req.query as { studentId: string };
  if (!studentId) { res.status(400).json({ error: "studentId required" }); return; }

  // Get student's school
  const [student] = await db
    .select({ schoolId: students.schoolId })
    .from(students)
    .where(eq(students.id, studentId));

  if (!student) { res.status(404).json({ error: "Student not found" }); return; }

  // Get assessments created by teachers at same school, not yet responded to
  const available = await db
    .select({
      assessmentId: assessments.id,
      type: assessments.type,
      subject: assessments.subject,
      competenceId: assessments.competenceId,
      className: assessments.className,
      createdAt: assessments.createdAt,
    })
    .from(assessments)
    .innerJoin(teachers, eq(assessments.createdByTeacherId, teachers.id))
    .where(
      and(
        eq(teachers.schoolId, student.schoolId),
        sql`${assessments.id} NOT IN (
          SELECT DISTINCT assessment_id FROM assessment_responses
          WHERE student_id = ${studentId}
        )`
      )
    )
    .orderBy(sql`${assessments.created_at} desc`)
    .limit(10);

  res.json(available.map((a) => ({
    assessmentId: a.assessmentId,
    type: a.type,
    subject: a.subject,
    competenceId: a.competenceId ?? null,
    className: a.className ?? null,
    createdAt: a.createdAt?.toISOString() ?? null,
  })));
});
```

### Frontend change — create `TeacherAssessmentCreator.tsx`

```tsx
import { useState } from "react";

interface Question {
  id: string;
  type: "open" | "mcq";
  question: string;
  choices?: string[];
  correctAnswer: string;
  explanation: string;
  maxScore: number;
}

interface Props {
  teacherId: string;
  quickPickOptions: Array<{
    leconId: string;
    leconTitre: string;
    competenceId: string;
    competenceLibelle: string;
    subject: string;
  }>;
  apiBase?: string;
  onCreated?: (assessmentId: string) => void;
}

const ASSESSMENT_TYPES = [
  { id: "formative", label: "Formatif", desc: "Check-in rapide, 3–5 questions" },
  { id: "pre_pilot", label: "Pré-pilote", desc: "Évaluation de départ BEPC" },
  { id: "post_pilot", label: "Post-pilote", desc: "Évaluation finale BEPC" },
];

const SUBJECT_LABELS: Record<string, string> = {
  MATHS: "Mathématiques", PC: "Physique-Chimie", SVT: "SVT",
};

export function TeacherAssessmentCreator({
  teacherId, quickPickOptions, apiBase = "/api", onCreated,
}: Props) {
  const [step, setStep] = useState<"type" | "competence" | "preview" | "done">("type");
  const [assessmentType, setAssessmentType] = useState<string | null>(null);
  const [competenceId, setCompetenceId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    assessmentId: string;
    questions: Question[];
    totalPoints: number;
    markdownText: string;
  } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Group quickPickOptions by subject → unique competences
  const subjects = [...new Set(quickPickOptions.map((o) => o.subject))];
  const competencesBySubject: Record<string, Array<{ id: string; libelle: string }>> = {};
  for (const o of quickPickOptions) {
    if (!competencesBySubject[o.subject]) competencesBySubject[o.subject] = [];
    const exists = competencesBySubject[o.subject].some((c) => c.id === o.competenceId);
    if (!exists) competencesBySubject[o.subject].push({ id: o.competenceId, libelle: o.competenceLibelle });
  }

  const generate = async () => {
    if (!competenceId || !assessmentType) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/teachers/${teacherId}/create-class-assessment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          competenceId,
          type: assessmentType,
          questionCount: assessmentType === "formative" ? 3 : 5,
        }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setPreview(data);
      setStep("preview");
      onCreated?.(data.assessmentId);
    } catch {
      setError("Erreur lors de la génération. Réessaie.");
    } finally {
      setGenerating(false);
    }
  };

  const reset = () => {
    setStep("type");
    setAssessmentType(null);
    setCompetenceId(null);
    setPreview(null);
    setError(null);
  };

  return (
    <div className="p-4">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
          Nouvelle évaluation
        </span>
        <span className="text-gray-300">·</span>
        <span className={`text-xs font-medium ${assessmentType ? "text-green-600" : "text-gray-400"}`}>
          {assessmentType ? ASSESSMENT_TYPES.find((t) => t.id === assessmentType)?.label : "Type"}
        </span>
        {competenceId && (
          <>
            <span className="text-gray-300">›</span>
            <span className="text-xs font-medium text-green-600 truncate max-w-24">
              {competenceId}
            </span>
          </>
        )}
      </div>

      {/* Step 1: Assessment type */}
      {step === "type" && (
        <div className="space-y-2">
          {ASSESSMENT_TYPES.map((t) => (
            <button
              key={t.id}
              onClick={() => { setAssessmentType(t.id); setStep("competence"); }}
              className="w-full text-left px-4 py-3 rounded-xl border border-gray-200 hover:border-green-300 hover:bg-green-50 transition-colors"
            >
              <p className="text-sm font-semibold text-gray-800">{t.label}</p>
              <p className="text-xs text-gray-500 mt-0.5">{t.desc}</p>
            </button>
          ))}
        </div>
      )}

      {/* Step 2: Competence */}
      {step === "competence" && (
        <div className="space-y-4">
          {subjects.map((subject) => (
            <div key={subject}>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                {SUBJECT_LABELS[subject] ?? subject}
              </p>
              <div className="space-y-1.5">
                {(competencesBySubject[subject] ?? []).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => { setCompetenceId(c.id); generate(); }}
                    disabled={generating}
                    className="w-full text-left px-3 py-2.5 rounded-xl border border-gray-200 hover:border-green-300 hover:bg-green-50 transition-colors disabled:opacity-50"
                  >
                    <span className="text-xs text-gray-400 block mb-0.5">{c.id}</span>
                    <span className="text-sm text-gray-800">{c.libelle}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {generating && (
            <p className="text-sm text-green-600 text-center py-4 animate-pulse">
              Génération des questions…
            </p>
          )}
          {error && <p className="text-sm text-red-500 text-center">{error}</p>}
          <button onClick={() => setStep("type")} className="text-xs text-gray-400">
            ← Retour
          </button>
        </div>
      )}

      {/* Step 3: Preview */}
      {step === "preview" && preview && (
        <div>
          <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3 mb-4">
            <p className="text-sm font-semibold text-green-700 mb-1">
              Évaluation créée et disponible pour vos élèves
            </p>
            <p className="text-xs text-green-600">
              {preview.questions.length} question{preview.questions.length > 1 ? "s" : ""}
              {" · "}{preview.totalPoints} points au total
            </p>
          </div>

          <div className="space-y-3 mb-4">
            {preview.questions.map((q, i) => (
              <div key={q.id} className="border border-gray-100 rounded-xl p-3">
                <div className="flex gap-2 items-start">
                  <span className="text-xs font-bold text-gray-400 shrink-0 mt-0.5">{i + 1}.</span>
                  <div className="flex-1">
                    <p className="text-sm text-gray-800 leading-relaxed">{q.question}</p>
                    <div className="flex gap-2 mt-1.5">
                      <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                        q.type === "mcq" ? "bg-blue-50 text-blue-600" : "bg-amber-50 text-amber-600"
                      }`}>
                        {q.type === "mcq" ? "Choix multiple" : "Ouverte"}
                      </span>
                      <span className="text-xs text-gray-400">{q.maxScore} pt{q.maxScore > 1 ? "s" : ""}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              onClick={reset}
              className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600"
            >
              Nouvelle évaluation
            </button>
            <button
              onClick={() => {
                navigator.clipboard.writeText(preview.markdownText).catch(() => {});
              }}
              className="flex-1 py-2.5 rounded-xl bg-green-600 text-white text-sm font-semibold"
            >
              Copier (Markdown)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
```

### Update Corriger tab in `TeacherWorkspace.tsx`

```tsx
{tab === "grading" && (
  <div className="h-full overflow-y-auto divide-y divide-gray-100">
    {/* Create assessment section */}
    <div>
      <button
        onClick={() => setShowCreator((s) => !s)}
        className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-green-600 hover:bg-green-50 transition-colors"
      >
        <span>+ Créer une évaluation pour la classe</span>
        <span className="text-gray-400">{showCreator ? "▲" : "▼"}</span>
      </button>
      {showCreator && (
        <TeacherAssessmentCreator
          teacherId={teacherId}
          quickPickOptions={dashData?.quickPickOptions ?? []}
          apiBase={apiBase}
        />
      )}
    </div>

    {/* Pending grading section */}
    <div>
      <p className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">
        Réponses à corriger
      </p>
      <GradingView
        teacherId={teacherId}
        apiBase={apiBase}
        onPendingCountChange={setPendingGradingCount}
      />
    </div>
  </div>
)}
```

Add state: `const [showCreator, setShowCreator] = useState(false);`

### Student dashboard — show available assessments

In `SubjectView.tsx`, add a section at the top when available assessments exist
for the current subject. Load via `GET /api/assessments/available?studentId=:id`
on mount, filter by subject, show as cards above the competences list.

```tsx
// In SubjectView useEffect, add parallel fetch:
fetch(`${apiBase}/assessments/available?studentId=${studentId}`)
  .then((r) => r.json())
  .then((data) => setAvailableAssessments(
    (Array.isArray(data) ? data : []).filter((a) => a.subject === subject)
  ))
  .catch(() => {});

// Render above competences list:
{availableAssessments.length > 0 && (
  <div style={{ marginBottom: 20 }}>
    <p style={{ fontSize: 12, fontWeight: 600, color: meta.color,
      textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 }}>
      Évaluations assignées par ton professeur
    </p>
    {availableAssessments.map((a) => (
      <button
        key={a.assessmentId}
        onClick={() => onStartAssessment(a.assessmentId, a.competenceId ?? "", [])}
        style={{
          width: "100%", background: "rgba(255,255,255,0.06)",
          border: `1px solid ${meta.color}40`, borderRadius: 12,
          padding: "12px 14px", cursor: "pointer", textAlign: "left",
          display: "flex", alignItems: "center", gap: 10, marginBottom: 8,
        }}
      >
        <span style={{ fontSize: 18 }}>📝</span>
        <div>
          <span style={{ fontSize: 13, color: "#f5f0e8", fontWeight: 600 }}>
            {a.type === "pre_pilot" ? "Évaluation pré-pilote" :
             a.type === "post_pilot" ? "Évaluation post-pilote" : "Évaluation formative"}
          </span>
          <span style={{ fontSize: 11, color: "rgba(245,240,232,0.4)", display: "block" }}>
            {a.className ?? "Ta classe"}
          </span>
        </div>
        <span style={{ color: "rgba(245,240,232,0.3)", fontSize: 16, marginLeft: "auto" }}>→</span>
      </button>
    ))}
  </div>
)}
```

### Verification
- Teacher creates formative assessment: type → competence → generates → shows preview with questions
- Assessment appears in student's SubjectView under "Évaluations assignées"
- Student completes it → response appears in teacher's Corriger tab
- Pre/post-pilot assessments created by teacher visible in pilot report data

---

## ENHANCEMENT 6 — SESSION ACTIVITY DASHBOARD (NEW TAB)

This is partially covered by Enhancement 4 (per-student session history).
The teacher-level aggregate view lives in a new "Activité" tab.

### Backend change — weekly activity summary

Add to `teachersWorkspace.ts`:

```typescript
// GET /api/teachers/:id/activity-summary
router.get("/:id/activity-summary", async (req, res) => {
  const { id } = req.params;

  const links = await db
    .select({ studentId: teacherStudents.studentId })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  const studentIds = links.map((l) => l.studentId);
  if (studentIds.length === 0) {
    res.json({ totalStudents: 0, activeThisWeek: 0, totalSessionsThisWeek: 0,
               avgSessionsPerActiveStudent: 0, completionRate: 0, rows: [] });
    return;
  }

  // Per-student session stats for the last 7 days
  const weekStats = await db.execute(sql`
    SELECT
      s.student_id,
      st.full_name AS student_name,
      st.gender,
      COUNT(*) AS sessions_count,
      SUM(
        CASE WHEN s.ended_at IS NOT NULL
        THEN EXTRACT(EPOCH FROM (s.ended_at - s.started_at)) / 60
        ELSE 0 END
      ) AS total_minutes,
      AVG(jsonb_array_length(s.conversation_history) / 2) AS avg_turns,
      SUM(CASE WHEN s.ended_at IS NOT NULL THEN 1 ELSE 0 END)::float /
        NULLIF(COUNT(*), 0) AS completion_rate
    FROM sessions s
    INNER JOIN students st ON st.id = s.student_id
    WHERE s.student_id = ANY(${sql.array(studentIds, 'uuid')})
      AND s.started_at > NOW() - INTERVAL '7 days'
    GROUP BY s.student_id, st.full_name, st.gender
  `);

  type WeekRow = {
    student_id: string;
    student_name: string;
    gender: string | null;
    sessions_count: string;
    total_minutes: string;
    avg_turns: string;
    completion_rate: string;
  };

  const rows = (weekStats.rows as WeekRow[]).map((r) => ({
    studentId: r.student_id,
    studentName: r.student_name,
    gender: r.gender ?? null,
    sessionsCount: Number(r.sessions_count),
    totalMinutes: Math.round(Number(r.total_minutes)),
    avgTurns: Math.round(Number(r.avg_turns)),
    completionRate: Math.round(Number(r.completion_rate) * 100),
  }));

  const activeThisWeek = rows.length;
  const totalSessionsThisWeek = rows.reduce((s, r) => s + r.sessionsCount, 0);
  const avgSessionsPerActiveStudent = activeThisWeek > 0
    ? Math.round((totalSessionsThisWeek / activeThisWeek) * 10) / 10
    : 0;
  const avgCompletion = activeThisWeek > 0
    ? Math.round(rows.reduce((s, r) => s + r.completionRate, 0) / activeThisWeek)
    : 0;

  res.json({
    totalStudents: studentIds.length,
    activeThisWeek,
    inactiveThisWeek: studentIds.length - activeThisWeek,
    totalSessionsThisWeek,
    avgSessionsPerActiveStudent,
    avgCompletionRate: avgCompletion,
    rows,
  });
});
```

### Frontend change — create `ActivitySummary.tsx` and add "Activité" tab

```tsx
// [frontend]/src/components/TeacherWorkspace/ActivitySummary.tsx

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

interface Summary {
  totalStudents: number;
  activeThisWeek: number;
  inactiveThisWeek: number;
  totalSessionsThisWeek: number;
  avgSessionsPerActiveStudent: number;
  avgCompletionRate: number;
  rows: ActivityRow[];
}

interface Props { teacherId: string; apiBase?: string; }

export function ActivitySummary({ teacherId, apiBase = "/api" }: Props) {
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${apiBase}/teachers/${teacherId}/activity-summary`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [teacherId, apiBase]);

  if (loading) return (
    <div className="flex items-center justify-center h-32 text-sm text-gray-400">
      Chargement…
    </div>
  );

  if (!data) return null;

  const inactive = data.totalStudents - data.activeThisWeek;

  return (
    <div className="p-4 space-y-5">
      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: "Actifs cette semaine", value: `${data.activeThisWeek}/${data.totalStudents}`,
            color: data.activeThisWeek === data.totalStudents ? "text-green-600" :
                   data.activeThisWeek > data.totalStudents * 0.5 ? "text-amber-600" : "text-red-500" },
          { label: "Sessions cette semaine", value: data.totalSessionsThisWeek, color: "text-gray-800" },
          { label: "Sessions / élève actif", value: data.avgSessionsPerActiveStudent, color: "text-gray-800" },
          { label: "Taux de complétion moy.", value: `${data.avgCompletionRate}%`,
            color: data.avgCompletionRate >= 70 ? "text-green-600" :
                   data.avgCompletionRate >= 40 ? "text-amber-600" : "text-red-500" },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-gray-50 rounded-xl px-3 py-3">
            <p className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</p>
            <p className="text-xs text-gray-500 mt-0.5 leading-tight">{kpi.label}</p>
          </div>
        ))}
      </div>

      {/* Inactive student warning */}
      {inactive > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
          <p className="text-xs font-semibold text-amber-700">
            {inactive} élève{inactive > 1 ? "s" : ""} sans activité cette semaine
          </p>
          <p className="text-xs text-amber-600 mt-0.5">
            Vérifiez s'ils ont accès à la plateforme et si des problèmes techniques persistent.
          </p>
        </div>
      )}

      {/* Per-student breakdown */}
      <div>
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
          Détail par élève · 7 derniers jours
        </p>
        <div className="space-y-1.5">
          {data.totalStudents > 0 && data.rows.length === 0 && (
            <p className="text-sm text-gray-400 py-4 text-center">
              Aucune session cette semaine.
            </p>
          )}
          {/* Active students */}
          {data.rows
            .sort((a, b) => b.sessionsCount - a.sessionsCount)
            .map((row) => (
              <div
                key={row.studentId}
                className="flex items-center gap-3 px-3 py-2 rounded-lg bg-white border border-gray-100"
              >
                <div className="w-7 h-7 rounded-full bg-green-100 flex items-center justify-center text-xs font-bold text-green-700 shrink-0">
                  {row.studentName.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">
                    {row.studentName}
                    {row.gender && (
                      <span className="text-xs text-gray-400 font-normal ml-1">
                        ({row.gender})
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-gray-400">
                    {row.totalMinutes} min · {row.avgTurns} échanges/session
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`text-sm font-bold ${
                    row.sessionsCount >= 3 ? "text-green-600" :
                    row.sessionsCount >= 1 ? "text-amber-600" : "text-red-400"
                  }`}>
                    {row.sessionsCount}×
                  </p>
                  <p className={`text-xs ${
                    row.completionRate >= 70 ? "text-green-500" :
                    row.completionRate >= 40 ? "text-amber-500" : "text-red-400"
                  }`}>
                    {row.completionRate}%
                  </p>
                </div>
              </div>
            ))}
          {/* Inactive students — shown as greyed rows */}
          {/* These are students with no session this week.
              Requires cross-referencing all studentIds vs rows.
              Fetch all students from /api/teachers/:id/students
              and subtract active ones. */}
        </div>
      </div>

      <p className="text-xs text-gray-400 text-center">
        Données des 7 derniers jours · Mise à jour à chaque chargement
      </p>
    </div>
  );
}
```

### Add "Activité" tab to `TeacherWorkspace.tsx`

```typescript
// Add to Tab type:
type Tab = "plan" | "heatmap" | "flagged" | "grading" | "activite";

// Add to TAB_CONFIG:
{ id: "activite", label: "Activité" },

// Add panel:
{tab === "activite" && (
  <div className="h-full overflow-y-auto">
    <ActivitySummary teacherId={teacherId} apiBase={apiBase} />
  </div>
)}
```

---

## COMPLETE VERIFICATION CHECKLIST

**Enhancement 1 — Session count:**
- [ ] Heatmap cells show score + ×N session count
- [ ] Score 15 ×1 → different interpretation from score 15 ×8 — test with DB data
- [ ] Zero sessions shows "—" not "×0"

**Enhancement 2 — Class average vs individual:**
- [ ] Tapping a leçon row with data expands individual scores
- [ ] Individual scores color-coded independently (not just relative to class avg)
- [ ] Second tap collapses — no double-fetch

**Enhancement 3 — Gender disaggregation:**
- [ ] "Par genre" toggle renders two pills per leçon when data exists
- [ ] Warning note appears for students missing gender data
- [ ] Toggle off restores single-score view exactly

**Enhancement 4 — Student session history:**
- [ ] Student list shows all students linked via teacher_students
- [ ] Inactive students (0 sessions this week) show in red
- [ ] Tapping student expands recent 20 sessions
- [ ] Flagged sessions shown in red with reason
- [ ] Flagged section only renders if flagged.length > 0

**Enhancement 5 — Class-initiated assessment:**
- [ ] "Créer une évaluation" button visible in Corriger tab
- [ ] Flow: type → competence → generates → preview with all questions shown
- [ ] Assessment appears in GET /api/assessments/available for students at same school
- [ ] Student sees it in SubjectView under "Évaluations assignées"
- [ ] After student completes → response appears in Corriger tab

**Enhancement 6 — Activity summary:**
- [ ] "Activité" tab visible in tab bar
- [ ] 4 KPI cards load correctly (actifs, sessions, sessions/actif, complétion)
- [ ] Inactive student warning renders when inactive > 0
- [ ] Per-student rows sorted by sessions count descending
- [ ] Completion rate = ended sessions / total sessions × 100

**TypeScript:**
```
pnpm --filter @workspace/api-server tsc --noEmit  → 0 errors
pnpm --filter @workspace/web-app tsc --noEmit    → 0 errors
```

---

*Edukaci Teacher Workspace Enhancement Specs v1.0*
*March 2026 — all six recommendations from teacher workspace audit*
*Railway EU (Belgium / GCP eu-west) — ARTCI Loi n°2013-450 compliant*
