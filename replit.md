# Edukaci — AI Tutoring Platform for Côte d'Ivoire

## Project Overview

**Edukaci** is a Socratic AI tutoring platform for 3ème BEPC students in Côte d'Ivoire (Ivory Coast), aligned to the **DPFC APC curriculum** (Direction des Programmes, de la Formation et de la Communication — Approche Par Compétences). Covers Mathématiques, Physique-Chimie (PC), and SVT.

Production target: **Railway EU (Belgium/GCP)** for ARTCI Loi n°2013-450 compliance. Mobile delivery via **Capacitor/Android PWA** with offline-first wa-sqlite storage.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Structure

```text
edukaci/
├── artifacts/              # Deployable applications
│   └── api-server/         # Express API server (port 8080 dev)
├── lib/                    # Shared libraries
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/                # Utility scripts (single workspace package)
│   └── src/
│       └── seed.ts         # Full DPFC APC curriculum seed
├── railway.json            # Railway EU deployment config
├── .env.example            # Environment variable template
├── pnpm-workspace.yaml     # pnpm workspace + security catalog
├── tsconfig.base.json      # Shared TS options (composite, bundler, es2022)
└── tsconfig.json           # Root TS project references
```

## Stage 1 — Completed ✅

### Curriculum Data Model (11 Drizzle tables)

**`lib/db/src/schema/`**
- `schools.ts` — school registry (name, type, city, district)
- `users.ts` — students, teachers, teacher-student links
- `curriculum.ts` — competences, leçons, competencePrerequisites, hintBanks, tpFiches
- `sessions.ts` — masteryScores, sessions (tutor + TP supervisor modes)

Key design choices:
- Competence IDs are human-readable strings: `CI-MATHS-3E-C01`, `CI-PC-3E-C01`, etc.
- Leçon IDs: `CI-MATHS-3E-C01-L01` through `-L06`, etc.
- `sessionOpener` field on leçons: first AI message pre-seeded from DPFC situation — students never see a blank box
- `hintBanks` stores 4-level Socratic hints (level 1 = guiding question, level 4 = near-direct scaffold)
- `tpFiches` stores three-phase TP supervisor prompts (prediction/observation/analyse) + PhET sim URL
- `customSimRequired = true` for SVT TP (no PhET equivalent — custom HTML5 sim needed in Stage 3)

### API Endpoints (6 routes, OpenAPI-first)

`lib/api-spec/openapi.yaml` → codegen → `@workspace/api-zod`

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/healthz` | Health check |
| GET | `/api/curriculum/competences?subject=` | List competences (optional subject filter) |
| GET | `/api/curriculum/competences/:id` | Competence detail + leçons + prerequisites |
| GET | `/api/curriculum/lecons/:id` | Full leçon with sessionOpener, habiletés, hints |
| GET | `/api/curriculum/tp-fiches?subject=` | List TP fiches with PhET sim info |
| GET | `/api/teachers/:id/dashboard-data` | Teacher dashboard (student count, quickPick leçons) |

### Seeded Curriculum Data

**Mathématiques 3ème — 3 compétences, 8 leçons:**
- CI-MATHS-3E-C01: Calculs algébriques et fonctions (6 leçons including CI contexts: kermesse Daloa, ferme Foula, terrain Angré, cars Attécoubé, jus Abengourou, sonorisation Korhogo)
- CI-MATHS-3E-C02: Organisation et traitement de données (1 leçon)
- CI-MATHS-3E-C03: Géométrie — Triangle rectangle et trigonométrie (cerf-volant Angré)
- Prerequisite: C03 requires C01 (Thalès/trig uses algebra)
- Hint bank: CI-MATHS-3E-C01-L05 (systèmes d'équations) with 4 Socratic levels

**Physique-Chimie 3ème — 4 compétences, 1 leçon:**
- CI-PC-3E-C01 through C04 (Optique, Mécanique, Électricité, Chimie)
- TP fiches with PhET sims: Lentilles (Geometric Optics), Masse/poids (Gravity and Orbits)

**SVT 3ème — 4 compétences, 1 leçon:**
- CI-SVT-3E-C01 through C04 (Nutrition, Reproduction/VIH, Sols, Dégradation sols)
- CI-SVT-3E-C02-L02: L'infection due au VIH (contexte Bondoukou, sensible et adapté)
- TP fiche SVT: customSimRequired=true, customSimHtml=null (Stage 3 will generate)

### Infrastructure

- **COOP/COEP middleware**: conditional `process.env.NODE_ENV === "production"` — enables SharedArrayBuffer for wa-sqlite WAL on Railway/Capacitor without breaking Replit dev preview (iframe blocks SAB)
- **wa-sqlite strategy**: non-WAL fallback in dev, WAL mode in production/Capacitor (branching via NODE_ENV)
- **`railway.json`**: Nixpacks builder, `pnpm --filter @workspace/api-server run start` deploy command
- **`.env.example`**: DATABASE_URL, ANTHROPIC_API_KEY, NODE_ENV, APP_URL

## Key Commands

```bash
# Codegen (OpenAPI → Zod schemas + React Query hooks)
pnpm --filter @workspace/api-spec run codegen

