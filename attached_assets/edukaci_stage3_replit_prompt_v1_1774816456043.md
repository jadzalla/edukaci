# Edukaci — Stage 3 Replit Agent Prompt
## Version: v1.0 | March 2026
## Stage: Virtual Laboratory

---

## CONTEXT FOR THE AGENT

Stages 1 and 2 are complete and committed. The monorepo has:
- 11 DB tables, seeded with DPFC 3ème APC data
- POST /api/tutor/* and POST /api/tp/* endpoints with Claude streaming
- Socratic constraint engine and two-mode system prompt architecture

Stage 3 builds the virtual laboratory: the React VirtualLab component,
PhET iframe integration for PC TP fiches, a custom HTML5 simulation for
SVT TP 15–17 (dégradation des sols), and PWA service worker caching.

**Before starting, run this to confirm the monorepo structure:**
```bash
find . -name "package.json" -not -path "*/node_modules/*" | sort
```
Identify the React + Vite frontend package (likely `artifacts/web-app/` or
`apps/web/`). All frontend work goes inside that package. Do not create a new
top-level directory. If the frontend package does not exist, create it at
`artifacts/web-app/` as a standard Vite + React + TypeScript project with
TailwindCSS, registered in the pnpm workspace.

---

## EXECUTION ORDER — FOLLOW EXACTLY

1. Data migration: remove orphaned VIH TP fiche, seed TP 15–17 (Part 1)
2. OpenAPI additions, run codegen (Part 2)
3. New API route: GET /api/tp/:id/sim (Part 3)
4. Custom sim HTML for TP 15–17 (Part 4) — store in DB via migration script
5. VirtualLab React component (Part 5)
6. PWA service worker (Part 6)
7. Verification checklist (Part 7)

---

## PART 1 — DATA MIGRATION

### 1A. Remove the orphaned VIH TP fiche

`CI-TP-SVT-3E-01` was seeded in Stage 1 based on an incorrect assumption
that VIH would have a DPFC TP fiche. The complete DPFC SVT TP fiche corpus
has been reviewed — C02 (reproduction et VIH) has no TP fiches. The VIH
content is a leçon only (CI-SVT-3E-C02-L02), tutored in standard tutor mode.

Create `scripts/src/migrate-stage3.ts`:

```typescript
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { tpFiches } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema: { tpFiches } });

async function migrate() {
  console.log("Stage 3 migration: removing orphaned VIH TP fiche...");

  await db.delete(tpFiches).where(eq(tpFiches.id, "CI-TP-SVT-3E-01"));
  console.log("✓ CI-TP-SVT-3E-01 deleted");

  // Seed TP 15–17 (dégradation des sols)
  // These three fiches share one simulation architecture.
  // The custom sim HTML is injected in Part 4 after the sim is built.
  await db
    .insert(tpFiches)
    .values([
      {
        id: "CI-TP-SVT-3E-15",
        subject: "SVT",
        titre: "Influence de la pente sur la dégradation du sol",
        objectif:
          "Comprendre comment l'inclinaison du terrain influence l'érosion du sol par l'eau",
        phetSimName: null,
        phetSimUrl: null,
        customSimRequired: true,
        customSimHtml: null,
        phases: {
          prediction:
            "Avant de lancer l'expérience : tu as deux sols identiques — l'un est horizontal, l'autre est incliné à 30°. On verse la même quantité d'eau sur les deux. Selon toi, lequel va perdre le plus de terre ? Pourquoi ?",
          observation:
            "Lance l'expérience et observe. Décris précisément ce que tu vois dans chaque récipient de collecte. Note une différence quantitative si tu en vois une.",
          analyse:
            "D'après tes observations, quelle conclusion peux-tu tirer sur le lien entre la pente d'un terrain et son érosion ? En quoi cela concerne-t-il les agriculteurs en Côte d'Ivoire ?",
        },
      },
      {
        id: "CI-TP-SVT-3E-16",
        subject: "SVT",
        titre: "Influence de la nature du sol sur la dégradation du sol",
        objectif:
          "Comprendre comment la nature du sol (sableux vs argileux) influence sa résistance à l'érosion",
        phetSimName: null,
        phetSimUrl: null,
        customSimRequired: true,
        customSimHtml: null,
        phases: {
          prediction:
            "Tu as deux sols sur la même pente — un sol sableux et un sol argileux. On verse la même quantité d'eau sur les deux. Selon toi, lequel va perdre le plus de particules de terre ? Justifie ta réponse.",
          observation:
            "Lance l'expérience. Observe les deux récipients de collecte. Décris ce que tu observes — quantité de particules, couleur de l'eau, vitesse d'infiltration.",
          analyse:
            "Pourquoi le sol sableux se dégrade-t-il différemment du sol argileux ? Quel type de sol serait le plus adapté pour une culture en zone de pluies abondantes comme la région de San-Pédro ?",
        },
      },
      {
        id: "CI-TP-SVT-3E-17",
        subject: "SVT",
        titre: "Influence du couvert végétal sur la dégradation du sol",
        objectif:
          "Comprendre le rôle de la végétation dans la protection du sol contre l'érosion",
        phetSimName: null,
        phetSimUrl: null,
        customSimRequired: true,
        customSimHtml: null,
        phases: {
          prediction:
            "Tu as deux sols sur la même pente — l'un avec un couvert végétal (herbe, racines), l'autre est nu. Qu'est-ce que tu prédis ? Comment la végétation peut-elle protéger le sol ?",
          observation:
            "Lance l'expérience. Observe les deux récipients. Décris précisément les différences que tu vois — quantité de particules, clarté de l'eau, vitesse d'écoulement.",
          analyse:
            "D'après tes observations, explique le mécanisme par lequel la végétation protège le sol. Comment cela explique-t-il les problèmes de déforestation dans les zones de savane de Côte d'Ivoire ?",
        },
      },
    ])
    .onConflictDoNothing();

  console.log("✓ TP 15–17 seeded (customSimHtml pending Part 4)");
  await pool.end();
  console.log("✅ Stage 3 migration complete.");
}

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

Add to `scripts/package.json` scripts:
```json
"migrate-stage3": "tsx ./src/migrate-stage3.ts"
```

Run:
```
pnpm --filter @workspace/scripts run migrate-stage3
```

---

## PART 2 — OPENAPI ADDITION

APPEND to `lib/api-spec/openapi.yaml`. Do not replace the file.

### New path (add to `paths:` section):

```yaml
  /tp/{id}/sim:
    get:
      operationId: getTpSim
      tags: [tp]
      description: >
        Returns the custom HTML5 simulation for a TP fiche as text/html.
        Response is cached aggressively — sims are immutable once deployed.
        Returns 404 if the TP fiche has no custom sim (use phetSimUrl instead
        for PC fiches).
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        "200":
          content:
            text/html:
              schema:
                type: string
        "404":
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NotFound"
```

Run codegen after appending:
```
pnpm --filter @workspace/api-spec run codegen
```

No new Zod schemas needed — the response is raw HTML, not JSON.

---

## PART 3 — SIM SERVING ROUTE

Create `artifacts/api-server/src/routes/sim.ts`:

```typescript
import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { tpFiches } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

// GET /api/tp/:id/sim
// Serves the custom HTML5 simulation. Cache-Control: 7 days immutable.
// 404 if no custom sim (PhET fiches use phetSimUrl in the client instead).
router.get("/:id/sim", async (req, res) => {
  const { id } = req.params;

  const [tp] = await db
    .select({ customSimHtml: tpFiches.customSimHtml, customSimRequired: tpFiches.customSimRequired })
    .from(tpFiches)
    .where(eq(tpFiches.id, id));

  if (!tp) {
    res.status(404).json({ error: `TP fiche not found: ${id}` });
    return;
  }

  if (!tp.customSimRequired || !tp.customSimHtml) {
    res.status(404).json({ error: `No custom sim for TP fiche: ${id}` });
    return;
  }

  res
    .setHeader("Content-Type", "text/html; charset=utf-8")
    .setHeader("Cache-Control", "public, max-age=604800, immutable")
    .send(tp.customSimHtml);
});

export default router;
```

Mount in `artifacts/api-server/src/routes/index.ts`.
Add `import simRouter from "./sim";` and `router.use("/tp", simRouter);`

Confirm no path conflict with existing tp.ts routes — the new route handles
`GET /api/tp/:id/sim` while tp.ts handles `POST /api/tp/start`,
`POST /api/tp/message`, and `POST /api/tp/advance-phase`.

---

## PART 4 — CUSTOM SIMULATION HTML (TP 15–17)

Three variants of one experiment architecture: two side-by-side setups,
one reference and one experimental, water poured over both, particles
collected below. Only the variable changes across the three fiches.

### Create `scripts/src/sims/sol-degradation.ts`

```typescript
export type SolVariant = "pente" | "nature" | "couvert";

interface SimConfig {
  titre: string;
  labelGauche: string;
  labelDroit: string;
  descGauche: string;
  descDroit: string;
  soilColorGauche: string;
  soilColorDroit: string;
  inclineDroit: boolean;
  vegGauche: boolean;
  resultatGauche: number;
  resultatDroit: number;
  conclusionFr: string;
}

const CONFIGS: Record<SolVariant, SimConfig> = {
  pente: {
    titre: "Influence de la pente sur la dégradation du sol",
    labelGauche: "Sol horizontal (0°)",
    labelDroit: "Sol incliné (30°)",
    descGauche: "0°",
    descDroit: "30°",
    soilColorGauche: "#8B6914",
    soilColorDroit: "#8B6914",
    inclineDroit: true,
    vegGauche: false,
    resultatGauche: 8,
    resultatDroit: 72,
    conclusionFr:
      "Le sol incliné perd beaucoup plus de particules que le sol horizontal. Plus la pente est forte, plus l&apos;eau entraîne de terre — c&apos;est l&apos;érosion hydrique.",
  },
  nature: {
    titre: "Influence de la nature du sol sur la dégradation du sol",
    labelGauche: "Sol argileux",
    labelDroit: "Sol sableux",
    descGauche: "argile",
    descDroit: "sable",
    soilColorGauche: "#8B6914",
    soilColorDroit: "#c8b040",
    inclineDroit: false,
    vegGauche: false,
    resultatGauche: 15,
    resultatDroit: 68,
    conclusionFr:
      "Le sol sableux perd beaucoup plus de particules que le sol argileux. Les grains de sable sont moins cohésifs et s&apos;érodent plus facilement.",
  },
  couvert: {
    titre: "Influence du couvert végétal sur la dégradation du sol",
    labelGauche: "Sol avec végétation",
    labelDroit: "Sol nu",
    descGauche: "végétation",
    descDroit: "sol nu",
    soilColorGauche: "#8B6914",
    soilColorDroit: "#8B6914",
    inclineDroit: false,
    vegGauche: true,
    resultatGauche: 5,
    resultatDroit: 75,
    conclusionFr:
      "Le sol nu perd beaucoup plus de particules que le sol couvert de végétation. Les racines maintiennent le sol et les feuilles freinent l&apos;impact des gouttes d&apos;eau.",
  },
};

export function buildSolDegradationSim(variant: SolVariant): string {
  const c = CONFIGS[variant];
  const inclineTransform = c.inclineDroit ? 'transform="rotate(-15 50 80)"' : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<title>${c.titre}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,sans-serif;font-size:14px;background:#f8f6f2;color:#2c2a24;padding:12px;min-height:100vh}
h1{font-size:14px;font-weight:600;text-align:center;margin-bottom:10px;color:#1a1814;line-height:1.3}
.setup{display:flex;gap:10px;justify-content:center;margin-bottom:10px}
.col{flex:1;max-width:145px;display:flex;flex-direction:column;align-items:center;gap:3px}
.lbl{font-size:11px;font-weight:600;text-align:center;color:#3b6d11;min-height:28px;display:flex;align-items:center;justify-content:center}
.bottle{width:100%;max-width:120px}
.coll-lbl{font-size:10px;color:#5f5e5a;text-align:center}
.coll-val{font-size:12px;font-weight:700;color:#854f0b;text-align:center;min-height:16px}
.btn{display:block;width:100%;max-width:260px;margin:0 auto 10px;padding:11px;background:#1d9e75;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer}
.btn:active{background:#0f6e56}
.btn:disabled{background:#9fe1cb;cursor:default}
.results{background:#fff;border:1px solid #d3d1c7;border-radius:8px;padding:10px;margin-top:6px;display:none}
.results.show{display:block}
.results h2{font-size:12px;font-weight:600;margin-bottom:6px}
table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:8px}
th{background:#eaf3de;color:#27500a;padding:5px 6px;text-align:left;font-weight:600}
td{padding:5px 6px;border-bottom:1px solid #eee}
.concl{background:#eaf3de;border-left:3px solid #639922;padding:7px 9px;border-radius:4px;font-size:11px;line-height:1.5;color:#173404;display:none}
.note{font-size:10px;color:#5f5e5a;text-align:center;margin-top:8px;font-style:italic}
</style>
</head>
<body>
<h1>${c.titre}</h1>
<div class="setup">
  <div class="col">
    <div class="lbl">${c.labelGauche}</div>
    <svg class="bottle" viewBox="0 0 100 165" xmlns="http://www.w3.org/2000/svg">
      <circle id="dg1" cx="35" cy="8" r="4" fill="#3B8BD4" opacity="0"/>
      <circle id="dg2" cx="55" cy="5" r="3.5" fill="#3B8BD4" opacity="0"/>
      <circle id="dg3" cx="45" cy="11" r="3" fill="#3B8BD4" opacity="0"/>
      <rect x="20" y="20" width="60" height="90" rx="4" fill="#e8e4d8" stroke="#b4b2a9" stroke-width="1.5"/>
      <rect x="22" y="55" width="56" height="53" rx="2" fill="${c.soilColorGauche}" opacity="0.75"/>
      ${c.vegGauche ? `
      <ellipse cx="35" cy="55" rx="7" ry="4" fill="#3b6d11" opacity="0.8"/>
      <ellipse cx="55" cy="52" rx="8" ry="4" fill="#3b6d11" opacity="0.8"/>
      <ellipse cx="70" cy="55" rx="6" ry="3.5" fill="#3b6d11" opacity="0.7"/>
      <line x1="35" y1="55" x2="35" y2="68" stroke="#5a3e10" stroke-width="1.5"/>
      <line x1="55" y1="52" x2="55" y2="68" stroke="#5a3e10" stroke-width="1.5"/>
      <line x1="70" y1="55" x2="70" y2="68" stroke="#5a3e10" stroke-width="1.5"/>
      ` : ""}
      <rect id="wg" x="22" y="45" width="56" height="10" rx="2" fill="#3B8BD4" opacity="0"/>
      <rect x="44" y="110" width="12" height="16" fill="#c8c4b8" stroke="#b4b2a9" stroke-width="1"/>
      <text x="50" y="140" text-anchor="middle" font-size="9" fill="#5f5e5a">${c.descGauche}</text>
    </svg>
    <svg width="80" height="48" viewBox="0 0 80 48" xmlns="http://www.w3.org/2000/svg">
      <rect x="10" y="4" width="60" height="38" rx="4" fill="#f0ece0" stroke="#b4b2a9" stroke-width="1.5"/>
      <rect id="pg" x="11" y="42" width="58" height="0" rx="2" fill="${c.soilColorGauche}" opacity="0.8"/>
    </svg>
    <div class="coll-lbl">Récipient collecte</div>
    <div class="coll-val" id="vg">—</div>
  </div>

  <div class="col">
    <div class="lbl">${c.labelDroit}</div>
    <svg class="bottle" viewBox="0 0 100 165" xmlns="http://www.w3.org/2000/svg">
      <circle id="dd1" cx="35" cy="8" r="4" fill="#3B8BD4" opacity="0"/>
      <circle id="dd2" cx="55" cy="5" r="3.5" fill="#3B8BD4" opacity="0"/>
      <circle id="dd3" cx="45" cy="11" r="3" fill="#3B8BD4" opacity="0"/>
      <rect x="20" y="20" width="60" height="90" rx="4" fill="#e8e4d8" stroke="#b4b2a9" stroke-width="1.5" ${inclineTransform}/>
      <rect x="22" y="55" width="56" height="53" rx="2" fill="${c.soilColorDroit}" opacity="0.75" ${inclineTransform}/>
      <rect id="wd" x="22" y="45" width="56" height="10" rx="2" fill="#3B8BD4" opacity="0"/>
      <rect x="44" y="110" width="12" height="16" fill="#c8c4b8" stroke="#b4b2a9" stroke-width="1" ${inclineTransform}/>
      <text x="50" y="140" text-anchor="middle" font-size="9" fill="#5f5e5a">${c.descDroit}</text>
    </svg>
    <svg width="80" height="48" viewBox="0 0 80 48" xmlns="http://www.w3.org/2000/svg">
      <rect x="10" y="4" width="60" height="38" rx="4" fill="#f0ece0" stroke="#b4b2a9" stroke-width="1.5"/>
      <rect id="pd" x="11" y="42" width="58" height="0" rx="2" fill="${c.soilColorDroit}" opacity="0.8"/>
    </svg>
    <div class="coll-lbl">Récipient collecte</div>
    <div class="coll-val" id="vd">—</div>
  </div>
</div>

<button class="btn" id="btn" onclick="run()">Verser 100 ml d'eau</button>

<div class="results" id="results">
  <h2>Résultats</h2>
  <table>
    <tr><th>Configuration</th><th>Particules</th><th>Eau</th></tr>
    <tr><td>${c.labelGauche}</td><td id="rg">—</td><td id="og">—</td></tr>
    <tr><td>${c.labelDroit}</td><td id="rd">—</td><td id="od">—</td></tr>
  </table>
  <div class="concl" id="concl"><strong>Conclusion : </strong>${c.conclusionFr}</div>
</div>
<p class="note">Décris tes observations dans le chat avant de passer à l'analyse.</p>

<script>
var done=false;
var G=${c.resultatGauche}, D=${c.resultatDroit};
function anim(ids,delay){ids.forEach(function(id,i){setTimeout(function(){var e=document.getElementById(id);if(e){e.style.opacity='1';e.style.transition='transform 0.6s ease-in,opacity 0.6s';e.style.transform='translateY(55px)';setTimeout(function(){e.style.opacity='0';},500);}},delay+i*150);})}
function run(){
  if(done)return; done=true;
  var btn=document.getElementById('btn'); btn.disabled=true; btn.textContent='Expérience en cours\u2026';
  anim(['dg1','dg2','dg3'],0);
  anim(['dd1','dd2','dd3'],100);
  setTimeout(function(){
    var wg=document.getElementById('wg'),wd=document.getElementById('wd');
    if(wg){wg.style.opacity='0.55';wg.style.transition='opacity 0.4s';}
    if(wd){wd.style.opacity='0.55';wd.style.transition='opacity 0.4s';}
  },600);
  setTimeout(function(){
    var pg=document.getElementById('pg'),pd=document.getElementById('pd');
    if(pg){pg.style.height=(G*0.34)+'px';pg.style.transition='height 1.2s ease-out';}
    if(pd){pd.style.height=(D*0.17)+'px';pd.style.transition='height 1.2s ease-out';}
  },950);
  setTimeout(function(){
    document.getElementById('vg').textContent=G+' unités';
    document.getElementById('vd').textContent=D+' unités';
    document.getElementById('rg').textContent=G+' unités';
    document.getElementById('rd').textContent=D+' unités';
    document.getElementById('og').textContent=G<20?'Eau claire':'Eau trouble';
    document.getElementById('od').textContent=D>50?'Eau très trouble':'Eau trouble';
    document.getElementById('results').classList.add('show');
    btn.textContent='Expérience terminée';
    setTimeout(function(){document.getElementById('concl').style.display='block';},1400);
  },2300);
}
</script>
</body>
</html>`;
}
```

### Create `scripts/src/inject-sims.ts`

```typescript
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { tpFiches } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { buildSolDegradationSim, type SolVariant } from "./sims/sol-degradation";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema: { tpFiches } });

async function injectSims() {
  const variants: Array<[string, SolVariant]> = [
    ["CI-TP-SVT-3E-15", "pente"],
    ["CI-TP-SVT-3E-16", "nature"],
    ["CI-TP-SVT-3E-17", "couvert"],
  ];

  for (const [id, variant] of variants) {
    const html = buildSolDegradationSim(variant);
    await db.update(tpFiches).set({ customSimHtml: html }).where(eq(tpFiches.id, id));
    console.log(`✓ ${id} — ${html.length} bytes injected`);
  }

  await pool.end();
  console.log("✅ Sims injected.");
}

injectSims().catch((err) => { console.error(err); process.exit(1); });
```

Add to `scripts/package.json` scripts:
```json
"inject-sims": "tsx ./src/inject-sims.ts"
```

Run after migrate-stage3:
```
pnpm --filter @workspace/scripts run inject-sims
```

---

## PART 5 — VIRTUALLAB REACT COMPONENT

Build inside the existing React + Vite frontend package.

### File: `[frontend-package]/src/components/VirtualLab/VirtualLab.tsx`

```tsx
import { useState, useEffect, useRef, useCallback } from "react";

type Phase = "prediction" | "observation" | "analyse";

const PHASE_LABELS: Record<Phase, string> = {
  prediction: "Prédiction",
  observation: "Observation",
  analyse: "Analyse",
};

const PHASE_ORDER: Phase[] = ["prediction", "observation", "analyse"];

interface TpStart {
  sessionId: string;
  currentPhase: Phase;
  phasePrompt: string;
  tpTitre: string;
  phetSimUrl?: string | null;
  customSimRequired: boolean;
}

interface ChatMsg { role: "user" | "assistant"; content: string; }

interface Props {
  tpFicheId: string;
  studentId: string;
  apiBase?: string;
}

export function VirtualLab({ tpFicheId, studentId, apiBase = "/api" }: Props) {
  const [session, setSession] = useState<TpStart | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("prediction");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [complete, setComplete] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch(`${apiBase}/tp/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, tpFicheId }),
    })
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((data: TpStart) => {
        setSession(data);
        setSessionId(data.sessionId);
        setPhase(data.currentPhase);
        setMessages([{ role: "assistant", content: data.phasePrompt }]);
      })
      .catch(() => setError("Impossible de démarrer le TP. Vérifie ta connexion."));
  }, [tpFicheId, studentId, apiBase]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = useCallback(async () => {
    if (!input.trim() || !sessionId || streaming) return;
    const text = input.trim();
    setInput("");
    setMessages((m) => [...m, { role: "user", content: text }]);
    setStreaming(true);
    setMessages((m) => [...m, { role: "assistant", content: "" }]);
    let buf = "";
    try {
      const res = await fetch(`${apiBase}/tp/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message: text }),
      });
      if (!res.ok) throw new Error();
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of dec.decode(value, { stream: true }).split("\n")) {
          if (!line.startsWith("data: ")) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.type === "token") {
              buf += ev.delta;
              setMessages((m) => {
                const u = [...m];
                u[u.length - 1] = { role: "assistant", content: buf };
                return u;
              });
            }
          } catch { /* skip */ }
        }
      }
    } catch {
      setMessages((m) => [...m.slice(0, -1), { role: "assistant", content: "Une erreur s'est produite. Réessaie." }]);
    } finally {
      setStreaming(false);
      inputRef.current?.focus();
    }
  }, [input, sessionId, streaming, apiBase]);

  const advancePhase = useCallback(async () => {
    if (!sessionId || advancing) return;
    setAdvancing(true);
    try {
      const res = await fetch(`${apiBase}/tp/advance-phase`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json();
      if (data.isComplete) {
        setComplete(true);
        setMessages((m) => [...m, { role: "assistant", content: "Le TP est terminé. Tu as complété les trois phases. Excellent travail !" }]);
      } else if (data.nextPhase) {
        setPhase(data.nextPhase as Phase);
        if (data.phasePrompt) setMessages((m) => [...m, { role: "assistant", content: data.phasePrompt }]);
      }
    } catch {
      setError("Impossible de passer à la phase suivante.");
    } finally {
      setAdvancing(false);
    }
  }, [sessionId, advancing, apiBase]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  if (error) return <div className="flex items-center justify-center h-48 text-sm text-red-600 px-4 text-center">{error}</div>;
  if (!session) return <div className="flex items-center justify-center h-48 text-sm text-gray-500">Chargement du TP…</div>;

  const phaseIdx = PHASE_ORDER.indexOf(phase);

  return (
    <div className="flex flex-col h-screen max-h-screen bg-gray-50">
      {/* Phase indicator */}
      <div className="flex items-center gap-2 px-3 py-2 bg-white border-b border-gray-200 shrink-0 flex-wrap">
        <span className="text-xs text-gray-500 mr-1">Phase :</span>
        {PHASE_ORDER.map((p, i) => (
          <div key={p} className="flex items-center gap-1.5">
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
              i === phaseIdx ? "bg-green-700 text-white" :
              i < phaseIdx ? "bg-green-200 text-green-800" :
              "bg-gray-100 text-gray-400"
            }`}>{PHASE_LABELS[p]}</span>
            {i < 2 && <span className="text-gray-300 text-xs">›</span>}
          </div>
        ))}
      </div>

      {/* Simulation */}
      <div className="shrink-0 bg-white border-b border-gray-200 relative" style={{ height: "44vh" }}>
        {session.phetSimUrl ? (
          <>
            <iframe
              src={session.phetSimUrl}
              className="w-full h-full border-0"
              title={session.tpTitre}
              sandbox="allow-scripts allow-same-origin"
              allow="fullscreen"
            />
            {/* CC BY 4.0 attribution — required for all PhET embeds */}
            <div className="absolute bottom-0 left-0 right-0 bg-white/90 text-center py-0.5 text-xs text-gray-500">
              PhET Interactive Simulations — Université du Colorado Boulder (CC BY 4.0)
            </div>
          </>
        ) : (
          <iframe
            src={`${apiBase}/tp/${tpFicheId}/sim`}
            className="w-full h-full border-0"
            title={session.tpTitre}
            sandbox="allow-scripts"
          />
        )}
      </div>

      {/* Chat */}
      <div className="flex flex-col flex-1 min-h-0">
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] text-sm px-3 py-2 rounded-2xl leading-relaxed ${
                msg.role === "user"
                  ? "bg-green-700 text-white rounded-br-sm"
                  : "bg-white border border-gray-200 text-gray-800 rounded-bl-sm"
              }`}>
                {msg.content || (streaming && i === messages.length - 1 ? "…" : "")}
              </div>
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        {!complete && (
          <div className="shrink-0 px-3 pb-3 pt-2 bg-white border-t border-gray-200 space-y-2">
            <div className="flex gap-2 items-end">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKey}
                placeholder="Écris ta réponse…"
                rows={2}
                disabled={streaming}
                lang="fr"
                spellCheck
                className="flex-1 resize-none rounded-xl border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:border-green-600 disabled:opacity-50"
              />
              <button
                onClick={sendMessage}
                disabled={!input.trim() || streaming}
                className="shrink-0 bg-green-700 text-white rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-40 active:bg-green-800"
              >
                Envoyer
              </button>
            </div>
            <button
              onClick={advancePhase}
              disabled={advancing || streaming}
              className="w-full text-xs text-green-700 border border-green-300 rounded-xl py-2 font-medium disabled:opacity-40 active:bg-green-50"
            >
              {advancing ? "Changement de phase…" :
               phase === "analyse" ? "Terminer le TP" :
               "Passer à la phase suivante →"}
            </button>
          </div>
        )}

        {complete && (
          <div className="shrink-0 px-3 pb-4 pt-2 text-center text-sm text-green-700 font-medium">
            TP complété ✓
          </div>
        )}
      </div>
    </div>
  );
}
```

### File: `[frontend-package]/src/components/VirtualLab/index.ts`

```typescript
export { VirtualLab } from "./VirtualLab";
```

---

## PART 6 — PWA SERVICE WORKER

### File: `[frontend-package]/public/sw.js`

```javascript
var CACHE = "edukaci-v1";
var PRECACHE = ["/", "/index.html"];
var SIM_RE = /\/api\/tp\/[^/]+\/sim$/;
var PHET_RE = /phet\.colorado\.edu/;

self.addEventListener("install", function(e) {
  e.waitUntil(caches.open(CACHE).then(function(c) { return c.addAll(PRECACHE); }));
  self.skipWaiting();
});

self.addEventListener("activate", function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(keys.filter(function(k) { return k !== CACHE; }).map(function(k) { return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", function(e) {
  var url = e.request.url;

  // Custom sims and PhET — cache first (immutable content)
  if (SIM_RE.test(url) || PHET_RE.test(url)) {
    e.respondWith(
      caches.open(CACHE).then(function(c) {
        return c.match(e.request).then(function(cached) {
          if (cached) return cached;
          return fetch(e.request).then(function(res) {
            if (res.ok) c.put(e.request, res.clone());
            return res;
          }).catch(function() {
            return new Response("Simulation non disponible hors ligne.", { status: 503 });
          });
        });
      })
    );
    return;
  }

  // API — network first, no cache (session data, PII)
  if (url.includes("/api/")) {
    e.respondWith(
      fetch(e.request).catch(function() {
        return new Response(JSON.stringify({ error: "Pas de connexion." }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        });
      })
    );
    return;
  }

  // App shell — network first, cache fallback
  e.respondWith(fetch(e.request).catch(function() { return caches.match(e.request); }));
});
```

### Register in `[frontend-package]/src/main.tsx`:

Add after the React render call:
```typescript
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((err) => {
      console.warn("SW registration failed:", err);
    });
  });
}
```

### PWA manifest — create if absent: `[frontend-package]/public/manifest.json`

```json
{
  "name": "Edukaci",
  "short_name": "Edukaci",
  "description": "Tuteur Socratique IA — Côte d'Ivoire 3ème",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#f8f6f2",
  "theme_color": "#1d9e75",
  "lang": "fr",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
```

Add `<link rel="manifest" href="/manifest.json">` to the HTML template if absent.
Placeholder green-square PNGs are sufficient for Stage 3.

---

## PART 7 — VERIFICATION CHECKLIST

**Data:**
- [ ] `CI-TP-SVT-3E-01` does not exist in `tp_fiches`
- [ ] `CI-TP-SVT-3E-15/16/17` exist with `custom_sim_required = true`
- [ ] All three have non-null `custom_sim_html` (length > 2000 chars each)
- [ ] Phases JSONB has prediction, observation, analyse on all three

**API:**
```bash
curl -I http://localhost:5000/api/tp/CI-TP-SVT-3E-15/sim
# 200, Content-Type: text/html, Cache-Control: public max-age=604800

curl http://localhost:5000/api/tp/CI-TP-SVT-3E-15/sim | head -3
# <!DOCTYPE html>

curl -s http://localhost:5000/api/tp/CI-TP-PC-3E-01/sim
# {"error":"No custom sim for TP fiche: CI-TP-PC-3E-01"}

curl -X POST http://localhost:5000/api/tp/start \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<uuid>","tpFicheId":"CI-TP-SVT-3E-15"}'
# phetSimUrl: null, customSimRequired: true

curl -X POST http://localhost:5000/api/tp/start \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<uuid>","tpFicheId":"CI-TP-PC-3E-01"}'
# phetSimUrl: non-null, customSimRequired: false
```

**Frontend:**
- [ ] VirtualLab compiles with no TypeScript errors
- [ ] PhET fiche: phetSimUrl loads in iframe, CC BY 4.0 attribution visible
- [ ] Custom sim fiche: `/api/tp/:id/sim` loads in iframe, no attribution strip
- [ ] "Verser l'eau" triggers animation, particles fill after ~2s
- [ ] Conclusion block appears ~1.5s after results table
- [ ] Phase indicator reflects current phase correctly
- [ ] Chat messages render; SSE streaming shows progressive text
- [ ] TP supervisor response ends with a question mark
- [ ] TP supervisor does NOT reveal experimental result in prediction phase
- [ ] "Passer à la phase suivante" advances prediction → observation → analyse
- [ ] "Terminer le TP" marks session complete, shows completion message

**PWA:**
- [ ] `manifest.json` present in public/
- [ ] `sw.js` present in public/
- [ ] Service worker registers in production build (not in dev)
- [ ] `/api/tp/*/sim` appears in Cache Storage after first load (production build)

**Commit when all checks pass:**
```
feat: Stage 3 — virtual lab, PhET integration, TP 15–17 custom sim, VirtualLab component, PWA service worker
```

---

## DESIGN DECISIONS ENCODED IN THIS PROMPT

**VIH TP fiche removed:** The complete DPFC SVT TP fiche corpus (17 fiches)
contains no C02 TP. VIH is a leçon only. CI-TP-SVT-3E-01 was a blueprint
error. Removed via explicit migration to prevent data integrity issues.

**TP 15–17 one architecture, three records:** The experiment variable changes
(slope / soil type / vegetation) but the layout, animation, and interaction
pattern are identical. Each fiche gets its own DB record so the TP supervisor
system prompt, phases, and eventual teacher notes remain fiche-specific.

**Sim served via API, not bundled:** The frontend bundle stays lean. Sims are
cached independently by the service worker. A sim update requires only a DB
update and a service worker cache bust — no frontend redeploy.

**PhET CC BY 4.0 attribution is mandatory in the UI:** Rendered as a fixed
footer inside the sim panel whenever `phetSimUrl` is non-null. This is a
license requirement. Do not make it dismissible.

**Phase advance is student-triggered in MVP pilot:** Teacher-controlled phase
advance is Stage 4 (teacher workspace). In the pilot, the student decides when
to advance. The TP supervisor system prompt constrains what Claude reveals per
phase regardless of who triggers the transition.

**Service worker skipped in Replit dev:** `import.meta.env.PROD` gate prevents
registration inside the Replit iframe context where it produces confusing
caching behavior during development.

---

*Edukaci Stage 3 Replit Agent Prompt v1.0*
*March 2026 — extends Stage 1/2 pnpm monorepo*
*Railway EU (Belgium / GCP eu-west) — ARTCI compliant*
