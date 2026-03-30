# Edukaci — Teacher Workspace Sprint: E4 + E5 + E6
## Version: v1.0 | March 2026
## Scope: Activity tab, Class assessment flow, Student session history,
##        classAssessments table, gender edit, copy-link empty states

---

## CONTEXT FOR THE AGENT

All six backend stages and the student dashboard are complete and committed.
This sprint adds three teacher workspace enhancements in one pass:

- **E6**: Activity summary tab — weekly session stats per student
- **E4**: Student session history in Alertes tab (shares E6 endpoints)
- **E5**: Class-initiated assessment flow with `classAssessments` table

The shared backend is built first. All frontend components consume it.
Gender edit for seeded pilot students is a prerequisite for E3 (deferred)
and is included here as a minimal standalone endpoint + UI.

**Key design decisions already made:**
- Pilot enrollment is seed-data only — no enrollment UI in this sprint
- Student URLs follow `/student/:studentId` — no auth layer yet
- "Push" assessments use a `classAssessments` junction table, not push notifications
- Students fetch assigned assessments on dashboard load via `GET /api/assessments/available`

---

## EXECUTION ORDER

1. Schema migration: `classAssessments` table + gender-edit endpoint (Part 1)
2. OpenAPI additions + codegen (Part 2)
3. Shared backend endpoints: students list, session history, activity summary (Part 3)
4. Class assessment endpoints: assign + available (Part 4)
5. Gender edit endpoint (Part 5)
6. Frontend: ActivitySummary component + new tab (Part 6)
7. Frontend: StudentActivityPanel with copy-link + empty states (Part 7)
8. Frontend: TeacherAssessmentCreator wired to classAssessments (Part 8)
9. Frontend: Student dashboard shows assigned assessments (Part 9)
10. Verification checklist (Part 10)

---

## PART 1 — SCHEMA MIGRATION

### 1A. Create `lib/db/src/schema/classAssessments.ts`

```typescript
import { pgTable, uuid, text, timestamp } from "drizzle-orm/pg-core";
import { teachers } from "./users";
import { assessments } from "./assessments";

// Junction table: teacher assigns an assessment to a class.
// Students in that class fetch it via GET /api/assessments/available.
// Simple and auditable — no push notifications required.
export const classAssessments = pgTable("class_assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  teacherId: uuid("teacher_id").references(() => teachers.id).notNull(),
  assessmentId: uuid("assessment_id").references(() => assessments.id).notNull(),
  // className matches teacher.classAssignments values e.g. "3ème A"
  className: text("class_name").notNull(),
  // competenceId denormalized here for fast student-side filtering
  competenceId: text("competence_id"),
  subject: text("subject").notNull(),
  assignedAt: timestamp("assigned_at").defaultNow().notNull(),
});
```

### 1B. Update `lib/db/src/schema/index.ts` barrel

Add:
```typescript
export * from "./classAssessments";
```

### 1C. Create `scripts/src/migrate-sprint-e456.ts`

No data migration needed — schema addition only.
```typescript
import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
// Just push — this file documents the migration intent.
pool.end().then(() => console.log("✅ Sprint E4/E5/E6 migration: schema push only."));
```

Run:
```
pnpm --filter @workspace/db run push
```

---

## PART 2 — OPENAPI ADDITIONS

APPEND to `lib/api-spec/openapi.yaml`. Do not replace the file.

### New paths:

```yaml
  /teachers/{id}/students:
    get:
      operationId: getTeacherStudents
      tags: [teachers-workspace]
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
            format: uuid
      responses:
        "200":
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/StudentSummary"

  /teachers/{teacherId}/students/{studentId}/sessions:
    get:
      operationId: getStudentSessions
      tags: [teachers-workspace]
      parameters:
        - name: teacherId
          in: path
          required: true
          schema:
            type: string
            format: uuid
        - name: studentId
          in: path
          required: true
          schema:
            type: string
            format: uuid
      responses:
        "200":
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/StudentSessionRow"
        "403":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /teachers/{id}/activity-summary:
    get:
      operationId: getTeacherActivitySummary
      tags: [teachers-workspace]
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
            format: uuid
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ActivitySummary"

  /teachers/{id}/create-class-assessment:
    post:
      operationId: createClassAssessment
      tags: [teachers-workspace]
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
            format: uuid
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/CreateClassAssessmentRequest"
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ClassAssessmentCreated"
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /teachers/{id}/students/{studentId}/gender:
    patch:
      operationId: updateStudentGender
      tags: [teachers-workspace]
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
            format: uuid
        - name: studentId
          in: path
          required: true
          schema:
            type: string
            format: uuid
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                gender:
                  type: string
                  enum: ["F", "M"]
                  nullable: true
              required: [gender]
      responses:
        "200":
          content:
            application/json:
              schema:
                type: object
                properties:
                  studentId:
                    type: string
                    format: uuid
                  gender:
                    type: string
                    nullable: true
                required: [studentId, gender]
        "403":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /assessments/available:
    get:
      operationId: getAvailableAssessments
      tags: [assessments]
      parameters:
        - name: studentId
          in: query
          required: true
          schema:
            type: string
            format: uuid
        - name: subject
          in: query
          required: false
          schema:
            type: string
      responses:
        "200":
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: "#/components/schemas/AssignedAssessment"
```

