import { db, pool } from "@workspace/db";
import { tpFiches } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

async function migrate() {
  console.log("Stage 3 migration: removing orphaned VIH TP fiche...");

  await db.delete(tpFiches).where(eq(tpFiches.id, "CI-TP-SVT-3E-01"));
  console.log("✓ CI-TP-SVT-3E-01 deleted");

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

  console.log("✓ TP 15–17 seeded (customSimHtml pending inject-sims)");
  await pool.end();
  console.log("✅ Stage 3 migration complete.");
}

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});
