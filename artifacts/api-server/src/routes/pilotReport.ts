import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  students, schools, assessments, assessmentQuestions,
  assessmentResponses, sessions,
} from "@workspace/db/schema";
import { eq, count, sql } from "drizzle-orm";

const router: IRouter = Router();

async function buildReportData() {
  const studentRows = await db
    .select({
      studentId: students.id,
      studentName: students.fullName,
      gender: students.gender,
      schoolName: schools.name,
      district: schools.district,
    })
    .from(students)
    .innerJoin(schools, eq(students.schoolId, schools.id));

  const sessionCounts = await db
    .select({
      studentId: sessions.studentId,
      sessionsCount: count(),
    })
    .from(sessions)
    .groupBy(sessions.studentId);

  const sessionMap = new Map(
    sessionCounts.map((s) => [s.studentId, Number(s.sessionsCount)])
  );

  const preScores = await db.execute(sql`
    SELECT ar.student_id,
           100.0 * SUM(COALESCE(ar.score_awarded, 0)) / NULLIF(SUM(ar.max_score), 0) AS score_pct
    FROM assessment_responses ar
    INNER JOIN assessments a ON a.id = ar.assessment_id
    WHERE a.type = 'pre_pilot'
    GROUP BY ar.student_id
  `);

  const postScores = await db.execute(sql`
    SELECT ar.student_id,
           100.0 * SUM(COALESCE(ar.score_awarded, 0)) / NULLIF(SUM(ar.max_score), 0) AS score_pct
    FROM assessment_responses ar
    INNER JOIN assessments a ON a.id = ar.assessment_id
    WHERE a.type = 'post_pilot'
    GROUP BY ar.student_id
  `);

  const preMap = new Map<string, number>(
    (preScores.rows as Array<{ student_id: string; score_pct: string }>).map(
      (r) => [r.student_id, parseFloat(r.score_pct)]
    )
  );
  const postMap = new Map<string, number>(
    (postScores.rows as Array<{ student_id: string; score_pct: string }>).map(
      (r) => [r.student_id, parseFloat(r.score_pct)]
    )
  );

  const rows = studentRows.map((s) => {
    const pre = preMap.get(s.studentId) ?? null;
    const post = postMap.get(s.studentId) ?? null;
    const delta = pre !== null && post !== null ? post - pre : null;
    return {
      studentId: s.studentId,
      studentName: s.studentName,
      gender: s.gender ?? null,
      schoolName: s.schoolName,
      district: s.district,
      className: null as string | null,
      sessionsCount: sessionMap.get(s.studentId) ?? 0,
      preScore: pre !== null ? Math.round(pre * 10) / 10 : null,
      postScore: post !== null ? Math.round(post * 10) / 10 : null,
      delta: delta !== null ? Math.round(delta * 10) / 10 : null,
    };
  });

  const femaleCount = rows.filter((r) => r.gender === "F").length;
  const maleCount = rows.filter((r) => r.gender === "M").length;
  const unknownGenderCount = rows.filter((r) => !r.gender).length;
  const withBoth = rows.filter((r) => r.preScore !== null && r.postScore !== null);

  const avgDelta =
    withBoth.length > 0
      ? Math.round(
          (withBoth.reduce((s, r) => s + r.delta!, 0) / withBoth.length) * 10
        ) / 10
      : null;
  const avgPre =
    withBoth.length > 0
      ? Math.round(
          (withBoth.reduce((s, r) => s + r.preScore!, 0) / withBoth.length) * 10
        ) / 10
      : null;
  const avgPost =
    withBoth.length > 0
      ? Math.round(
          (withBoth.reduce((s, r) => s + r.postScore!, 0) / withBoth.length) * 10
        ) / 10
      : null;
  const avgSessions =
    rows.length > 0
      ? Math.round(
          (rows.reduce((s, r) => s + r.sessionsCount, 0) / rows.length) * 10
        ) / 10
      : 0;

  return {
    generatedAt: new Date().toISOString(),
    pilotDurationDays: null as number | null,
    totalStudents: rows.length,
    femaleCount,
    maleCount,
    unknownGenderCount,
    studentsWithBothScores: withBoth.length,
    averageDelta: avgDelta,
    averagePreScore: avgPre,
    averagePostScore: avgPost,
    averageSessionsPerStudent: avgSessions,
    rows,
  };
}