### New schemas:

```yaml
    StudentSummary:
      type: object
      properties:
        studentId:
          type: string
          format: uuid
        studentName:
          type: string
        gender:
          type: string
          nullable: true
        className:
          type: string
        studentUrl:
          type: string
          description: Direct URL for this student's dashboard — for teacher to share
        sessionsThisWeek:
          type: integer
        lastSessionAt:
          type: string
          format: date-time
          nullable: true
      required: [studentId, studentName, className, studentUrl, sessionsThisWeek]

    StudentSessionRow:
      type: object
      properties:
        sessionId:
          type: string
          format: uuid
        mode:
          type: string
        leconId:
          type: string
          nullable: true
        leconTitre:
          type: string
          nullable: true
        tpFicheId:
          type: string
          nullable: true
        tpTitre:
          type: string
          nullable: true
        startedAt:
          type: string
          format: date-time
          nullable: true
        durationMinutes:
          type: integer
          nullable: true
        turnsCount:
          type: integer
        flaggedForTeacher:
          type: boolean
        flagReason:
          type: string
          nullable: true
      required: [sessionId, mode, turnsCount, flaggedForTeacher]

    ActivityRow:
      type: object
      properties:
        studentId:
          type: string
          format: uuid
        studentName:
          type: string
        gender:
          type: string
          nullable: true
        sessionsCount:
          type: integer
        totalMinutes:
          type: integer
        avgTurns:
          type: integer
        completionRate:
          type: integer
          description: Percentage 0-100
      required: [studentId, studentName, sessionsCount, totalMinutes,
                 avgTurns, completionRate]

    ActivitySummary:
      type: object
      properties:
        totalStudents:
          type: integer
        activeThisWeek:
          type: integer
        inactiveThisWeek:
          type: integer
        totalSessionsThisWeek:
          type: integer
        avgSessionsPerActiveStudent:
          type: number
        avgCompletionRate:
          type: integer
        activeRows:
          type: array
          items:
            $ref: "#/components/schemas/ActivityRow"
        inactiveStudents:
          type: array
          items:
            $ref: "#/components/schemas/StudentSummary"
      required: [totalStudents, activeThisWeek, inactiveThisWeek,
                 totalSessionsThisWeek, avgSessionsPerActiveStudent,
                 avgCompletionRate, activeRows, inactiveStudents]

    CreateClassAssessmentRequest:
      type: object
      properties:
        competenceId:
          type: string
        assessmentType:
          type: string
          enum: [formative, pre_pilot, post_pilot]
        questionCount:
          type: integer
          minimum: 3
          maximum: 10
          default: 5
      required: [competenceId, assessmentType]

    ClassAssessmentCreated:
      type: object
      properties:
        classAssessmentId:
          type: string
          format: uuid
        assessmentId:
          type: string
          format: uuid
        questionCount:
          type: integer
        totalPoints:
          type: integer
        questions:
          type: array
          items:
            $ref: "#/components/schemas/AssessmentQuestion"
        markdownText:
          type: string
      required: [classAssessmentId, assessmentId, questionCount,
                 totalPoints, questions, markdownText]

    AssignedAssessment:
      type: object
      properties:
        classAssessmentId:
          type: string
          format: uuid
        assessmentId:
          type: string
          format: uuid
        subject:
          type: string
        competenceId:
          type: string
          nullable: true
        assessmentType:
          type: string
        className:
          type: string
        assignedAt:
          type: string
          format: date-time
      required: [classAssessmentId, assessmentId, subject,
                 assessmentType, className, assignedAt]
```

Run codegen:
```
pnpm --filter @workspace/api-spec run codegen
```

---

## PART 3 — SHARED BACKEND ENDPOINTS

Add to `artifacts/api-server/src/routes/teachersWorkspace.ts`.

Add to the top imports:
```typescript
import { classAssessments } from "@workspace/db/schema";
```

### 3A. GET /api/teachers/:id/students

```typescript
router.get("/:id/students", async (req, res) => {
  const { id } = req.params;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: "Teacher not found" }); return; }

  const appUrl = process.env.APP_URL ?? "";

  const rows = await db
    .select({
      studentId: students.id,
      studentName: students.fullName,
      gender: students.gender,
      className: teacherStudents.className,
    })
    .from(teacherStudents)
    .innerJoin(students, eq(teacherStudents.studentId, students.id))
    .where(eq(teacherStudents.teacherId, id))
    .orderBy(students.fullName);

  if (rows.length === 0) { res.json([]); return; }

  const studentIds = rows.map((r) => r.studentId);

  // Session counts this week
  const weekCounts = await db
    .select({
      studentId: sessions.studentId,
      sessionsCount: count(),
    })
    .from(sessions)
    .where(
      and(
        inArray(sessions.studentId, studentIds),
        sql`${sessions.startedAt} > NOW() - INTERVAL '7 days'`
      )
    )
    .groupBy(sessions.studentId);

  const weekMap = new Map(weekCounts.map((w) => [w.studentId, Number(w.sessionsCount)]));

  // Last session per student
  const lastSessions = await db
    .select({
      studentId: sessions.studentId,
      lastAt: sql<Date>`MAX(${sessions.startedAt})`,
    })
    .from(sessions)
    .where(inArray(sessions.studentId, studentIds))
    .groupBy(sessions.studentId);

  const lastMap = new Map(lastSessions.map((l) => [l.studentId, l.lastAt]));

  res.json(rows.map((r) => ({
    studentId: r.studentId,
    studentName: r.studentName,
    gender: r.gender ?? null,
    className: r.className,
    studentUrl: `${appUrl}/student/${r.studentId}`,
    sessionsThisWeek: weekMap.get(r.studentId) ?? 0,
    lastSessionAt: lastMap.get(r.studentId)?.toISOString() ?? null,
  })));
});
```

