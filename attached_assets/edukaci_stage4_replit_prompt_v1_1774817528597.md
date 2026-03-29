# Edukaci — Stage 4 Replit Agent Prompt
## Version: v1.0 | March 2026
## Stage: Teacher Workspace

---

## CONTEXT FOR THE AGENT

Stages 1–3 are complete and committed. The monorepo has:
- Full curriculum DB (competences, leçons, TP fiches, hint banks)
- Claude tutor engine with Socratic constraint and session persistence
- VirtualLab component with PhET and custom SVT sims
- `/api/teachers/:id/dashboard-data` endpoint already live from Stage 1

Stage 4 builds the teacher workspace in three components, in priority order:
1. **APC lesson plan generator** — Claude-powered, 3-tap flow, French output
2. **Class mastery heatmap** — aggregate mastery scores per competence/leçon
3. **Flagged sessions view** — students flagged via the Stage 2 tool

Do not start component 2 until component 1 is committed and working.
Do not start component 3 until component 2 is committed and working.

---

## EXECUTION ORDER

1. OpenAPI additions + codegen (Part 1)
2. New API routes: lesson plan + heatmap + flagged (Part 2)
3. TeacherWorkspace React components (Part 3)
4. Wire into app routing (Part 4)
5. Verification checklist (Part 5)

---

## PART 1 — OPENAPI ADDITIONS

APPEND to `lib/api-spec/openapi.yaml`. Do not replace the file.

### New tag:
```yaml
  - name: teachers-workspace
```

### New paths:

```yaml
  /teachers/{id}/lesson-plan:
    post:
      operationId: generateLessonPlan
      tags: [teachers-workspace]
      description: >
        Generates an APC-format lesson plan for the specified leçon.
        Streams the response as Server-Sent Events (same format as tutor/message).
        Updates teachers.last_prepared_lecon_id on call.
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
              $ref: "#/components/schemas/LessonPlanRequest"
      responses:
        "200":
          content:
            text/event-stream:
              schema:
                type: string
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /teachers/{id}/heatmap:
    get:
      operationId: getClassHeatmap
      tags: [teachers-workspace]
      description: >
        Returns aggregate mastery scores for all students in the teacher's
        classes, grouped by competence and leçon. Only includes leçons where
        at least one student has a mastery score record.
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
            format: uuid
        - name: subject
          in: query
          required: false
          schema:
            type: string
            enum: [MATHS, PC, SVT]
      responses:
        "200":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/HeatmapData"
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"

  /teachers/{id}/flagged-sessions:
    get:
      operationId: getFlaggedSessions
      tags: [teachers-workspace]
      description: >
        Returns sessions flagged for teacher attention via the flag_for_teacher
        tool in Stage 2. Ordered by most recent first.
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
                  $ref: "#/components/schemas/FlaggedSession"
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"
```

### New schemas:

```yaml
    LessonPlanRequest:
      type: object
      properties:
        leconId:
          type: string
          description: e.g. CI-MATHS-3E-C01-L05
        className:
          type: string
          description: e.g. "3ème A"
      required: [leconId, className]

    HeatmapCell:
      type: object
      properties:
        leconId:
          type: string
        leconTitre:
          type: string
        competenceId:
          type: string
        competenceLibelle:
          type: string
        subject:
          type: string
        averageScore:
          type: number
          description: 0–100, average across all students with a score record
        studentsScored:
          type: integer
          description: number of students who have at least one session on this leçon
        totalStudents:
          type: integer
      required: [leconId, leconTitre, competenceId, competenceLibelle,
                 subject, averageScore, studentsScored, totalStudents]

    HeatmapData:
      type: object
      properties:
        teacherId:
          type: string
          format: uuid
        totalStudents:
          type: integer
        cells:
          type: array
          items:
            $ref: "#/components/schemas/HeatmapCell"
      required: [teacherId, totalStudents, cells]

    FlaggedSession:
      type: object
      properties:
        sessionId:
          type: string
          format: uuid
        studentId:
          type: string
          format: uuid
        studentName:
          type: string
        leconId:
          type: string
          nullable: true
        leconTitre:
          type: string
          nullable: true
        flagReason:
          type: string
          nullable: true
        flaggedAt:
          type: string
          format: date-time
      required: [sessionId, studentId, studentName, flaggedAt]
```