// ─── GET /api/pilot/report ────────────────────────────────────────────────────
router.get("/report", async (_req, res) => {
  try {
    res.json(await buildReportData());
  } catch (err) {
    res.status(500).json({ error: "Failed to generate report data" });
  }
});

// ─── GET /api/pilot/report/csv ────────────────────────────────────────────────
router.get("/report/csv", async (_req, res) => {
  try {
    const data = await buildReportData();
    const header = [
      "Nom de l'élève", "Sexe", "École", "Quartier", "Classe",
      "Sessions", "Score pré-pilote (%)", "Score post-pilote (%)", "Delta (%)",
    ].join(",");

    const rows = data.rows.map((r) =>
      [
        `"${r.studentName}"`,
        r.gender ?? "",
        `"${r.schoolName}"`,
        `"${r.district}"`,
        r.className ?? "",
        r.sessionsCount,
        r.preScore ?? "",
        r.postScore ?? "",
        r.delta ?? "",
      ].join(",")
    );

    const csv = [header, ...rows].join("\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8")
      .setHeader(
        "Content-Disposition",
        `attachment; filename="edukaci-pilot-report-${new Date().toISOString().slice(0, 10)}.csv"`
      )
      .send("\uFEFF" + csv);
  } catch (err) {
    res.status(500).json({ error: "Failed to generate CSV" });
  }
});

