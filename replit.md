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

## Stage 3 — Next Steps

- WhatsApp parent notification via Orange CI SMS gateway
- SVT TP custom HTML5 simulation (customSimRequired=true)
- Student-facing progress API — `/api/students/:id/progress`
- Teacher dashboard — flagged session surfacing