Run codegen:
```
pnpm --filter @workspace/api-spec run codegen
```

---

## PART 2 — API ROUTES

### Create `artifacts/api-server/src/routes/teachersWorkspace.ts`

```typescript
import { Router, type IRouter } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import {
  teachers, lecons, competences, teacherStudents,
  masteryScores, sessions, students,
} from "@workspace/db/schema";
import { eq, and, inArray, avg, count, sql } from "drizzle-orm";
import {
  LessonPlanRequest,
  HeatmapData,
} from "@workspace/api-zod";

const router: IRouter = Router();
const client = new Anthropic();
const MODEL = "claude-sonnet-4-6";

// ─── POST /api/teachers/:id/lesson-plan ───────────────────────────────────────
// Streams a Claude-generated APC lesson plan.
// Updates last_prepared_lecon_id on the teacher record.

router.post("/:id/lesson-plan", async (req, res) => {
  const { id } = req.params;
  const body = LessonPlanRequest.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const { leconId, className } = body.data;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: `Teacher not found: ${id}` }); return; }

  const [lecon] = await db.select().from(lecons).where(eq(lecons.id, leconId));
  if (!lecon) { res.status(404).json({ error: `Leçon not found: ${leconId}` }); return; }

  const [competence] = await db
    .select()
    .from(competences)
    .where(eq(competences.id, lecon.competenceId));

  if (!competence) { res.status(404).json({ error: "Competence not found" }); return; }

  // Update last prepared leçon (fire-and-forget — don't block the stream)
  db.update(teachers)
    .set({ lastPreparedLeconId: leconId })
    .where(eq(teachers.id, id))
    .catch((err) => req.log.warn(err, "Failed to update lastPreparedLeconId"));

  const habilitesText = (lecon.habilitesContenus as Array<{ habilete: string; contenu: string }>)
    .map((h) => `• ${h.habilete} : ${h.contenu}`)
    .join("\n");

  const criteresText = (lecon.criteresEvaluation as string[])
    .map((c) => `• ${c}`)
    .join("\n");

  const systemPrompt = `Tu es un expert en ingénierie pédagogique pour le système éducatif ivoirien, 
maîtrisant l'Approche Par Compétences (APC) de la DPFC. Tu génères des fiches de préparation de 
cours conformes aux normes DPFC — structurées, opérationnelles, et utilisables directement en classe.

RÈGLES :
- Rédige UNIQUEMENT en français, niveau professionnel enseignant.
- Respecte scrupuleusement la structure APC demandée.
- Ancre chaque phase dans la situation d'apprentissage fournie.
- Les questions suggérées doivent être Socratiques — elles guident l'élève sans donner la réponse.
- La durée totale doit correspondre à ${lecon.seancesCount} séance(s) de 55 minutes.
- Format de sortie : Markdown structuré avec sections claires.`;

  const userPrompt = `Génère une fiche de préparation de cours APC complète pour la leçon suivante.

CLASSE : ${className}
MATIÈRE : ${competence.subject}
COMPÉTENCE : ${competence.id} — ${competence.libelle}
LEÇON : ${lecon.leconTitre}
NOMBRE DE SÉANCES : ${lecon.seancesCount}

SITUATION D'APPRENTISSAGE :
${lecon.situationApprentissage}

HABILETÉS ET CONTENUS VISÉS :
${habilitesText}

CRITÈRES D'ÉVALUATION :
${criteresText}

---

Structure attendue de la fiche :

## Fiche de préparation — ${lecon.leconTitre}

**Classe :** ${className}  
**Matière :** ${competence.subject}  
**Durée :** ${lecon.seancesCount} séance(s) × 55 min  
**Compétence :** ${competence.libelle}

