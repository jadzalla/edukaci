import { db, pool } from "@workspace/db";
import { lecons } from "@workspace/db/schema";
import { sql } from "drizzle-orm";

interface LeconRow {
  id: string;
  competenceId: string;
  leconNumero: number;
  leconTitre: string;
  theme: string;
  seancesCount: number;
  situationApprentissage: string;
  habilitesContenus: Array<{ habilete: string; contenu: string }>;
  criteresEvaluation: string[];
  ressources: string[];
}

const MISSING_LECONS: LeconRow[] = [
  // ─── SVT C01 — Nutrition chez l'Homme ─────────────────────────────────────
  {
    id: "CI-SVT-3E-C01-L01",
    competenceId: "CI-SVT-3E-C01",
    leconNumero: 1,
    leconTitre: "Alimentation et nutriments",
    theme: "Nutrition humaine",
    seancesCount: 2,
    situationApprentissage: "Au collège de Bouaké, la cantine scolaire vient de renouveler son menu. Kofi remarque que certains de ses camarades tombent souvent malades. Il se demande si leur alimentation est suffisamment équilibrée et veut comprendre la différence entre un aliment et un nutriment.",
    habilitesContenus: [
      { habilete: "Distinguer", contenu: "les aliments et les nutriments" },
      { habilete: "Classer", contenu: "les nutriments selon leur rôle (énergétique, plastique, fonctionnel)" },
      { habilete: "Identifier", contenu: "les caractéristiques d'une alimentation équilibrée" },
      { habilete: "Énoncer", contenu: "les conséquences d'une alimentation déséquilibrée" },
    ],
    criteresEvaluation: [
      "L'élève distingue aliment et nutriment avec précision",
      "L'élève classe correctement les nutriments selon leur rôle",
      "L'élève justifie les critères d'une alimentation équilibrée",
    ],
    ressources: ["Tableau des groupes d'aliments", "Documents sur la malnutrition en Côte d'Ivoire"],
  },
  {
    id: "CI-SVT-3E-C01-L02",
    competenceId: "CI-SVT-3E-C01",
    leconNumero: 2,
    leconTitre: "La digestion des aliments",
    theme: "Nutrition humaine",
    seancesCount: 2,
    situationApprentissage: "Après le repas de la fête du Dipri à Gomon, Adjoua se plaint de maux de ventre et se demande ce qui se passe dans son organisme après qu'elle a mangé du foutou et de la soupe de poisson.",
    habilitesContenus: [
      { habilete: "Décrire", contenu: "les étapes de la digestion mécanique et chimique" },
      { habilete: "Identifier", contenu: "les organes du tube digestif et leurs rôles" },
      { habilete: "Expliquer", contenu: "le rôle des enzymes digestives" },
      { habilete: "Schématiser", contenu: "le trajet des aliments dans le tube digestif" },
    ],
    criteresEvaluation: [
      "L'élève décrit correctement les transformations mécaniques et chimiques des aliments",
      "L'élève identifie les organes impliqués et leur rôle dans la digestion",
      "L'élève explique le rôle des sucs digestifs et des enzymes",
    ],
    ressources: ["Schéma du tube digestif", "Documents sur les sucs digestifs et enzymes"],
  },
  {
    id: "CI-SVT-3E-C01-L03",
    competenceId: "CI-SVT-3E-C01",
    leconNumero: 3,
    leconTitre: "Absorption intestinale et transport des nutriments",
    theme: "Nutrition humaine",
    seancesCount: 2,
    situationApprentissage: "Le docteur Yao explique à ses patients du CHU de Cocody qu'une personne souffrant de malabsorption intestinale peut être bien nourrie et rester en déficit nutritif. Les élèves veulent comprendre comment les nutriments passent de l'intestin au sang.",
    habilitesContenus: [
      { habilete: "Expliquer", contenu: "le mécanisme de l'absorption intestinale" },
      { habilete: "Décrire", contenu: "la structure de la muqueuse intestinale (villosités)" },
      { habilete: "Expliquer", contenu: "le transport des nutriments par le sang et la lymphe" },
      { habilete: "Relier", contenu: "absorption intestinale et besoins de l'organisme" },
    ],
    criteresEvaluation: [
      "L'élève explique le passage des nutriments à travers la paroi intestinale",
      "L'élève décrit le rôle des villosités intestinales",
      "L'élève distingue les voies sanguine et lymphatique dans le transport des nutriments",
    ],
    ressources: ["Schéma de la muqueuse intestinale", "Documents sur la circulation sanguine et lymphatique"],
  },

  // ─── SVT C02 — Reproduction humaine et VIH (L01 manquante) ──────────────
  {
    id: "CI-SVT-3E-C02-L01",
    competenceId: "CI-SVT-3E-C02",
    leconNumero: 1,
    leconTitre: "La reproduction humaine",
    theme: "Reproduction et santé",
    seancesCount: 2,
    situationApprentissage: "Au Lycée Moderne d'Abidjan, le professeur de SVT organise une séance de sensibilisation sur la santé reproductive. Les élèves de 3ème posent des questions sur la façon dont la vie humaine commence et comment le corps se prépare à la reproduction.",
    habilitesContenus: [
      { habilete: "Décrire", contenu: "les appareils reproducteurs masculin et féminin" },
      { habilete: "Expliquer", contenu: "la production des gamètes (spermatogenèse et ovogenèse)" },
      { habilete: "Décrire", contenu: "la fécondation et les premières étapes du développement embryonnaire" },
      { habilete: "Expliquer", contenu: "le cycle menstruel et sa régulation hormonale" },
    ],
    criteresEvaluation: [
      "L'élève décrit les organes reproducteurs et leurs fonctions",
      "L'élève explique le processus de la fécondation",
      "L'élève relie les hormones aux étapes du cycle menstruel",
    ],
    ressources: ["Schémas des appareils reproducteurs", "Documents sur le cycle menstruel"],
  },

  // ─── SVT C03 — Relations sols-plantes ────────────────────────────────────
  {
    id: "CI-SVT-3E-C03-L01",
    competenceId: "CI-SVT-3E-C03",
    leconNumero: 1,
    leconTitre: "Les composantes et la structure du sol",
    theme: "Relations sols-plantes",
    seancesCount: 2,
    situationApprentissage: "Dans la région de Korhogo, les agriculteurs remarquent que leurs champs de coton produisent moins chaque année. L'agronome du village leur explique que tout dépend de la qualité du sol. Les élèves du collège voisin décident d'analyser le sol de leur jardin scolaire.",
    habilitesContenus: [
      { habilete: "Identifier", contenu: "les composantes minérales, organiques et vivantes du sol" },
      { habilete: "Décrire", contenu: "le profil pédologique (horizons du sol)" },
      { habilete: "Expliquer", contenu: "la formation de l'humus et son importance" },
      { habilete: "Relier", contenu: "la structure du sol et sa fertilité" },
    ],
    criteresEvaluation: [
      "L'élève identifie et décrit les composantes du sol",
      "L'élève explique la formation et le rôle de l'humus",
      "L'élève relie la texture du sol à sa capacité de rétention d'eau",
    ],
    ressources: ["Échantillons de sols", "Schéma d'un profil pédologique"],
  },
  {
    id: "CI-SVT-3E-C03-L02",
    competenceId: "CI-SVT-3E-C03",
    leconNumero: 2,
    leconTitre: "Nutrition minérale des plantes",
    theme: "Relations sols-plantes",
    seancesCount: 2,
    situationApprentissage: "À Man, un agriculteur cultive du cacao sur deux parcelles identiques. Sur la première, il applique de l'engrais ; sur la seconde, non. Les plantes de la première parcelle sont beaucoup plus vigoureuses. Les élèves veulent comprendre pourquoi les plantes ont besoin des éléments du sol.",
    habilitesContenus: [
      { habilete: "Identifier", contenu: "les éléments minéraux nécessaires aux plantes (N, P, K…)" },
      { habilete: "Expliquer", contenu: "l'absorption de l'eau et des sels minéraux par les racines" },
      { habilete: "Décrire", contenu: "le rôle des poils absorbants" },
      { habilete: "Relier", contenu: "la fertilité du sol et la croissance des plantes" },
    ],
    criteresEvaluation: [
      "L'élève explique comment les racines absorbent l'eau et les sels minéraux",
      "L'élève identifie les éléments minéraux indispensables à la croissance végétale",
      "L'élève relie la composition du sol aux besoins nutritifs des plantes",
    ],
    ressources: ["Schéma d'une racine avec poils absorbants", "Tableau des éléments minéraux et leur rôle"],
  },

  // ─── SVT C04 — Dégradation, protection et amélioration des sols ──────────
  {
    id: "CI-SVT-3E-C04-L01",
    competenceId: "CI-SVT-3E-C04",
    leconNumero: 1,
    leconTitre: "La dégradation des sols",
    theme: "Dégradation et protection des sols",
    seancesCount: 2,
    situationApprentissage: "Dans la région de Daloa, après les fortes pluies de mai, les habitants observent que la terre emportée colore les rivières en rouge. Les champs en pente perdent de plus en plus de leur couche de terre fertile. Le chef du village demande aux jeunes d'étudier ce phénomène.",
    habilitesContenus: [
      { habilete: "Identifier", contenu: "les facteurs de dégradation des sols (érosion hydrique, éolienne, surexploitation)" },
      { habilete: "Expliquer", contenu: "les mécanismes de l'érosion hydrique et éolienne" },
      { habilete: "Analyser", contenu: "l'impact des activités humaines sur la dégradation des sols" },
      { habilete: "Énoncer", contenu: "les conséquences de la dégradation des sols sur l'agriculture ivoirienne" },
    ],
    criteresEvaluation: [
      "L'élève identifie et explique les principales causes de dégradation des sols",
      "L'élève analyse l'impact de la déforestation et de la surexploitation sur les sols ivoiriens",
      "L'élève évalue les conséquences économiques et alimentaires de l'érosion",
    ],
    ressources: ["Photos d'érosion en Côte d'Ivoire", "Documents sur la déforestation en Côte d'Ivoire"],
  },
  {
    id: "CI-SVT-3E-C04-L02",
    competenceId: "CI-SVT-3E-C04",
    leconNumero: 2,
    leconTitre: "Protection et amélioration des sols",
    theme: "Dégradation et protection des sols",
    seancesCount: 2,
    situationApprentissage: "L'ONG Vert Ivoire intervient dans un village près de Gagnoa pour aider les agriculteurs à restaurer leurs champs dégradés. Ils proposent de planter des haies vives et de pratiquer le compostage. Les élèves participent à un atelier pour apprendre ces techniques.",
    habilitesContenus: [
      { habilete: "Décrire", contenu: "les techniques de lutte contre l'érosion (terrasses, haies vives, couverture végétale)" },
      { habilete: "Expliquer", contenu: "le rôle du reboisement dans la protection des sols" },
      { habilete: "Identifier", contenu: "les techniques d'amélioration de la fertilité (compostage, jachère, fertilisation)" },
      { habilete: "Proposer", contenu: "des solutions adaptées au contexte agricole ivoirien" },
    ],
    criteresEvaluation: [
      "L'élève décrit les techniques efficaces de lutte contre l'érosion",
      "L'élève explique comment le reboisement protège les sols",
      "L'élève propose des pratiques agricoles durables adaptées à la Côte d'Ivoire",
    ],
    ressources: ["Documents sur l'agroforesterie en Côte d'Ivoire", "Guide de compostage"],
  },

  // ─── PC C02 — Mécanique ───────────────────────────────────────────────────
  {
    id: "CI-PC-3E-C02-L01",
    competenceId: "CI-PC-3E-C02",
    leconNumero: 1,
    leconTitre: "Les forces et l'équilibre",
    theme: "Mécanique",
    seancesCount: 2,
    situationApprentissage: "Sur le chantier de construction d'une école à Yamoussoukro, les ouvriers utilisent des cordes et des poulies pour soulever des charges lourdes. Un élève en visite se demande pourquoi certaines structures restent en équilibre et d'autres s'effondrent.",
    habilitesContenus: [
      { habilete: "Définir", contenu: "une force et ses caractéristiques (point d'application, direction, sens, valeur)" },
      { habilete: "Représenter", contenu: "une force par un vecteur" },
      { habilete: "Appliquer", contenu: "les conditions d'équilibre d'un solide soumis à deux ou trois forces" },
      { habilete: "Calculer", contenu: "la résultante de forces parallèles ou perpendiculaires" },
    ],
    criteresEvaluation: [
      "L'élève caractérise une force par ses quatre éléments",
      "L'élève applique les conditions d'équilibre à des situations concrètes",
      "L'élève calcule la résultante de forces colinéaires",
    ],
    ressources: ["Dynamomètre", "Matériaux pour expériences d'équilibre"],
  },
  {
    id: "CI-PC-3E-C02-L02",
    competenceId: "CI-PC-3E-C02",
    leconNumero: 2,
    leconTitre: "Les lois de Newton",
    theme: "Mécanique",
    seancesCount: 2,
    situationApprentissage: "Sur le boulevard de la Paix à Abidjan, un gbakatransporte des passagers. Lors d'un freinage brusque, les passagers sont projetés vers l'avant. Konan, élève de 3ème, veut comprendre pourquoi ce phénomène se produit et quelles lois gouvernent le mouvement des véhicules.",
    habilitesContenus: [
      { habilete: "Énoncer", contenu: "les trois lois de Newton (inertie, dynamique, réciprocité)" },
      { habilete: "Appliquer", contenu: "le principe d'inertie (1ère loi) à des situations de vie courante" },
      { habilete: "Appliquer", contenu: "le principe fondamental de la dynamique : ΣF = ma" },
      { habilete: "Calculer", contenu: "l'accélération d'un objet soumis à une résultante non nulle" },
    ],
    criteresEvaluation: [
      "L'élève énonce et distingue les trois lois de Newton",
      "L'élève applique ΣF = ma pour calculer accélération ou force",
      "L'élève interprète le mouvement d'un objet selon la résultante des forces",
    ],
    ressources: ["Chariot sur plan incliné", "Capteur de force", "Chronomètre"],
  },
  {
    id: "CI-PC-3E-C02-L03",
    competenceId: "CI-PC-3E-C02",
    leconNumero: 3,
    leconTitre: "La quantité de mouvement",
    theme: "Mécanique",
    seancesCount: 2,
    situationApprentissage: "Au port d'Abidjan, un remorqueur pousse un navire de commerce de 50 000 tonnes. Le capitaine veut arrêter le navire avant le quai. L'ingénieur du port lui explique qu'il faut tenir compte de la quantité de mouvement du navire pour calculer la distance de freinage.",
    habilitesContenus: [
      { habilete: "Définir", contenu: "la quantité de mouvement p = mv" },
      { habilete: "Calculer", contenu: "la quantité de mouvement d'un objet en mouvement" },
      { habilete: "Énoncer", contenu: "la loi de conservation de la quantité de mouvement" },
      { habilete: "Appliquer", contenu: "la conservation de la quantité de mouvement à des chocs simples" },
    ],
    criteresEvaluation: [
      "L'élève calcule correctement la quantité de mouvement (en convertissant les unités)",
      "L'élève énonce et applique la loi de conservation",
      "L'élève résout des problèmes de chocs en appliquant la conservation de p",
    ],
    ressources: ["Billes de tailles différentes", "Rails de lancement", "Balance"],
  },

  // ─── PC C03 — Électricité ─────────────────────────────────────────────────
  {
    id: "CI-PC-3E-C03-L01",
    competenceId: "CI-PC-3E-C03",
    leconNumero: 1,
    leconTitre: "Les circuits électriques",
    theme: "Électricité",
    seancesCount: 2,
    situationApprentissage: "Dans le quartier Adjamé d'Abidjan, la maison de la famille Koffi vient d'être raccordée au réseau électrique de la CIE. L'électricien installe les lampes, les prises et le tableau de distribution. Kofi veut comprendre comment fonctionne l'installation électrique de sa maison.",
    habilitesContenus: [
      { habilete: "Identifier", contenu: "les composants d'un circuit électrique (générateur, récepteur, fils, interrupteur)" },
      { habilete: "Appliquer", contenu: "la loi d'Ohm : U = RI" },
      { habilete: "Appliquer", contenu: "les lois des circuits série et parallèle (tensions et intensités)" },
      { habilete: "Calculer", contenu: "la résistance équivalente en série et en parallèle" },
    ],
    criteresEvaluation: [
      "L'élève applique correctement la loi d'Ohm",
      "L'élève distingue les lois des circuits série et parallèle",
      "L'élève calcule la résistance équivalente dans un circuit mixte simple",
    ],
    ressources: ["Multimètre", "Résistances", "Fils de connexion", "Pile", "Ampoules"],
  },
  {
    id: "CI-PC-3E-C03-L02",
    competenceId: "CI-PC-3E-C03",
    leconNumero: 2,
    leconTitre: "Les effets du courant électrique",
    theme: "Électricité",
    seancesCount: 2,
    situationApprentissage: "La facture d'électricité de la famille Bamba à San Pedro a doublé ce mois-ci. La mère demande à son fils Seydou, élève de 3ème, d'identifier quels appareils consomment le plus. Seydou décide d'appliquer ses connaissances en physique pour analyser la consommation de chaque appareil.",
    habilitesContenus: [
      { habilete: "Identifier", contenu: "les effets du courant : thermique, lumineux, chimique, magnétique" },
      { habilete: "Calculer", contenu: "l'énergie électrique : E = UIt et la puissance P = UI" },
      { habilete: "Appliquer", contenu: "le calcul de la puissance à des appareils domestiques courants" },
      { habilete: "Énoncer", contenu: "les règles de sécurité électrique" },
    ],
    criteresEvaluation: [
      "L'élève identifie et explique les effets du courant électrique",
      "L'élève calcule puissance et énergie électrique",
      "L'élève applique les règles de sécurité dans une installation domestique",
    ],
    ressources: ["Étiquettes d'appareils électroménagers", "Wattmètre", "Documents CIE sur la consommation"],
  },

  // ─── PC C04 — Réactions chimiques ────────────────────────────────────────
  {
    id: "CI-PC-3E-C04-L01",
    competenceId: "CI-PC-3E-C04",
    leconNumero: 1,
    leconTitre: "Les réactions chimiques",
    theme: "Chimie",
    seancesCount: 2,
    situationApprentissage: "À l'usine SIFCA de Bassam, on produit de l'huile de palme et des sous-produits chimiques. Le technicien explique aux stagiaires que tout ce qui se produit dans l'usine repose sur des réactions chimiques contrôlées. Les élèves en visite veulent comprendre comment ces transformations se produisent.",
    habilitesContenus: [
      { habilete: "Identifier", contenu: "les réactifs et les produits d'une réaction chimique" },
      { habilete: "Écrire", contenu: "et équilibrer des équations-bilan de réactions chimiques" },
      { habilete: "Appliquer", contenu: "la loi de conservation de la masse (loi de Lavoisier)" },
      { habilete: "Calculer", contenu: "les masses de réactifs consommés et de produits formés" },
    ],
    criteresEvaluation: [
      "L'élève identifie réactifs et produits et équilibre une équation-bilan",
      "L'élève applique la loi de conservation de la masse",
      "L'élève calcule les masses en jeu dans une réaction chimique",
    ],
    ressources: ["Matériel de laboratoire de base", "Réactifs simples (vinaigre, bicarbonate)", "Balance"],
  },
  {
    id: "CI-PC-3E-C04-L02",
    competenceId: "CI-PC-3E-C04",
    leconNumero: 2,
    leconTitre: "Acides, bases et neutralisation",
    theme: "Chimie",
    seancesCount: 2,
    situationApprentissage: "Au marché d'Abobo, une vendeuse propose du jus de citron contre les maux d'estomac. Un pharmacien lui explique que le jus de citron est acide et que les médicaments comme le Rennie sont basiques. Aminata, élève de 3ème, veut comprendre la différence entre un acide et une base.",
    habilitesContenus: [
      { habilete: "Identifier", contenu: "les propriétés des acides et des bases" },
      { habilete: "Utiliser", contenu: "le pH comme indicateur d'acidité ou de basicité" },
      { habilete: "Décrire", contenu: "la réaction de neutralisation acide-base" },
      { habilete: "Relier", contenu: "les notions d'acide et de base à des situations de la vie quotidienne ivoirienne" },
    ],
    criteresEvaluation: [
      "L'élève identifie un acide ou une base par ses propriétés et son pH",
      "L'élève décrit et équilibre une réaction de neutralisation",
      "L'élève relie les notions à des exemples concrets (citron, soude, eau de javel)",
    ],
    ressources: ["Papier pH / indicateur coloré", "Solutions acides et basiques", "Eau distillée"],
  },
];