// ─── GET /api/pilot/report/print ──────────────────────────────────────────────
router.get("/report/print", async (_req, res) => {
  try {
    const d = await buildReportData();
    const date = new Date().toLocaleDateString("fr-FR", {
      year: "numeric", month: "long", day: "numeric",
    });

    const deltaSymbol = (v: number | null) => {
      if (v === null) return "—";
      if (v > 0) return `+${v}%`;
      if (v < 0) return `${v}%`;
      return "0%";
    };
    const pct = (v: number | null) => (v === null ? "—" : `${v}%`);
    const genderLabel = (g: string | null) =>
      g === "F" ? "Fille" : g === "M" ? "Garçon" : "—";

    const fRows = d.rows.filter((r) => r.gender === "F" && r.preScore !== null);
    const fAvgPre = fRows.length > 0
      ? Math.round(fRows.reduce((s, r) => s + r.preScore!, 0) / fRows.length * 10) / 10
      : null;
    const fPostRows = d.rows.filter((r) => r.gender === "F" && r.postScore !== null);
    const fAvgPost = fPostRows.length > 0
      ? Math.round(fPostRows.reduce((s, r) => s + r.postScore!, 0) / fPostRows.length * 10) / 10
      : null;

    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>Rapport Pilote Edukaci — ${date}</title>
<style>
@page { size: A4; margin: 2cm; }
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,sans-serif;font-size:11px;color:#111;line-height:1.5}
h1{font-size:18px;font-weight:bold;margin-bottom:4px}
h2{font-size:13px;font-weight:bold;margin:20px 0 6px;border-bottom:1.5px solid #1d9e75;padding-bottom:3px;color:#0f6e56}
h3{font-size:11px;font-weight:bold;margin:12px 0 4px;color:#333}
.header{margin-bottom:20px}
.subtitle{font-size:12px;color:#555;margin-bottom:4px}
.meta{font-size:10px;color:#888;margin-top:8px}
.kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0}
.kpi{background:#f0faf5;border:1px solid #9fe1cb;border-radius:6px;padding:8px 10px}
.kpi-val{font-size:22px;font-weight:bold;color:#0f6e56;display:block}
.kpi-lbl{font-size:9px;color:#555;display:block;margin-top:2px}
table{width:100%;border-collapse:collapse;margin-top:6px;font-size:10px}
th{background:#1d9e75;color:#fff;padding:5px 6px;text-align:left;font-weight:bold}
td{padding:4px 6px;border-bottom:1px solid #e0e0e0}
tr:nth-child(even){background:#f8fdf9}
.pos{color:#0f6e56;font-weight:bold}
.neg{color:#a32d2d}
.neu{color:#555}
.en{color:#888;font-size:9px;font-style:italic}
.note{background:#fffbea;border-left:3px solid #EF9F27;padding:6px 8px;font-size:10px;margin:8px 0}
@media print{
  .no-print{display:none}
  body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
</style>
</head>
<body>
<div class="header">
  <h1>Rapport d'Impact Pilote — Edukaci</h1>
  <div class="subtitle">Programme pilote : Côte d'Ivoire, Abidjan — 3ème (Préparation BEPC)</div>
  <div class="subtitle en">Pilot impact report — Côte d'Ivoire, Abidjan — Grade 9 (BEPC preparation)</div>
  <div class="meta">Généré le ${date} · Confidentiel — Usage interne</div>
</div>

<h2>Indicateurs clés / Key Performance Indicators</h2>
<div class="kpi-grid">
  <div class="kpi">
    <span class="kpi-val">${d.totalStudents}</span>
    <span class="kpi-lbl">Élèves participants<br><em class="en">Participating students</em></span>
  </div>
  <div class="kpi">
    <span class="kpi-val">${d.averageDelta !== null ? "+" + d.averageDelta + "%" : "—"}</span>
    <span class="kpi-lbl">Amélioration moyenne<br><em class="en">Average improvement</em></span>
  </div>
  <div class="kpi">
    <span class="kpi-val">${d.averageSessionsPerStudent}</span>
    <span class="kpi-lbl">Sessions / élève (moy.)<br><em class="en">Sessions per student (avg)</em></span>
  </div>
  <div class="kpi">
    <span class="kpi-val">${d.studentsWithBothScores}</span>
    <span class="kpi-lbl">Évalués pré+post<br><em class="en">Pre+post assessed</em></span>
  </div>
</div>

<h2>Données par genre / Gender-disaggregated data</h2>
<table>
  <tr><th>Groupe</th><th>Effectif</th><th>Score pré (%)</th><th>Score post (%)</th><th>Delta</th></tr>
  <tr>
    <td>Filles (F)</td>
    <td>${d.femaleCount}</td>
    <td>${pct(fAvgPre)}</td>
    <td>${pct(fAvgPost)}</td>
    <td>—</td>
  </tr>
  <tr>
    <td>Garçons (M)</td>
    <td>${d.maleCount}</td>
    <td>—</td><td>—</td><td>—</td>
  </tr>
  <tr>
    <td>Non renseigné</td>
    <td>${d.unknownGenderCount}</td>
    <td colspan="3" style="color:#888">Données de genre non renseignées à l'inscription</td>
  </tr>
</table>
${d.unknownGenderCount > 0
  ? `<div class="note">⚠ ${d.unknownGenderCount} élève(s) sans données de genre. Compléter lors de la prochaine session d'inscription pour satisfaire les exigences des bailleurs de fonds (AFD, UNICEF).</div>`
  : ""}

<h2>Résultats individuels / Individual results</h2>
<table>
  <tr>
    <th>Nom</th><th>Sexe</th><th>École</th><th>Quartier</th>
    <th>Sessions</th><th>Pré (%)</th><th>Post (%)</th><th>Delta</th>
  </tr>
  ${d.rows.map((r) => `
  <tr>
    <td>${r.studentName}</td>
    <td>${genderLabel(r.gender)}</td>
    <td>${r.schoolName}</td>
    <td>${r.district}</td>
    <td>${r.sessionsCount}</td>
    <td>${pct(r.preScore)}</td>
    <td>${pct(r.postScore)}</td>
    <td class="${r.delta !== null ? (r.delta > 0 ? "pos" : r.delta < 0 ? "neg" : "neu") : "neu"}">${deltaSymbol(r.delta)}</td>
  </tr>`).join("")}
</table>

<div style="margin-top:24px;font-size:9px;color:#aaa">
  Edukaci — Tuteur Socratique IA | Beachhead : Côte d'Ivoire | Hébergement : Railway EU (Belgique / GCP eu-west) | ARTCI Loi n°2013-450
</div>
</body>
</html>`;

    res.setHeader("Content-Type", "text/html; charset=utf-8")
      .setHeader("Cache-Control", "no-cache")
      .send(html);
  } catch (err) {
    res.status(500).json({ error: "Failed to generate report" });
  }
});

export default router;