---

### I. Situation d'apprentissage
[Reformulation pédagogique de la situation — comment l'introduire aux élèves]

### II. Objectifs de la leçon
[3 à 5 objectifs opérationnels tirés des habiletés/contenus — formulés en "L'élève sera capable de..."]

### III. Matériel et ressources
[Liste du matériel nécessaire, ressources documentaires]

### IV. Déroulement pédagogique

#### Phase 1 — Mise en situation (10 min)
[Comment présenter la situation d'apprentissage. Questions d'amorce Socratiques.]

#### Phase 2 — Exploration / Recherche (25 min)
[Activités élèves. Travail individuel ou en groupes. Questions guides Socratiques.]

#### Phase 3 — Structuration / Synthèse (15 min)
[Construction de la leçon avec les élèves. Trace écrite.]

#### Phase 4 — Évaluation formative (5 min)
[Exercice d'application court aligné sur les critères d'évaluation.]

### V. Critères d'évaluation utilisés
${criteresText}

### VI. Différenciation pédagogique
[Adaptation pour élèves en difficulté. Extension pour élèves avancés.]

### VII. Prolongements suggérés
[Lien avec d'autres leçons. Devoir à la maison possible.]`;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  try {
    const stream = await client.messages.stream({
      model: MODEL,
      max_tokens: 2048,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    });

    for await (const chunk of stream) {
      if (
        chunk.type === "content_block_delta" &&
        chunk.delta.type === "text_delta"
      ) {
        res.write(
          `data: ${JSON.stringify({ type: "token", delta: chunk.delta.text })}\n\n`
        );
      }
    }

    res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
    res.end();
  } catch (err) {
    req.log.error(err, "Lesson plan generation failed");
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to generate lesson plan" });
    } else {
      res.write(`data: ${JSON.stringify({ type: "error", message: "Erreur lors de la génération." })}\n\n`);
      res.end();
    }
  }
});

// ─── GET /api/teachers/:id/heatmap ────────────────────────────────────────────
// Aggregate mastery scores for the teacher's students, per leçon.

router.get("/:id/heatmap", async (req, res) => {
  const { id } = req.params;
  const { subject } = req.query as { subject?: string };

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: `Teacher not found: ${id}` }); return; }

  // Get all student IDs linked to this teacher
  const links = await db
    .select({ studentId: teacherStudents.studentId })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  const studentIds = links.map((l) => l.studentId);
  const totalStudents = studentIds.length;

  if (studentIds.length === 0) {
    const data = HeatmapData.parse({ teacherId: id, totalStudents: 0, cells: [] });
    res.json(data);
    return;
  }

  // Get mastery scores for these students
  const scores = await db
    .select({
      leconId: masteryScores.leconId,
      avgScore: avg(masteryScores.score),
      studentsScored: count(masteryScores.studentId),
    })
    .from(masteryScores)
    .where(inArray(masteryScores.studentId, studentIds))
    .groupBy(masteryScores.leconId);

  if (scores.length === 0) {
    const data = HeatmapData.parse({ teacherId: id, totalStudents, cells: [] });
    res.json(data);
    return;
  }

  // Load leçon + competence metadata for scored leçons
  const scoredLeconIds = scores.map((s) => s.leconId);
  const leconRows = await db
    .select({
      leconId: lecons.id,
      leconTitre: lecons.leconTitre,
      competenceId: lecons.competenceId,
      subject: competences.subject,
      competenceLibelle: competences.libelle,
    })
    .from(lecons)
    .innerJoin(competences, eq(lecons.competenceId, competences.id))
    .where(
      subject
        ? and(inArray(lecons.id, scoredLeconIds), eq(competences.subject, subject))
        : inArray(lecons.id, scoredLeconIds)
    );

  const leconMap = new Map(leconRows.map((l) => [l.leconId, l]));

  const cells = scores
    .filter((s) => leconMap.has(s.leconId))
    .map((s) => {
      const meta = leconMap.get(s.leconId)!;
      return {
        leconId: s.leconId,
        leconTitre: meta.leconTitre,
        competenceId: meta.competenceId,
        competenceLibelle: meta.competenceLibelle,
        subject: meta.subject,
        averageScore: Math.round(Number(s.avgScore) || 0),
        studentsScored: Number(s.studentsScored),
        totalStudents,
      };
    });

  const data = HeatmapData.parse({ teacherId: id, totalStudents, cells });
  res.json(data);
});