### 3B. GET /api/teachers/:teacherId/students/:studentId/sessions

```typescript
router.get("/:teacherId/students/:studentId/sessions", async (req, res) => {
  const { teacherId, studentId } = req.params;

  // Verify student belongs to this teacher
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
      conversationLength: sql<number>`jsonb_array_length(${sessions.conversationHistory})`,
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
    durationMinutes:
      s.startedAt && s.endedAt
        ? Math.round((s.endedAt.getTime() - s.startedAt.getTime()) / 60000)
        : null,
    // Each exchange = 1 user turn + 1 assistant turn — divide array length by 2
    turnsCount: Math.floor(Number(s.conversationLength) / 2),
    flaggedForTeacher: s.flaggedForTeacher ?? false,
    flagReason: s.flagReason ?? null,
  })));
});
```

### 3C. GET /api/teachers/:id/activity-summary

```typescript
router.get("/:id/activity-summary", async (req, res) => {
  const { id } = req.params;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: "Teacher not found" }); return; }

  const appUrl = process.env.APP_URL ?? "";

  const links = await db
    .select({ studentId: teacherStudents.studentId })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  const studentIds = links.map((l) => l.studentId);

  if (studentIds.length === 0) {
    res.json({
      totalStudents: 0,
      activeThisWeek: 0,
      inactiveThisWeek: 0,
      totalSessionsThisWeek: 0,
      avgSessionsPerActiveStudent: 0,
      avgCompletionRate: 0,
      activeRows: [],
      inactiveStudents: [],
    });
    return;
  }

  // Per-student activity stats for the last 7 days
  const weekStats = await db.execute(sql`
    SELECT
      s.student_id,
      st.full_name        AS student_name,
      st.gender,
      COUNT(*)            AS sessions_count,
      SUM(
        CASE WHEN s.ended_at IS NOT NULL
        THEN EXTRACT(EPOCH FROM (s.ended_at - s.started_at)) / 60
        ELSE 0 END
      )                                       AS total_minutes,
      COALESCE(
        AVG(jsonb_array_length(s.conversation_history) / 2.0),
        0
      )                                       AS avg_turns,
      ROUND(
        100.0 * SUM(CASE WHEN s.ended_at IS NOT NULL THEN 1 ELSE 0 END)
        / NULLIF(COUNT(*), 0)
      )                                       AS completion_rate
    FROM sessions s
    INNER JOIN students st ON st.id = s.student_id
    WHERE s.student_id = ANY(ARRAY[${sql.join(
      studentIds.map((sid) => sql`${sid}::uuid`),
      sql`, `
    )}])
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

  const activeRows = (weekStats.rows as WeekRow[]).map((r) => ({
    studentId: r.student_id,
    studentName: r.student_name,
    gender: r.gender ?? null,
    sessionsCount: Number(r.sessions_count),
    totalMinutes: Math.round(Number(r.total_minutes)),
    avgTurns: Math.round(Number(r.avg_turns)),
    completionRate: Math.round(Number(r.completion_rate) || 0),
  }));

  const activeIds = new Set(activeRows.map((r) => r.studentId));

  // Inactive students: in teacher's class but no session this week
  const allStudentRows = await db
    .select({
      studentId: students.id,
      studentName: students.fullName,
      gender: students.gender,
      className: teacherStudents.className,
    })
    .from(teacherStudents)
    .innerJoin(students, eq(teacherStudents.studentId, students.id))
    .where(eq(teacherStudents.teacherId, id));

  const inactiveStudents = allStudentRows
    .filter((s) => !activeIds.has(s.studentId))
    .map((s) => ({
      studentId: s.studentId,
      studentName: s.studentName,
      gender: s.gender ?? null,
      className: s.className,
      studentUrl: `${appUrl}/student/${s.studentId}`,
      sessionsThisWeek: 0,
      lastSessionAt: null,
    }));

  const totalSessions = activeRows.reduce((sum, r) => sum + r.sessionsCount, 0);
  const activeCount = activeRows.length;

  res.json({
    totalStudents: studentIds.length,
    activeThisWeek: activeCount,
    inactiveThisWeek: inactiveStudents.length,
    totalSessionsThisWeek: totalSessions,
    avgSessionsPerActiveStudent:
      activeCount > 0
        ? Math.round((totalSessions / activeCount) * 10) / 10
        : 0,
    avgCompletionRate:
      activeCount > 0
        ? Math.round(
            activeRows.reduce((s, r) => s + r.completionRate, 0) / activeCount
          )
        : 0,
    activeRows: activeRows.sort((a, b) => b.sessionsCount - a.sessionsCount),
    inactiveStudents,
  });
});
```

---

## PART 4 — CLASS ASSESSMENT ENDPOINTS

### 4A. POST /api/teachers/:id/create-class-assessment

Add to `teachersWorkspace.ts`:

```typescript
router.post("/:id/create-class-assessment", async (req, res) => {
  const { id } = req.params;
  const { competenceId, assessmentType, questionCount = 5 } = req.body as {
    competenceId: string;
    assessmentType: "formative" | "pre_pilot" | "post_pilot";
    questionCount?: number;
  };

  if (!competenceId || !assessmentType) {
    res.status(400).json({ error: "competenceId and assessmentType required" });
    return;
  }

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: "Teacher not found" }); return; }

  const [competence] = await db
    .select()
    .from(competences)
    .where(eq(competences.id, competenceId));

  if (!competence) { res.status(404).json({ error: "Competence not found" }); return; }

  // Generate questions — call internal generate logic
  // Import and reuse the generation function from assessments.ts.
  // If the generate logic is not yet extracted into a shared function,
  // call the endpoint internally via fetch as a temporary measure:
  const generated = await fetch(`${process.env.APP_URL}/api/assessments/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      competenceId,
      type: assessmentType === "formative" ? "formative" : "bepc",
      questionCount,
    }),
  }).then((r) => r.json());

  if (!generated.questions || generated.questions.length === 0) {
    res.status(502).json({ error: "Échec de la génération des questions." });
    return;
  }

  // Persist assessment
  const [assessment] = await db
    .insert(assessments)
    .values({
      type: assessmentType,
      subject: competence.subject,
      competenceId,
      createdByTeacherId: id,
      className: teacher.classAssignments[0] ?? "3ème",
      markdownText: generated.markdownText ?? null,
    })
    .returning();

  // Persist questions
  await db.insert(assessmentQuestions).values(
    generated.questions.map((q: Record<string, unknown>, i: number) => ({
      assessmentId: assessment.id,
      orderIndex: i,
      questionJson: q,
    }))
  );

  // Create classAssessment record — this is what students query
  const [classAssessment] = await db
    .insert(classAssessments)
    .values({
      teacherId: id,
      assessmentId: assessment.id,
      className: teacher.classAssignments[0] ?? "3ème",
      competenceId,
      subject: competence.subject,
    })
    .returning();

  const totalPoints = generated.questions.reduce(
    (sum: number, q: Record<string, unknown>) =>
      sum + (typeof q.maxScore === "number" ? q.maxScore : 0),
    0
  );

  res.json({
    classAssessmentId: classAssessment.id,
    assessmentId: assessment.id,
    questionCount: generated.questions.length,
    totalPoints,
    questions: generated.questions,
    markdownText: generated.markdownText ?? "",
  });
});
```

### 4B. GET /api/assessments/available

Add to `artifacts/api-server/src/routes/assessments.ts`:

```typescript
// Import at top of file:
// import { classAssessments } from "@workspace/db/schema";
// (add to existing imports)

router.get("/available", async (req, res) => {
  const { studentId, subject } = req.query as {
    studentId: string;
    subject?: string;
  };

  if (!studentId) {
    res.status(400).json({ error: "studentId required" });
    return;
  }

  // Get student's class assignments via teacher_students
  const studentLinks = await db
    .select({
      className: teacherStudents.className,
      teacherId: teacherStudents.teacherId,
    })
    .from(teacherStudents)
    .where(eq(teacherStudents.studentId, studentId));

  if (studentLinks.length === 0) {
    res.json([]);
    return;
  }

  const classNames = studentLinks.map((l) => l.className);

  // Find class assessments for this student's classes
  // that the student has not yet responded to
  const assigned = await db
    .select({
      classAssessmentId: classAssessments.id,
      assessmentId: classAssessments.assessmentId,
      subject: classAssessments.subject,
      competenceId: classAssessments.competenceId,
      className: classAssessments.className,
      assignedAt: classAssessments.assignedAt,
      type: assessments.type,
    })
    .from(classAssessments)
    .innerJoin(assessments, eq(classAssessments.assessmentId, assessments.id))
    .where(
      and(
        inArray(classAssessments.className, classNames),
        subject ? eq(classAssessments.subject, subject) : undefined,
        // Exclude assessments the student has already responded to
        sql`${classAssessments.assessmentId} NOT IN (
          SELECT DISTINCT assessment_id
          FROM assessment_responses
          WHERE student_id = ${studentId}
        )`
      )
    )
    .orderBy(sql`${classAssessments.assignedAt} desc`)
    .limit(10);

  res.json(assigned.map((a) => ({
    classAssessmentId: a.classAssessmentId,
    assessmentId: a.assessmentId,
    subject: a.subject,
    competenceId: a.competenceId ?? null,
    assessmentType: a.type,
    className: a.className,
    assignedAt: a.assignedAt?.toISOString() ?? null,
  })));
});
```

---

## PART 5 — GENDER EDIT ENDPOINT

Add to `teachersWorkspace.ts`:

```typescript
router.patch("/:teacherId/students/:studentId/gender", async (req, res) => {
  const { teacherId, studentId } = req.params;
  const { gender } = req.body as { gender: "F" | "M" | null };

  // Verify the student is in this teacher's class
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

  await db
    .update(students)
    .set({ gender: gender ?? null })
    .where(eq(students.id, studentId));

  res.json({ studentId, gender: gender ?? null });
});
```

---

## PART 6 — ACTIVITYSUMMARY COMPONENT + NEW TAB

Create `[frontend]/src/components/TeacherWorkspace/ActivitySummary.tsx`:

```tsx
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

interface InactiveStudent {
  studentId: string;
  studentName: string;
  gender: string | null;
  className: string;
  studentUrl: string;
}

interface Summary {
  totalStudents: number;
  activeThisWeek: number;
  inactiveThisWeek: number;
  totalSessionsThisWeek: number;
  avgSessionsPerActiveStudent: number;
  avgCompletionRate: number;
  activeRows: ActivityRow[];
  inactiveStudents: InactiveStudent[];
}

interface Props {
  teacherId: string;
  apiBase?: string;
}

function copyToClipboard(text: string, setCopied: (v: boolean) => void) {
  navigator.clipboard.writeText(text)
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })
    .catch(() => {});
}

export function ActivitySummary({ teacherId, apiBase = "/api" }: Props) {
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${apiBase}/teachers/${teacherId}/activity-summary`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [teacherId, apiBase]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-gray-400">
        Chargement…
      </div>
    );
  }

  // Empty state — no students enrolled yet
  if (!data || data.totalStudents === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
        <p className="text-2xl">👥</p>
        <p className="text-sm font-semibold text-gray-700">
          Aucun élève dans vos classes
        </p>
        <p className="text-xs text-gray-400 leading-relaxed max-w-xs">
          Les élèves apparaîtront ici une fois inscrits dans votre classe.
          Pendant le pilote, les inscriptions sont gérées par l'équipe Edukaci.
        </p>
      </div>
    );
  }

  // Students exist but no sessions yet
  if (data.totalStudents > 0 && data.activeThisWeek === 0) {
    return (
      <div className="p-4 space-y-4">
        <div className="flex flex-col items-center gap-3 px-4 py-8 text-center bg-amber-50 border border-amber-100 rounded-xl">
          <p className="text-2xl">⏳</p>
          <p className="text-sm font-semibold text-amber-800">
            Aucune session cette semaine
          </p>
          <p className="text-xs text-amber-700 leading-relaxed">
            Partagez les liens ci-dessous avec vos élèves pour qu'ils puissent commencer.
          </p>
        </div>

        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
          Liens élèves à partager
        </p>
        <div className="space-y-2">
          {data.inactiveStudents.map((s) => (
            <div key={s.studentId}
              className="flex items-center gap-3 px-3 py-2.5 bg-white border border-gray-100 rounded-xl"
            >
              <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-500 shrink-0">
                {s.studentName.charAt(0)}
              </div>
              <span className="text-sm text-gray-700 flex-1 truncate">
                {s.studentName}
              </span>
              <button
                onClick={() => copyToClipboard(s.studentUrl, (v) => {
                  if (v) setCopiedId(s.studentId);
                  else setCopiedId(null);
                })}
                className={`shrink-0 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors ${
                  copiedId === s.studentId
                    ? "bg-green-50 border-green-200 text-green-600"
                    : "border-gray-200 text-gray-500 hover:border-gray-300"
                }`}
              >
                {copiedId === s.studentId ? "Copié ✓" : "Copier lien"}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Normal state — sessions exist
  return (
    <div className="p-4 space-y-5">
      {/* KPI grid */}
      <div className="grid grid-cols-2 gap-3">
        {[
          {
            label: "Actifs cette semaine",
            value: `${data.activeThisWeek}/${data.totalStudents}`,
            color: data.activeThisWeek === data.totalStudents
              ? "text-green-600"
              : data.activeThisWeek >= data.totalStudents * 0.5
              ? "text-amber-600"
              : "text-red-500",
          },
          {
            label: "Sessions cette semaine",
            value: data.totalSessionsThisWeek,
            color: "text-gray-800",
          },
          {
            label: "Sessions / élève actif",
            value: data.avgSessionsPerActiveStudent,
            color: "text-gray-800",
          },
          {
            label: "Taux de complétion",
            value: `${data.avgCompletionRate}%`,
            color: data.avgCompletionRate >= 70
              ? "text-green-600"
              : data.avgCompletionRate >= 40
              ? "text-amber-600"
              : "text-red-500",
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-gray-50 rounded-xl px-3 py-3">
            <p className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</p>
            <p className="text-xs text-gray-500 mt-0.5 leading-tight">{kpi.label}</p>
          </div>
        ))}
      </div>

      {/* Inactive student warning with copy links */}
      {data.inactiveThisWeek > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
          <p className="text-xs font-semibold text-amber-800">
            {data.inactiveThisWeek} élève{data.inactiveThisWeek > 1 ? "s" : ""} sans
            session cette semaine — partagez leur lien :
          </p>
          {data.inactiveStudents.map((s) => (
            <div key={s.studentId} className="flex items-center gap-2">
              <span className="text-xs text-amber-700 flex-1 truncate">
                {s.studentName}
              </span>
              <button
                onClick={() => copyToClipboard(s.studentUrl, (v) => {
                  if (v) setCopiedId(s.studentId);
                  else setCopiedId(null);
                })}
                className={`text-xs font-semibold px-2 py-1 rounded-lg border shrink-0 ${
                  copiedId === s.studentId
                    ? "bg-green-50 border-green-200 text-green-600"
                    : "border-amber-300 text-amber-700"
                }`}
              >
                {copiedId === s.studentId ? "Copié ✓" : "Lien"}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Active student rows */}
      <div>
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
          Activité par élève
        </p>
        <div className="space-y-2">
          {data.activeRows.map((row) => (
            <div key={row.studentId}
              className="flex items-center gap-3 px-3 py-2.5 bg-white border border-gray-100 rounded-xl"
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
        </div>
      </div>
    </div>
  );
}
```

### Update `TeacherWorkspace.tsx` — add Activité tab

```typescript
// Add to Tab type:
type Tab = "plan" | "heatmap" | "flagged" | "grading" | "activite";

// Add to TAB_CONFIG (after grading):
{ id: "activite", label: "Activité" },

// Add panel:
{tab === "activite" && (
  <div className="h-full overflow-y-auto">
    <ActivitySummary teacherId={teacherId} apiBase={apiBase} />
  </div>
)}

// Add import:
import { ActivitySummary } from "./ActivitySummary";
```

---

## PART 7 — STUDENT ACTIVITY PANEL WITH COPY-LINK

Create `[frontend]/src/components/TeacherWorkspace/StudentActivityPanel.tsx`:

```tsx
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
        setSessionsByStudent((prev) => ({
          ...prev,
          [studentId]: Array.isArray(data) ? data : [],
        }));
      } catch {
        setSessionsByStudent((prev) => ({ ...prev, [studentId]: [] }));
      } finally {
        setLoadingId(null);
      }
    }
  };

  const copyLink = (studentId: string, url: string) => {
    navigator.clipboard.writeText(url)
      .then(() => {
        setCopiedId(studentId);
        setTimeout(() => setCopiedId(null), 2000);
      })
      .catch(() => {});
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
      <div className="flex items-center justify-center h-24 text-sm text-gray-400">
        Chargement…
      </div>
    );
  }

  if (studentRows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 px-4 text-center">
        <p className="text-sm font-medium text-gray-600">Aucun élève inscrit</p>
        <p className="text-xs text-gray-400">
          Les inscriptions pilotes sont gérées par l'équipe Edukaci.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-gray-100">
      {studentRows.map((student) => {
        const isExpanded = expandedId === student.studentId;
        const sessions = sessionsByStudent[student.studentId] ?? [];

        return (
          <div key={student.studentId}>
            {/* Student row */}
            <div className="flex items-center gap-3 px-4 py-3">
              {/* Avatar */}
              <div className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center text-xs font-bold text-green-700 shrink-0">
                {student.studentName.charAt(0)}
              </div>

              {/* Name + class */}
              <button
                onClick={() => toggleExpand(student.studentId)}
                className="flex-1 min-w-0 text-left"
              >
                <p className="text-sm font-medium text-gray-800 truncate">
                  {student.studentName}
                </p>
                <p className="text-xs text-gray-400">{student.className}</p>
              </button>

              {/* Gender pill + edit */}
              <div className="flex items-center gap-1 shrink-0">
                {(["F", "M"] as const).map((g) => (
                  <button
                    key={g}
                    onClick={() => updateGender(
                      student.studentId,
                      student.gender === g ? null : g
                    )}
                    disabled={genderEditing === student.studentId}
                    className={`text-xs w-6 h-6 rounded-full font-semibold border transition-colors ${
                      student.gender === g
                        ? "bg-purple-100 border-purple-300 text-purple-700"
                        : "border-gray-200 text-gray-400"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>

              {/* Sessions this week */}
              <div className="text-right shrink-0 min-w-12">
                <p className={`text-xs font-bold ${
                  student.sessionsThisWeek >= 3 ? "text-green-600" :
                  student.sessionsThisWeek >= 1 ? "text-amber-600" :
                  "text-red-400"
                }`}>
                  {student.sessionsThisWeek}×
                </p>
                <p className="text-xs text-gray-400">
                  {timeAgo(student.lastSessionAt)}
                </p>
              </div>

              {/* Copy link */}
              <button
                onClick={() => copyLink(student.studentId, student.studentUrl)}
                className={`text-xs px-2 py-1 rounded-lg border shrink-0 ${
                  copiedId === student.studentId
                    ? "bg-green-50 border-green-200 text-green-600"
                    : "border-gray-200 text-gray-400"
                }`}
              >
                {copiedId === student.studentId ? "✓" : "🔗"}
              </button>

              {/* Expand toggle */}
              <button
                onClick={() => toggleExpand(student.studentId)}
                className={`text-gray-400 text-sm transition-transform shrink-0 ${
                  isExpanded ? "rotate-90" : ""
                }`}
              >
                ›
              </button>
            </div>

            {/* Session history */}
            {isExpanded && (
              <div className="bg-gray-50 px-4 py-3 border-t border-gray-100">
                {loadingId === student.studentId ? (
                  <p className="text-xs text-gray-400">Chargement…</p>
                ) : sessions.length === 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs text-gray-400">
                      Aucune session — partagez ce lien avec l'élève :
                    </p>
                    <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-3 py-2">
                      <p className="text-xs text-gray-600 flex-1 truncate font-mono">
                        {student.studentUrl}
                      </p>
                      <button
                        onClick={() => copyLink(student.studentId, student.studentUrl)}
                        className="text-xs font-semibold text-green-600 shrink-0"
                      >
                        {copiedId === student.studentId ? "Copié ✓" : "Copier"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-gray-500 mb-1">
                      20 dernières sessions
                    </p>
                    {sessions.map((s) => (
                      <div key={s.sessionId} className={`flex items-start gap-2 px-3 py-2 rounded-lg text-xs ${
                        s.flaggedForTeacher
                          ? "bg-red-50 border border-red-200"
                          : "bg-white border border-gray-100"
                      }`}>
                        <span className="text-base shrink-0 mt-0.5">
                          {s.mode === "tp_supervisor" ? "🧪" : "💬"}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-700 truncate">
                            {s.leconTitre ?? s.tpTitre ?? "Session"}
                          </p>
                          <p className="text-gray-400 mt-0.5">
                            {s.turnsCount} échange{s.turnsCount !== 1 ? "s" : ""}
                            {s.durationMinutes != null && ` · ${s.durationMinutes} min`}
                            {" · "}{timeAgo(s.startedAt)}
                          </p>
                          {s.flaggedForTeacher && s.flagReason && (
                            <p className="text-red-600 mt-1 font-medium">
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
```

### Update Alertes tab in `TeacherWorkspace.tsx`

```tsx
// Add import:
import { StudentActivityPanel } from "./StudentActivityPanel";

// Replace Alertes tab content:
{tab === "flagged" && (
  <div className="h-full overflow-y-auto">
    <div className="px-4 pt-4 pb-1">
      <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
        Élèves · activité & sessions
      </h3>
    </div>
    <StudentActivityPanel teacherId={teacherId} apiBase={apiBase} />

    {flagged.length > 0 && (
      <div className="border-t border-gray-100 mt-2">
        <div className="px-4 pt-3 pb-1">
          <h3 className="text-xs font-semibold text-red-500 uppercase tracking-wide">
            Sessions signalées
          </h3>
        </div>
        <FlaggedSessionsList sessions={flagged} />
      </div>
    )}
  </div>
)}
```

---

## PART 8 — TEACHERASSESSMENTCREATOR WIRED TO CLASSASSESSMENTS

Create `[frontend]/src/components/TeacherWorkspace/TeacherAssessmentCreator.tsx`
as specced in the enhancement spec (Part 8 of enhancements document),
with one change: the `generate` function calls
`POST /api/teachers/:id/create-class-assessment`
instead of the two-step generate → persist flow.
The endpoint returns `classAssessmentId` + `questions` + `markdownText`.

The component is unchanged from the spec except the API call and response shape:
```typescript
const res = await fetch(
  `${apiBase}/teachers/${teacherId}/create-class-assessment`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      competenceId,
      assessmentType,
      questionCount: assessmentType === "formative" ? 3 : 5,
    }),
  }
);
const data = await res.json();
// data shape: { classAssessmentId, assessmentId, questionCount, totalPoints, questions, markdownText }
setPreview(data);
```

Add the creator to the Corriger tab as specced in the enhancements document.

---

## PART 9 — STUDENT DASHBOARD: SHOW ASSIGNED ASSESSMENTS

In `[frontend]/src/components/StudentApp/SubjectView.tsx`,
add the following to the `useEffect` that loads competences and TP fiches:

```typescript
// Add state:
const [assignedAssessments, setAssignedAssessments] = useState<Array<{
  classAssessmentId: string;
  assessmentId: string;
  subject: string;
  competenceId: string | null;
  assessmentType: string;
  className: string;
  assignedAt: string;
}>>([]);

// In useEffect, extend the Promise.all:
fetch(`${apiBase}/assessments/available?studentId=${studentId}&subject=${subject}`)
  .then((r) => r.json())
  .then((data) => setAssignedAssessments(Array.isArray(data) ? data : []))
  .catch(() => {});

// Render above the competence list (if assignedAssessments.length > 0):
```

```tsx
{assignedAssessments.length > 0 && (
  <div style={{ marginBottom: 20 }}>
    <p style={{
      fontSize: 11, fontWeight: 600, color: meta.color,
      textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8,
    }}>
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
```

---

## PART 10 — VERIFICATION CHECKLIST

**Schema:**
- [ ] `class_assessments` table exists with `teacher_id`, `assessment_id`, `class_name`, `subject`, `assigned_at`
- [ ] `pnpm --filter @workspace/db run push` completes without error

**Shared backend endpoints:**
```bash
# Students list
curl http://localhost:5000/api/teachers/<teacherUuid>/students
# Expected: array with studentUrl field on each row
# studentUrl format: http://localhost:5000/student/<studentUuid>

# Session history (use real studentId from above)
curl http://localhost:5000/api/teachers/<teacherUuid>/students/<studentUuid>/sessions
# Expected: array of sessions (empty is fine — pilot hasn't started)
# Verify 403 with a studentId NOT in the teacher's class

# Activity summary
curl http://localhost:5000/api/teachers/<teacherUuid>/activity-summary
# Expected: { totalStudents: 1+, activeThisWeek: 0, inactiveStudents: [...] }
# inactiveStudents must include studentUrl for each
```

**Class assessment flow:**
```bash
# Create class assessment
curl -X POST http://localhost:5000/api/teachers/<teacherUuid>/create-class-assessment \
  -H "Content-Type: application/json" \
  -d '{"competenceId":"CI-MATHS-3E-C01","assessmentType":"formative","questionCount":3}'
# Expected: { classAssessmentId, assessmentId, questionCount: 3, questions: [...] }

# Verify available for student
curl "http://localhost:5000/api/assessments/available?studentId=<studentUuid>&subject=MATHS"
# Expected: array including the newly created assessment
# classAssessmentId present in response

# Complete assessment as student
curl -X POST http://localhost:5000/api/assessments/<assessmentId>/respond \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<uuid>","responses":[...]}'
# Expected: 200 with grading results

# Verify no longer available after completion
curl "http://localhost:5000/api/assessments/available?studentId=<studentUuid>"
# Expected: that assessment no longer in array
```

**Gender edit:**
```bash
curl -X PATCH http://localhost:5000/api/teachers/<teacherUuid>/students/<studentUuid>/gender \
  -H "Content-Type: application/json" \
  -d '{"gender":"F"}'
# Expected: { studentId, gender: "F" }

# Verify 403 with student not in teacher's class
```

**Frontend — Activity tab:**
- [ ] "Activité" tab visible in teacher workspace
- [ ] Empty state (no sessions): shows student list with copy-link buttons
- [ ] "Copier lien" button copies `APP_URL/student/:id` to clipboard
- [ ] Button shows "Copié ✓" for 2 seconds after click
- [ ] KPI grid renders when sessions exist (test with seeded session data)
- [ ] Inactive student warning includes individual copy-link buttons

**Frontend — Alertes tab (with StudentActivityPanel):**
- [ ] Student list renders with gender F/M toggle buttons per student
- [ ] Tapping F sets gender, tapping F again clears it (toggle behavior)
- [ ] Expand arrow shows/hides session history
- [ ] Session history shows empty state with copy-link when no sessions
- [ ] Copy-link button in session history shows full URL

**Frontend — Corriger tab (with TeacherAssessmentCreator):**
- [ ] "+ Créer une évaluation" toggle shows/hides creator
- [ ] Flow: type → competence → generates → preview with all questions
- [ ] Questions preview shows type badge (Choix multiple / Ouverte)
- [ ] Success message shows classAssessmentId confirmation
- [ ] Student sees assigned assessment in SubjectView under correct subject

**Frontend — Student dashboard:**
- [ ] After teacher creates assessment, student's SubjectView shows it
- [ ] Assessment card styled with subject accent color
- [ ] After student completes it, card disappears from list (not available again)

**TypeScript:**
```
pnpm --filter @workspace/api-server tsc --noEmit  → 0 errors
pnpm --filter @workspace/web-app tsc --noEmit    → 0 errors
```

**Commit when all checks pass:**
```
feat: E4+E5+E6 — activity tab, student session history, class assessment flow,
      copy-link empty states, gender edit, assigned assessments on student dashboard
```

---

## DESIGN DECISIONS

**Copy-link is the pilot's onboarding mechanism.** Without auth, the teacher's
job during the first week is to get the right URL to each student. The copy-link
button in every empty state removes every friction point from that process. It
must be in every zero-state view, not just one.

**Gender edit is a toggle, not a form field.** Two buttons (F / M) per student
row. Tapping the active one clears it (sets null). This is faster than a
dropdown and requires no modal. The teacher can set all 30 students' genders
in under 2 minutes working down the list.

**`classAssessments` makes the push mechanism explicit and auditable.** The
student-side query is `WHERE class_name IN (student's classes) AND not yet
responded`. The teacher-side query is `WHERE teacher_id = :id`. Clean
separation, no magical joining on school IDs.

**Available assessments disappear after completion.** The `NOT IN
(assessment_responses)` clause in the available endpoint ensures a student
only sees each assessment once. This prevents re-taking the pre-pilot baseline,
which would corrupt the impact delta.

---

*Edukaci Sprint E4+E5+E6 Prompt v1.0*
*March 2026 — Teacher workspace enhancements, student dashboard integration*
*Railway EU (Belgium / GCP eu-west) — ARTCI Loi n°2013-450 compliant*