# Database
pnpm --filter @workspace/db run push        # apply schema changes
pnpm --filter @workspace/db run build       # rebuild .d.ts declarations
pnpm --filter @workspace/db run typecheck   # check types

# Seed
pnpm --filter @workspace/scripts run seed

# API server
pnpm --filter @workspace/api-server run dev        # dev with hot-reload
pnpm --filter @workspace/api-server run typecheck  # type check

# lib/api-zod
pnpm --filter @workspace/api-zod run build         # rebuild after codegen
```

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which uses `moduleResolution: bundler` and `module: esnext`. The root `tsconfig.json` lists all packages as project references.

**Important**: After modifying schema files in `lib/db`, run `pnpm --filter @workspace/db run build` before running `pnpm --filter @workspace/api-server run typecheck`. The api-server uses project references which look at the `dist/*.d.ts` declarations.

## Packages

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes in `src/routes/`:
- `index.ts` — mounts all sub-routers
- `health.ts` — `GET /api/healthz`
- `curriculum.ts` — `/api/curriculum/*` (competences, leçons, tp-fiches)
- `teachers.ts` — `/api/teachers/:id/dashboard-data`

COOP/COEP headers applied in `src/app.ts` (production-only).
wa-sqlite comment in `src/index.ts` — do not modify.

### `lib/db` (`@workspace/db`)

- `src/index.ts` — creates Pool + Drizzle instance, exports `db`, `pool`, and schema
- `src/schema/index.ts` — barrel re-export of all 4 domain files
- Exports: `.` (db, pool, schema) and `./schema` (schema only, for seeds/migrations)

### `lib/api-spec` (`@workspace/api-spec`)

Source of truth for all API contracts (`openapi.yaml`). Orval config produces output to:
1. `lib/api-client-react/src/generated/` — React Query hooks
2. `lib/api-zod/src/generated/` — Zod schemas (named `{OperationId}Response`, `{OperationId}Params`)

### `lib/api-zod` (`@workspace/api-zod`)

Generated Zod schemas. Barrel at `src/index.ts` re-exports everything from `./generated/api` and `./generated/types`. Used by api-server for response validation.

### `scripts` (`@workspace/scripts`)

- `seed.ts` — imports `{ db, pool }` from `@workspace/db` (never import drizzle-orm directly)
- Run: `pnpm --filter @workspace/scripts run seed`

## Stage 2 — Completed ✅

### Claude Tutor Engine

**New lib files in `artifacts/api-server/src/lib/`:**
- `systemPrompt.ts` — context builders (`buildTutorContext`, `buildTpContext`) + prompt assemblers (`assembleTutorSystemPrompt`, `assembleTpSystemPrompt`). Prompts are strictly separated between tutor and TP modes.
- `claudeTools.ts` — `edukaci_tools` (3 tools: `update_mastery_score`, `get_hint`, `flag_for_teacher`) + `handleToolCall`. The `flag_for_teacher` handler persists to DB (`flaggedForTeacher`, `flagReason` columns on sessions).
- `socraticValidator.ts` — `detectDirectAnswer` (French-language regex + question-mark short-circuit), `regenerateWithEscalation` (one retry max), `logViolation`. Applied tutor-only.

**New routes:**
- `routes/tutor.ts` — `POST /api/tutor/start`, `POST /api/tutor/message` (SSE stream)
- `routes/tp.ts` — `POST /api/tp/start`, `POST /api/tp/message` (SSE stream), `POST /api/tp/advance-phase`

**Architecture decisions (pre-approved, do not change):**
- Buffer-then-stream: complete Claude response buffered before SSE emission so Socratic validator inspects full text
- TP supervisor has NO Socratic violation detection (different constraint: "never reveal results")
- Model: `claude-sonnet-4-6` throughout both modes
- SSE event types: `token`, `tool_use`, `done`, `error`, `meta` (for socraticViolation flag)
- Chunk size: 8 characters

**DB schema additions:**
- `sessions.flaggedForTeacher` (boolean, default false)
- `sessions.flagReason` (text, nullable)

**New OpenAPI paths (5):** `/tutor/start`, `/tutor/message`, `/tp/start`, `/tp/message`, `/tp/advance-phase`

**Dependency added:** `@anthropic-ai/sdk ^0.39.0`

## Stage 3 — Completed ✅

### Virtual Laboratory

**Data migration:**
- Removed orphaned CI-TP-SVT-3E-01 (VIH has no DPFC TP fiche — leçon only)
- Seeded CI-TP-SVT-3E-15/16/17 (dégradation des sols — pente/nature/couvert) with three-phase prompts
- Injected custom HTML5 simulation (~7 KB each) into all three records via inject-sims script

**New API endpoint:**
- `GET /api/tp/:id/sim` — serves custom HTML5 simulation (text/html, Cache-Control: 7 days immutable)
- Returns 404 with JSON for PhET-only fiches or missing records
- Route: `artifacts/api-server/src/routes/sim.ts`, mounted at `/tp` alongside tp.ts

**Custom simulation architecture (`scripts/src/sims/sol-degradation.ts`):**
- Three variants from a single `buildSolDegradationSim(variant)` function
- Each variant: two side-by-side setups, animated water pour, particles collected, results table, conclusion block
- Variant-specific: labels, colors, incline transform, végétation SVG, resultat values, French conclusion text
- Conclusion text uses exact DPFC exploitation des résultats language

**VirtualLab React component (`artifacts/web-app/src/components/VirtualLab/`):**
- Three-phase supervisor flow: prediction → observation → analyse with visual phase indicator
- PhET fiches: embed via `phetSimUrl` in sandboxed iframe; CC BY 4.0 attribution strip (non-dismissible)
- Custom sim fiches: embed via `/api/tp/:id/sim` in sandboxed iframe (allow-scripts only)
- SSE streaming chat; student-triggered phase advance; TP completion state
- Accessible in `artifacts/web-app/src/components/VirtualLab/index.ts`

**PWA service worker (`artifacts/web-app/public/sw.js`):**
- Cache-first for `/api/tp/*/sim` and `phet.colorado.edu` (immutable content)
- Network-first for `/api/*` (session data, PII — never cached)
- Network-first with cache fallback for app shell
- Registration gated on `import.meta.env.PROD` (skipped in Replit dev)
- `manifest.json` with Edukaci branding, theme-color `#1d9e75`

**Scripts added to `scripts/package.json`:**
- `migrate-stage3` — deletes VIH fiche, seeds TP 15–17 with null customSimHtml
- `inject-sims` — builds HTML5 sims from sol-degradation.ts, writes to DB (run AFTER migrate-stage3)

**New artifact:**
- `artifacts/web-app/` — React + Vite frontend at `/web-app/` (port dynamic, reads PORT env)

## Stage 4 — Completed ✅

### Teacher Workspace

**Bug fix (pre-execution):**
- `routes/teachers.ts` — removed `.limit(5)`, added `innerJoin(competences)`, now returns ALL leçons for teacher's assigned subjects with `competenceLibelle` field
- `QuickPickOption` OpenAPI schema updated to include `competenceLibelle` (required)

**New OpenAPI paths (3):**
- `POST /teachers/{id}/lesson-plan` — SSE stream, operationId `generateLessonPlan`, tag `teachers-workspace`
- `GET /teachers/{id}/heatmap` — operationId `getClassHeatmap`, optional `subject` filter
- `GET /teachers/{id}/flagged-sessions` — operationId `getFlaggedSessions`, most recent first

**New OpenAPI schemas (4):** `LessonPlanRequest`, `HeatmapCell`, `HeatmapData`, `FlaggedSession`

**Codegen fix:** `lib/api-zod/src/index.ts` updated to use explicit named `export type { ... }` to avoid `GetClassHeatmapParams` conflict between Zod schema in `api.ts` and TypeScript type in `types/`

**New API route (`routes/teachersWorkspace.ts`):**
- `POST /:id/lesson-plan` — true streaming (no buffer, no Socratic validator), teacher-register French, APC 7-section structure, `last_prepared_lecon_id` fire-and-forget update, `GenerateLessonPlanBody` Zod validation
- `GET /:id/heatmap` — aggregates `masteryScores` per leçon for teacher's students; returns `GetClassHeatmapResponse`; correct empty state when no sessions exist
- `GET /:id/flagged-sessions` — joins sessions + students + lecons; `flaggedForTeacher=true` filter; `orderBy startedAt desc`; limit 50
- Mounted at `/teachers` alongside existing `teachersRouter` (no path conflict)

**React components (`artifacts/web-app/src/components/TeacherWorkspace/`):**
- `LessonPlanGenerator.tsx` — 3-tap flow: subject → competence → leçon → generation; SSE reader; copy-to-clipboard with "Copié ✓" feedback; breadcrumb progress; "Nouvelle fiche" reset
- `MasteryHeatmap.tsx` — grouped by subject/competence; color bands (green ≥70, amber 40–69, red <40); correct empty state message
- `FlaggedSessionsList.tsx` — red card per session, student name + leçon + flagReason + date; correct empty state
- `TeacherWorkspace.tsx` — 3-tab container (Fiche de cours / Maîtrise / Signalements); parallel data fetch on mount; tab badge on flagged count; header shows teacher fullName
- `index.ts` — barrel: `export { TeacherWorkspace }`

**App routing (`artifacts/web-app/src/App.tsx`):**
- Wouter route `/teacher/:teacherId` → `TeacherPage` → `TeacherWorkspace` with `apiBase`
- `API_BASE` built from `import.meta.env.BASE_URL` (path-prefixed, no hardcoded port)
- No auth in Stage 4: pilot teachers access via direct URL with embedded teacherId

**Verification (all pass):**
- `dashboard-data`: 8 quickPickOptions, limit removed, `competenceLibelle` present ✓
- Heatmap: `{teacherId, totalStudents:0, cells:[]}` — correct pilot empty state ✓
- Flagged sessions: `[]` — correct pilot empty state ✓
- Lesson plan SSE: 5826 chars, done event, all APC sections, French throughout, Bissap/Gnamancou referenced, Socratic questions guide without revealing ✓
- `last_prepared_lecon_id` updated to `CI-MATHS-3E-C01-L05` ✓
- TypeScript: 0 errors in api-server, 0 errors in web-app ✓

## Stage 5 — Next Steps

- BEPC assessment + mock exam module
- Student-facing progress API — `/api/students/:id/progress`
- WhatsApp parent notification via Orange CI SMS gateway
- Remaining 14 custom sims (nutrition/blood series — CI-TP-SVT-3E-01 through -14)

## Stage 6 — Payment & Subscription Gate (complete)

**Schema additions (`lib/db/src/schema/`):**
- `isPilotSchool: boolean` added to `schools` table
- `payments.ts`: `SUBSCRIPTION_TIERS` (eleve 3500/mo, eleve+ 6000/mo, famille 10000/mo 3 students, bac_prep 8000/270d); `payments` + `subscriptions` tables
- `migrate-stage6.ts`: marks all 3 seeded schools as pilot schools (`is_pilot_school = true`)

**API routes (`artifacts/api-server/src/routes/payments.ts`):**
- `GET /api/payments/tiers` — returns all 4 tiers
- `GET /api/payments/status/:studentId` — returns access status + pilot/subscription info
- `POST /api/payments/cinetpay/initiate` — creates pending payment + calls CinetPay checkout API
- `POST /api/payments/cinetpay/webhook` — verifies HMAC (if secret set), activates subscription on `cpm_result=00`
- `POST /api/payments/wave/initiate` — calls Wave checkout sessions API
- `POST /api/payments/wave/webhook` — verifies HMAC (if secret set), activates on `checkout_status=complete`

**Subscription gate (`artifacts/api-server/src/middleware/subscriptionGate.ts`):**
- `resolveAccess(studentId)` — checks pilot bypass (school.isPilotSchool) first, then active subscription
- `requireSubscription` middleware — returns 402 with French error if no access; fail-open on DB error (calls `next()`)
- Applied to: `POST /api/tutor/start`, `POST /api/tp/start`, `POST /api/assessments/:id/respond`

**React components (`artifacts/web-app/src/components/Subscription/`):**
- `SubscriptionStatus.tsx` — pilot badge / active tier+expiry / subscribe CTA
- `PaymentFlow.tsx` — tier selector + CinetPay/Wave provider picker + initiate redirect
- `index.ts` barrel

**OpenAPI + codegen:** payment paths + schemas added to `lib/api-spec/openapi.yaml`; all `description` fields present; codegen generates 8 new Zod schemas; new TS types exported from `lib/api-zod/src/index.ts`

**Verification (all pass):**
- Tiers endpoint: 4 tiers with correct XOF pricing ✓
- Pilot bypass: `{canAccess: true, isPilotBypass: true, subjectsAllowed: [MATHS,PC,SVT]}` ✓
- Tutor start with pilot student: HTTP 200 ✓
- Subscription gate with unknown student: HTTP 402 + French error ✓
- CinetPay webhook simulation: `{received: true}` ✓
- TypeScript typecheck: 0 errors ✓

## Stage E4+E5+E6 — Teacher Workspace: Activity Dashboard + Assessment Creator

### New DB table
- `classAssessments` — `teacher_id`, `assessment_id`, `class_name`, `subject`, `competence_id`, `assigned_at`; students query via `/api/assessments/available` with NOT IN (assessment_responses) guard so each assessment is taken only once

### New API endpoints (`artifacts/api-server/src/routes/teachersWorkspace.ts`)
- `GET /api/teachers/:id/students` — list enrolled students with sessionsThisWeek + lastSessionAt
- `GET /api/teachers/:id/students/:sid/sessions` — full session history (tutor + TP + assessment modes)
- `GET /api/teachers/:id/activity-summary` — KPI aggregate: totalStudents, activeThisWeek, totalSessionsThisWeek, inactiveStudents list with copy-link URLs
- `POST /api/teachers/:id/class-assessments` — creates a classAssessment row linking an assessment to a class; generates questions if assessment not yet populated
- `PATCH /api/teachers/:id/students/:sid/gender` — set F/M gender (pilot onboarding catch-up)

### New API endpoint (`artifacts/api-server/src/routes/assessments.ts`)
- `GET /api/assessments/available?studentId=&subject=` — returns classAssessments not yet taken by student

### Shared helper
- `artifacts/api-server/src/lib/generateAssessmentQuestions.ts` — extracted Claude generation logic; used by both assessments.ts and teachersWorkspace.ts to avoid self-HTTP calls

### New frontend components (`artifacts/web-app/src/components/TeacherWorkspace/`)
- `ActivitySummary.tsx` — Activité tab: KPI grid, inactive student list with copy-links, empty states
- `StudentActivityPanel.tsx` — Alertes sub-panel: per-student session history, F/M gender toggle, copy-link
- `TeacherAssessmentCreator.tsx` — Corriger sub-panel: assessment type → competence → generate → preview flow

### TeacherWorkspace.tsx
- 5-tab bar: Cours / Maîtrise / Alertes / Corriger / Activité
- Alertes tab: StudentActivityPanel + FlaggedSessionsList
- Corriger tab: "Créer une évaluation" toggle → TeacherAssessmentCreator

### SubjectView.tsx (Part 9)
- Fetches `/api/assessments/available?studentId=&subject=` on mount
- Renders "Évaluation assignée par ton professeur" section above competences list when assignments exist
- One-shot display (NOT IN guard prevents re-taking)

### TypeScript: 0 errors in both api-server and web-app

## User Preferences

- **Always provide clickable test links** after every update so the user can immediately verify the changes in the browser.

## Pilot Test Links (always include after updates)

Base domain: `https://de6e7509-e406-4f21-94d6-d3ad05cc4048-00-v7m9gxw97thh.spock.replit.dev`

| Who | URL |
|-----|-----|
| Student — Konan Ekra (Les Lumières) | `/web-app/student/7b26f0ac-d2d9-47c4-8e50-522569aabe09` |
| Student — Aminata Coulibaly (Sainte-Famille) | `/web-app/student/a0a544f0-f517-499d-b5d7-688f5b5742d2` |
| Teacher — M. Kouassi Yao | `/web-app/teacher/84740af7-ec39-46b7-b5d1-622348e18825` |
| Teacher — Mme Adjoua Brou | `/web-app/teacher/adfe9bc2-4f89-4060-a091-591048e10c02` |

## Stage 8 — Teacher Access Gate + Lesson Plan Cache

### New tables
- `school_licences` — B2B licence per school: `status`, `plan_type` (standard/premium), `max_teachers`, `expires_at` (null = indefinite). Pilot schools bypass this table via `schools.is_pilot_school`.
- `lesson_plan_cache` — caches generated lesson plans per `(teacher_id, lecon_id, class_name)` for 24h. Prevents duplicate Claude calls on regeneration.

### New middleware: `artifacts/api-server/src/middleware/teacherAccessGate.ts`
- `resolveTeacherAccess(teacherId)` — pilot bypass first, then checks `school_licences` for active licence
- `requireTeacherAccess` middleware — 402 with French error if no access; fail-open on DB error
- Applied to: `POST /api/teachers/:id/lesson-plan`

### Cache behaviour in lesson-plan route
- Cache hit: streams full plan as a single SSE token event + `done`, sets `X-Cache: HIT`, never calls Claude
- Cache miss: streams from Claude, saves result to cache (fire-and-forget) once > 100 chars
- TTL enforced in SQL: `generated_at > NOW() - INTERVAL '24 hours'`

### Cost model
- Pilot schools: full access, no charge gate
- Non-pilot: `school_licences` row required (admin-inserted)
- Target school licence: 15,000 XOF/month covers ~230 plan generations at 6× margin