// ─── GET /api/teachers/:id/flagged-sessions ───────────────────────────────────
// Sessions where the flag_for_teacher tool was invoked.

router.get("/:id/flagged-sessions", async (req, res) => {
  const { id } = req.params;

  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!teacher) { res.status(404).json({ error: `Teacher not found: ${id}` }); return; }

  const links = await db
    .select({ studentId: teacherStudents.studentId })
    .from(teacherStudents)
    .where(eq(teacherStudents.teacherId, id));

  const studentIds = links.map((l) => l.studentId);
  if (studentIds.length === 0) { res.json([]); return; }

  const flagged = await db
    .select({
      sessionId: sessions.id,
      studentId: sessions.studentId,
      studentName: students.fullName,
      leconId: sessions.leconId,
      leconTitre: lecons.leconTitre,
      flagReason: sessions.flagReason,
      flaggedAt: sessions.startedAt,
    })
    .from(sessions)
    .innerJoin(students, eq(sessions.studentId, students.id))
    .leftJoin(lecons, eq(sessions.leconId, lecons.id))
    .where(
      and(
        inArray(sessions.studentId, studentIds),
        eq(sessions.flaggedForTeacher, true)
      )
    )
    .orderBy(sql`${sessions.startedAt} desc`)
    .limit(50);

  res.json(
    flagged.map((f) => ({
      sessionId: f.sessionId,
      studentId: f.studentId,
      studentName: f.studentName,
      leconId: f.leconId ?? null,
      leconTitre: f.leconTitre ?? null,
      flagReason: f.flagReason ?? null,
      flaggedAt: f.flaggedAt?.toISOString() ?? new Date().toISOString(),
    }))
  );
});

export default router;
```

### Mount in `artifacts/api-server/src/routes/index.ts`:

```typescript
import teachersWorkspaceRouter from "./teachersWorkspace";
// Add:
router.use("/teachers", teachersWorkspaceRouter);
```

No path conflict: existing `teachersRouter` handles `GET /api/teachers/:id/dashboard-data`.
New router handles `POST /api/teachers/:id/lesson-plan`, `GET /api/teachers/:id/heatmap`,
and `GET /api/teachers/:id/flagged-sessions`.

---

## PART 3 — TEACHER WORKSPACE REACT COMPONENTS

All components go in `[frontend-package]/src/components/TeacherWorkspace/`.

### 3A. LessonPlanGenerator.tsx

The entry point for teacher onboarding. Three sequential steps:
Step 1 — pick a subject (from teacher's `subjectAssignments`)
Step 2 — pick a competence
Step 3 — pick a leçon → triggers generation

```tsx
import { useState, useRef, useEffect } from "react";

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
          } catch { /* skip */ }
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

        {/* Generating */}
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

      {/* Actions */}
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
```

### 3B. MasteryHeatmap.tsx

```tsx
interface HeatmapCell {
  leconId: string;
  leconTitre: string;
  competenceId: string;
  competenceLibelle: string;
  subject: string;
  averageScore: number;
  studentsScored: number;
  totalStudents: number;
}

interface Props {
  cells: HeatmapCell[];
  totalStudents: number;
}

function scoreColor(score: number): string {
  if (score === 0) return "bg-gray-100 text-gray-400";
  if (score < 40) return "bg-red-100 text-red-700";
  if (score < 70) return "bg-amber-100 text-amber-700";
  return "bg-green-100 text-green-700";
}

function scoreLabel(score: number, scored: number, total: number): string {
  if (scored === 0) return "Aucune donnée";
  return `${score}/100 — ${scored}/${total} élèves`;
}