async function seedMissingLecons() {
  let inserted = 0;
  let skipped = 0;

  for (const lecon of MISSING_LECONS) {
    const existing = await db.execute(
      sql`SELECT id FROM lecons WHERE id = ${lecon.id} LIMIT 1`
    );
    if ((existing.rows as Array<{ id: string }>).length > 0) {
      console.log(`  skip  ${lecon.id} (already exists)`);
      skipped++;
      continue;
    }

    await db.execute(sql`
      INSERT INTO lecons (
        id, competence_id, lecon_numero, lecon_titre, theme,
        seances_count, situation_apprentissage,
        habiletes_contenus, criteres_evaluation, ressources
      ) VALUES (
        ${lecon.id},
        ${lecon.competenceId},
        ${lecon.leconNumero},
        ${lecon.leconTitre},
        ${lecon.theme},
        ${lecon.seancesCount},
        ${lecon.situationApprentissage},
        ${JSON.stringify(lecon.habilitesContenus)}::jsonb,
        ${JSON.stringify(lecon.criteresEvaluation)}::jsonb,
        ${JSON.stringify(lecon.ressources)}::jsonb
      )
    `);
    console.log(`  ✓ inserted ${lecon.id} — ${lecon.leconTitre}`);
    inserted++;
  }

  await pool.end();
  console.log(`\n✅ Done — ${inserted} inserted, ${skipped} skipped.`);
}

seedMissingLecons().catch((err) => {
  console.error(err);
  process.exit(1);
});