export function MasteryHeatmap({ cells, totalStudents }: Props) {
  if (cells.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-gray-400 text-center px-4">
        Aucune donnée de maîtrise encore disponible.{"\n"}
        Les scores apparaîtront ici après les premières sessions des élèves.
      </div>
    );
  }

  // Group by subject then competence
  const bySubject = cells.reduce<Record<string, Record<string, HeatmapCell[]>>>((acc, c) => {
    if (!acc[c.subject]) acc[c.subject] = {};
    if (!acc[c.subject][c.competenceId]) acc[c.subject][c.competenceId] = [];
    acc[c.subject][c.competenceId].push(c);
    return acc;
  }, {});

  const SUBJECT_LABELS: Record<string, string> = { MATHS: "Mathématiques", PC: "Physique-Chimie", SVT: "SVT" };

  return (
    <div className="p-4 space-y-5">
      <p className="text-xs text-gray-500">{totalStudents} élève(s) dans vos classes</p>
      {Object.entries(bySubject).map(([subj, byComp]) => (
        <div key={subj}>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
            {SUBJECT_LABELS[subj] ?? subj}
          </p>
          {Object.entries(byComp).map(([compId, compCells]) => (
            <div key={compId} className="mb-4">
              <p className="text-xs text-gray-600 mb-1.5">
                <span className="font-medium">{compId}</span>
                {" — "}{compCells[0].competenceLibelle}
              </p>
              <div className="space-y-1.5">
                {compCells.map((cell) => (
                  <div key={cell.leconId} className="flex items-center gap-2">
                    <span className="text-xs text-gray-700 flex-1 truncate">{cell.leconTitre}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${scoreColor(cell.averageScore)}`}>
                      {cell.studentsScored === 0 ? "—" : `${cell.averageScore}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
      <p className="text-xs text-gray-400">Vert ≥ 70 · Ambre 40–69 · Rouge &lt; 40</p>
    </div>
  );
}
```

### 3C. FlaggedSessionsList.tsx

```tsx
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
```

### 3D. TeacherWorkspace.tsx (container)

```tsx
import { useState, useEffect } from "react";
import { LessonPlanGenerator } from "./LessonPlanGenerator";
import { MasteryHeatmap } from "./MasteryHeatmap";
import { FlaggedSessionsList } from "./FlaggedSessionsList";

type Tab = "plan" | "heatmap" | "flagged";

interface Props {
  teacherId: string;
  apiBase?: string;
}

export function TeacherWorkspace({ teacherId, apiBase = "/api" }: Props) {
  const [tab, setTab] = useState<Tab>("plan");
  const [dashData, setDashData] = useState<any>(null);
  const [heatmap, setHeatmap] = useState<any>(null);
  const [flagged, setFlagged] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch(`${apiBase}/teachers/${teacherId}/dashboard-data`).then((r) => r.json()),
      fetch(`${apiBase}/teachers/${teacherId}/heatmap`).then((r) => r.json()),
      fetch(`${apiBase}/teachers/${teacherId}/flagged-sessions`).then((r) => r.json()),
    ])
      .then(([dash, heat, flags]) => {
        setDashData(dash);
        setHeatmap(heat);
        setFlagged(Array.isArray(flags) ? flags : []);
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
      </div>
    </div>
  );
}
```

### 3E. `[frontend-package]/src/components/TeacherWorkspace/index.ts`

```typescript
export { TeacherWorkspace } from "./TeacherWorkspace";
```

---

## PART 4 — APP ROUTING

Wire `TeacherWorkspace` into the app. The exact routing depends on the
frontend package's router setup. If using React Router:

```tsx
import { TeacherWorkspace } from "./components/TeacherWorkspace";

// Add this route:
<Route
  path="/teacher/:teacherId"
  element={<TeacherWorkspace teacherId={params.teacherId} />}
/>
```

If no router exists yet, render it directly in `App.tsx` with a hardcoded
`teacherId` from the seed data for development testing. Do not block Stage 4
completion on building a full auth/routing layer.

---

## PART 5 — VERIFICATION CHECKLIST

**API:**
```bash
# Lesson plan generation — stream check
curl -X POST http://localhost:5000/api/teachers/<uuid>/lesson-plan \
  -H "Content-Type: application/json" \
  -d '{"leconId":"CI-MATHS-3E-C01-L05","className":"3ème A"}'
# Expected: SSE stream, token events, done event
# Final text must contain: "Situation d'apprentissage", "Objectifs", "Déroulement"
# Final text must be in French, APC-structured, ends with "Prolongements suggérés" section

# teachers.last_prepared_lecon_id updated
# (verify via psql: SELECT last_prepared_lecon_id FROM teachers WHERE id='<uuid>')

# Heatmap — empty state (no student sessions yet)
curl http://localhost:5000/api/teachers/<uuid>/heatmap
# Expected: { teacherId, totalStudents: 0, cells: [] }

# Flagged sessions — empty state
curl http://localhost:5000/api/teachers/<uuid>/flagged-sessions
# Expected: []
```

**Frontend:**
- [ ] TeacherWorkspace renders without TypeScript errors
- [ ] Step 1 shows only the teacher's assigned subjects
- [ ] Step 2 shows competences for the selected subject
- [ ] Step 3 shows leçons for the selected competence
- [ ] Selecting a leçon triggers SSE streaming — text appears progressively
- [ ] Generated plan contains all 7 APC sections in French
- [ ] "Copier la fiche" copies full plan text to clipboard; shows "Copié ✓" feedback
- [ ] "Nouvelle fiche" resets to Step 1
- [ ] Heatmap tab renders empty state message (no session data yet)
- [ ] Flagged tab renders empty state message (no flags yet)
- [ ] Tab badge shows red count when flagged sessions exist

**Content quality check (manual):**
- [ ] Generated plan is in French throughout — no English
- [ ] Situation d'apprentissage section references the DPFC scenario (Abengourou, Bissap/Gnamancou for L05)
- [ ] Questions in déroulement pédagogique are Socratic — they guide, they do not answer
- [ ] Critères d'évaluation section matches the DPFC source exactly
- [ ] Duration reflects the leçon's `seancesCount` value

**Commit when all checks pass:**
```
feat: Stage 4 — teacher workspace: APC lesson plan generator, mastery heatmap, flagged sessions
```

---

## DESIGN DECISIONS ENCODED IN THIS PROMPT

**Lesson plan is true streaming, not buffered.** Unlike tutor/message which
buffers for Socratic validation, lesson plans have no post-processing
constraint. The teacher wants to see the plan as it's written — streaming
is the right UX. No validation layer is needed.

**`last_prepared_lecon_id` update is fire-and-forget.** The stream starts
immediately; the DB write is async. A failed update loses "resume where you
left off" state but does not affect the lesson plan itself. Acceptable
trade-off for lower latency on the streaming start.

**Heatmap queries only leçons with existing score records.** It does not
show a grid of all leçons with zeros — that would be a dense empty table
during the pilot's first weeks. It grows organically as students accumulate
sessions. The empty state message explains this clearly.

**Tab badge for flagged sessions only.** Mastery heatmap and lesson plan
tabs have no badge — the teacher sees them through normal navigation.
Flagged sessions warrant a badge because they represent a student needing
attention and the teacher may not think to check otherwise.

**No auth layer in Stage 4.** TeacherWorkspace takes `teacherId` as a prop.
Full auth (teacher login, session management) is not in scope for the pilot.
Pilot schools will access the workspace via a direct URL with the teacherId
embedded. Auth is Stage 6+ or a pilot-specific hardcoded bypass.

---

*Edukaci Stage 4 Replit Agent Prompt v1.0*
*March 2026 — extends Stage 1/2/3 pnpm monorepo*
*Railway EU (Belgium / GCP eu-west) — ARTCI compliant*
