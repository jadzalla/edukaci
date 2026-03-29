import { db, pool } from "@workspace/db";
import * as schema from "@workspace/db/schema";

async function seed() {
  console.log("🌱 Seeding Edukaci curriculum database...");

  // ─── SCHOOLS ───────────────────────────────────────────────────────────────

  const [schoolCocody, schoolYopougon, schoolAbobo] = await db
    .insert(schema.schools)
    .values([
      {
        name: "Collège Privé Les Lumières",
        type: "private",
        city: "Abidjan",
        district: "Cocody",
      },
      {
        name: "Collège Privé Sainte-Famille",
        type: "private",
        city: "Abidjan",
        district: "Yopougon",
      },
      {
        name: "Collège Privé La Renaissance",
        type: "private",
        city: "Abidjan",
        district: "Abobo",
      },
    ])
    .returning();

  console.log("✓ Schools seeded");

  // ─── TEACHERS ──────────────────────────────────────────────────────────────

  await db.insert(schema.teachers).values([
    {
      fullName: "M. Kouassi Yao",
      schoolId: schoolCocody.id,
      subjectAssignments: ["MATHS"],
      classAssignments: ["3ème A", "3ème B"],
    },
    {
      fullName: "Mme Adjoua Brou",
      schoolId: schoolYopougon.id,
      subjectAssignments: ["PC", "SVT"],
      classAssignments: ["3ème A"],
    },
  ]);

  console.log("✓ Teachers seeded");

  // ─── STUDENTS ──────────────────────────────────────────────────────────────

  await db.insert(schema.students).values([
    {
      fullName: "Konan Ekra",
      schoolId: schoolCocody.id,
      grade: "3eme",
      parentPhone: "+2250700000001",
      parentWhatsappConsent: true,
    },
    {
      fullName: "Aminata Coulibaly",
      schoolId: schoolYopougon.id,
      grade: "3eme",
      parentPhone: "+2250700000002",
      parentWhatsappConsent: false,
    },
  ]);

  console.log("✓ Students seeded");

  // ─── MATHS 3ème — COMPETENCES ──────────────────────────────────────────────

  await db.insert(schema.competences).values([
    {
      id: "CI-MATHS-3E-C01",
      libelle:
        "Traiter une situation relative aux calculs algébriques et aux fonctions",
      domaine: "Calculs algébriques et fonctions",
      subject: "MATHS",
      masteryThreshold: 70,
    },
    {
      id: "CI-MATHS-3E-C02",
      libelle:
        "Traiter une situation relative à la modélisation et au traitement des données",
      domaine: "Organisation et traitement de données",
      subject: "MATHS",
      masteryThreshold: 70,
    },
    {
      id: "CI-MATHS-3E-C03",
      libelle:
        "Traiter une situation relative à la géométrie du plan, de l'espace et aux transformations du plan",
      domaine: "Géométrie",
      subject: "MATHS",
      masteryThreshold: 70,
    },
  ]);

  // ─── MATHS 3ème — PREREQUISITE GRAPH ───────────────────────────────────────
  // C03 (Géométrie) requires C01 (Calculs algébriques) — Thalès and trig use algebra

  await db.insert(schema.competencePrerequisites).values([
    { competenceId: "CI-MATHS-3E-C03", prerequisiteId: "CI-MATHS-3E-C01" },
  ]);

  // ─── MATHS 3ème — LEÇONS (C01) ─────────────────────────────────────────────

  await db.insert(schema.lecons).values([
    {
      id: "CI-MATHS-3E-C01-L01",
      competenceId: "CI-MATHS-3E-C01",
      leconNumero: 1,
      leconTitre: "Calcul littéral",
      theme: "Calculs algébriques",
      seancesCount: 3,
      situationApprentissage: `Le Lycée Alain Gauze de DALOA veut organiser une kermesse sur un terrain de forme carrée. Les principaux sponsors de la fête ont choisi chacun de bâtir leur stand dans un coin du terrain. Le Proviseur du Lycée souhaite que le reste du terrain ait la forme d'un octogone et qu'il soit réservé aux jeux. L'entrepreneur chargé d'aménager le terrain propose une maquette où ABCD est un carré de côté x. Intéressés par le projet, les élèves de la troisième décident de calculer l'aire du terrain réservé aux jeux.`,
      sessionOpener: `Le Proviseur du Lycée Alain Gauze à Daloa a un problème. Il a un terrain carré de côté x, et les sponsors occupent chaque coin. Il veut savoir quelle aire reste pour les jeux — cette zone forme un octogone. Avant de calculer quoi que ce soit, dis-moi : est-ce que tu peux m'expliquer comment tu t'y prendrais pour exprimer l'aire de ce terrain en fonction de x ?`,
      habilitesContenus: [
        { habilete: "Identifier", contenu: "un polynôme" },
        { habilete: "Connaître", contenu: "la définition d'une fraction rationnelle" },
        { habilete: "Connaître", contenu: "la propriété relative à l'égalité de deux quotients" },
        { habilete: "Connaître", contenu: "la propriété relative au produit nul" },
        { habilete: "Calculer", contenu: "la somme, la différence, le produit, le quotient de polynômes" },
        { habilete: "Développer", contenu: "une expression littérale" },
        { habilete: "Réduire", contenu: "une expression littérale" },
        { habilete: "Factoriser", contenu: "une expression littérale" },
        { habilete: "Simplifier", contenu: "une fraction rationnelle" },
        { habilete: "Traiter", contenu: "une situation faisant appel au calcul littéral" },
      ],
      criteresEvaluation: [
        "L'élève identifie correctement les polynômes et fractions rationnelles dans une expression",
        "L'élève développe, réduit et factorise une expression littérale sans erreur",
        "L'élève résout une situation contextualisée faisant appel au calcul littéral",
      ],
      ressources: [
        "Calcul numérique dans ℝ (prérequis 4ème)",
        "Propriétés des opérations algébriques",
        "Manuels de mathématiques 3ème",
        "Calculatrice",
      ],
    },
    {
      id: "CI-MATHS-3E-C01-L02",
      competenceId: "CI-MATHS-3E-C01",
      leconNumero: 2,
      leconTitre: "Racines carrées",
      theme: "Calculs algébriques",
      seancesCount: 2,
      situationApprentissage: `La ferme d'un agriculteur dans le village de Foula est de forme carrée et d'aire égale à 500 m². Il veut savoir la longueur de grillage nécessaire pour clôturer sa ferme. Le grillage devra couvrir le portail. Il se confie au téléphone à son neveu qui est en classe de troisième au Collège Moderne de BOUNDIALI. Ce dernier collabore avec ses camarades de classe pour calculer la longueur du côté de la ferme et son périmètre.`,
      sessionOpener: `L'oncle de ton camarade à Boundiali a une ferme carrée de 500 m² à Foula. Il veut commander exactement la bonne longueur de grillage pour la clôturer, mais il ne connaît pas la longueur d'un côté. Pour trouver cette longueur, quelle opération mathématique faudrait-il effectuer, et pourquoi ?`,
      habilitesContenus: [
        { habilete: "Identifier", contenu: "des nombres réels" },
        { habilete: "Connaître", contenu: "la définition de la racine carrée d'un nombre positif" },
        { habilete: "Connaître", contenu: "la définition de la valeur absolue d'un nombre réel" },
        { habilete: "Connaître", contenu: "les propriétés relatives aux racines carrées" },
        { habilete: "Connaître", contenu: "l'expression conjuguée de chacun des nombres : √a + √b, √a − √b, m + √a et m − √a" },
        { habilete: "Écrire", contenu: "un quotient sans radical au dénominateur" },
        { habilete: "Calculer", contenu: "des sommes, différences, produits, quotients contenant des racines carrées" },
        { habilete: "Traiter", contenu: "une situation faisant appel aux racines carrées" },
      ],
      criteresEvaluation: [
        "L'élève identifie et place des nombres réels sur une droite graduée",
        "L'élève calcule correctement des expressions contenant des racines carrées",
        "L'élève résout une situation géométrique ou pratique faisant appel aux racines carrées",
      ],
      ressources: [
        "Nombres rationnels ℚ (prérequis)",
        "Propriétés de Pythagore",
        "Calculatrice",
      ],
    },
    {
      id: "CI-MATHS-3E-C01-L03",
      competenceId: "CI-MATHS-3E-C01",
      leconNumero: 3,
      leconTitre: "Calcul numérique",
      theme: "Calculs algébriques",
      seancesCount: 2,
      situationApprentissage: `Un commerçant souhaite acheter un terrain dont l'aire est comprise entre 230 m² et 300 m² dans le quartier d'ANGRÉ pour y construire un magasin. À cet effet, il a contacté un propriétaire terrien. Celui-ci possède un terrain dont il ne retrouve pas l'extrait topographique. Cependant, il se rappelle que la longueur de son terrain est comprise entre 17 mètres et 18 mètres et la largeur entre 14 mètres et 15 mètres. Pour savoir si son terrain répond aux critères du commerçant, il s'adresse à sa fille qui est en classe de troisième au Lycée Moderne Cocody ANGRÉ.`,
      sessionOpener: `Un propriétaire à Angré ne retrouve pas son extrait topographique, mais il se rappelle que son terrain mesure entre 17 m et 18 m de long, et entre 14 m et 15 m de large. Un commerçant veut un terrain dont l'aire est comprise entre 230 m² et 300 m². Comment pourrait-on déterminer, sans connaître les dimensions exactes, si ce terrain convient au commerçant ?`,
      habilitesContenus: [
        { habilete: "Identifier", contenu: "un intervalle" },
        { habilete: "Connaître", contenu: "les propriétés relatives aux inégalités et opérations" },
        { habilete: "Connaître", contenu: "la définition de l'amplitude d'un intervalle" },
        { habilete: "Connaître", contenu: "la définition du centre d'un intervalle" },
        { habilete: "Traduire", contenu: "un intervalle à l'aide d'inégalités et inversement" },
        { habilete: "Représenter", contenu: "un intervalle sur une droite graduée" },
        { habilete: "Encadrer", contenu: "un nombre réel par deux entiers ou décimaux consécutifs" },
        { habilete: "Traiter", contenu: "une situation faisant appel aux calculs numériques" },
      ],
      criteresEvaluation: [
        "L'élève lit et note correctement un intervalle",
        "L'élève effectue des encadrements et calcule des valeurs approchées",
        "L'élève traite une situation pratique faisant appel aux intervalles et inégalités",
      ],
      ressources: ["Nombres réels ℝ", "Droite graduée", "Calculatrice"],
    },
    {
      id: "CI-MATHS-3E-C01-L04",
      competenceId: "CI-MATHS-3E-C01",
      leconNumero: 4,
      leconTitre: "Équations et inéquations du premier degré dans ℝ",
      theme: "Calculs algébriques",
      seancesCount: 2,
      situationApprentissage: `Les élèves de la promotion troisième du Lycée Municipal 1 d'ATTÉCOUBÉ s'adressent à deux entreprises de location de cars pour une sortie détente. La première propose 10 000 F CFA de caution plus 70 F CFA le km. La deuxième propose 7 000 F CFA de caution plus 90 F CFA le km. Les élèves veulent déterminer la meilleure offre selon la destination choisie.`,
      sessionOpener: `Des élèves de 3ème à Attécoubé veulent louer un car pour une sortie. Deux entreprises proposent des tarifs différents : l'une demande 10 000 F de caution puis 70 F par km, l'autre 7 000 F de caution puis 90 F par km. Pour quelle distance les deux offres reviennent-elles exactement au même prix ?`,
      habilitesContenus: [
        { habilete: "Résoudre", contenu: "des équations du premier degré dans ℝ" },
        { habilete: "Résoudre", contenu: "des inéquations du premier degré dans ℝ" },
        { habilete: "Utiliser", contenu: "des intervalles pour exprimer les ensembles solutions" },
        { habilete: "Traiter", contenu: "une situation faisant appel aux équations ou inéquations du premier degré dans ℝ" },
      ],
      criteresEvaluation: [
        "L'élève résout correctement une équation ou inéquation du premier degré dans ℝ",
        "L'élève représente l'ensemble des solutions sur une droite graduée",
        "L'élève traduit et résout un problème pratique par une équation",
      ],
      ressources: [
        "Calcul littéral (L01)",
        "Propriétés des inégalités",
        "Droite graduée",
      ],
    },
    {
      id: "CI-MATHS-3E-C01-L05",
      competenceId: "CI-MATHS-3E-C01",
      leconNumero: 5,
      leconTitre: "Équations et inéquations du premier degré dans ℝ×ℝ",
      theme: "Calculs algébriques",
      seancesCount: 2,
      situationApprentissage: `Une vendeuse de jus à ABENGOUROU vend du jus de Bissap à 400 F CFA le litre et du jus de Gnamancou à 500 F CFA le litre. Un client veut acheter 20 litres de jus en tout et dépenser exactement 9 200 F CFA. La vendeuse demande à sa fille, élève en classe de troisième, de l'aider à trouver combien de litres de chaque jus préparer.`,
      sessionOpener: `Une vendeuse à Abengourou vend du Bissap à 400 F/litre et du Gnamancou à 500 F/litre. Un client veut exactement 20 litres en tout, et dispose de 9 200 F CFA. Si on appelle x le nombre de litres de Bissap et y le nombre de litres de Gnamancou, quelles relations mathématiques peut-on écrire entre ces deux quantités ?`,
      habilitesContenus: [
        { habilete: "Vérifier", contenu: "qu'un couple de réels est solution d'une équation du premier degré dans ℝ×ℝ" },
        { habilete: "Déterminer", contenu: "les couples solutions d'une équation du premier degré dans ℝ×ℝ" },
        { habilete: "Résoudre", contenu: "un système de deux équations du premier degré dans ℝ×ℝ" },
        { habilete: "Résoudre", contenu: "des inéquations du premier degré dans ℝ×ℝ" },
        { habilete: "Traiter", contenu: "une situation faisant appel aux équations et inéquations dans ℝ×ℝ" },
      ],
      criteresEvaluation: [
        "L'élève résout correctement un système de deux équations du premier degré",
        "L'élève vérifie la solution en la réinjectant dans le système",
        "L'élève traduit un problème pratique en système et interprète la solution",
      ],
      ressources: [
        "Équations dans ℝ (L04)",
        "Représentation graphique de droites",
        "Calculatrice",
      ],
    },
    {
      id: "CI-MATHS-3E-C01-L06",
      competenceId: "CI-MATHS-3E-C01",
      leconNumero: 6,
      leconTitre: "Applications affines et fonctions",
      theme: "Fonctions",
      seancesCount: 2,
      situationApprentissage: `Dans le cadre d'une kermesse à KORHOGO, le comité d'organisation veut louer une sonorisation. Le fournisseur A propose une offre à tarif fixe. Le fournisseur B propose un tarif qui varie selon la durée. Le comité demande aux élèves de 3ème de les aider à comparer les deux offres.`,
      sessionOpener: `Le comité d'une kermesse à Korhogo doit choisir entre deux fournisseurs de sonorisation. L'un propose un tarif fixe, l'autre un tarif qui dépend de la durée de location. Avant de comparer leurs offres, dis-moi : quelle est la différence entre une fonction constante et une fonction affine ? Comment les représente-t-on graphiquement ?`,
      habilitesContenus: [
        { habilete: "Connaître", contenu: "la définition d'une application de E dans F" },
        { habilete: "Connaître", contenu: "la définition d'une fonction numérique" },
        { habilete: "Connaître", contenu: "la définition d'une fonction affine et ses propriétés" },
        { habilete: "Représenter", contenu: "graphiquement une fonction affine" },
        { habilete: "Lire", contenu: "graphiquement les images et antécédents d'une fonction" },
        { habilete: "Traiter", contenu: "une situation faisant appel aux fonctions affines" },
      ],
      criteresEvaluation: [
        "L'élève trace correctement la représentation graphique d'une fonction affine",
        "L'élève lit des images et antécédents sur une représentation graphique",
        "L'élève résout une situation pratique faisant appel aux fonctions affines",
      ],
      ressources: [
        "Équations dans ℝ (L04)",
        "Repère orthogonal",
        "Instruments de géométrie",
      ],
    },
  ]);

  // ─── MATHS 3ème — LEÇONS (C02) ─────────────────────────────────────────────

  await db.insert(schema.lecons).values([
    {
      id: "CI-MATHS-3E-C02-L01",
      competenceId: "CI-MATHS-3E-C02",
      leconNumero: 1,
      leconTitre: "Statistique",
      theme: "Organisation et traitement de données",
      seancesCount: 3,
      situationApprentissage: `Le délégué de la classe de 3ème d'un lycée d'Abidjan a relevé les notes de mathématiques de ses camarades au premier trimestre. Il veut présenter ces données au professeur principal sous forme de tableau statistique et de diagramme circulaire, et calculer la moyenne et la médiane de la classe.`,
      sessionOpener: `Le délégué d'une classe de 3ème à Abidjan a collecté les notes de maths du trimestre. Il doit les présenter clairement au professeur principal. Si tu avais une liste de 35 notes, par où commencerais-tu pour les organiser de façon à faire ressortir les informations les plus utiles ?`,
      habilitesContenus: [
        { habilete: "Calculer", contenu: "des effectifs cumulés croissants et des fréquences cumulées" },
        { habilete: "Déterminer", contenu: "la médiane d'une série statistique" },
        { habilete: "Construire", contenu: "un polygone des effectifs cumulés croissants" },
        { habilete: "Construire", contenu: "un diagramme circulaire" },
        { habilete: "Interpréter", contenu: "des représentations graphiques statistiques" },
      ],
      criteresEvaluation: [
        "L'élève calcule correctement effectifs cumulés, fréquences et médiane",
        "L'élève construit et lit un diagramme circulaire",
        "L'élève interprète des données statistiques dans un contexte réel",
      ],
      ressources: [
        "Proportionnalité (prérequis 4ème)",
        "Calculatrice",
        "Rapporteur",
      ],
    },
  ]);

  // ─── MATHS 3ème — LEÇONS (C03, sample) ─────────────────────────────────────

  await db.insert(schema.lecons).values([
    {
      id: "CI-MATHS-3E-C03-L01",
      competenceId: "CI-MATHS-3E-C03",
      leconNumero: 1,
      leconTitre: "Triangle rectangle et trigonométrie",
      theme: "Géométrie du plan",
      seancesCount: 3,
      situationApprentissage: `Lors d'une kermesse au quartier ANGRÉ, des élèves de 3ème font voler un cerf-volant IJKL. La corde fait un angle avec le sol. Les élèves veulent calculer la hauteur à laquelle se trouve le cerf-volant et la longueur de corde utilisée en appliquant les propriétés du triangle rectangle.`,
      sessionOpener: `Lors d'une kermesse à Angré, un cerf-volant est attaché au sol par une corde qui fait un angle avec le sol. On sait la longueur de la corde et l'angle qu'elle forme. Comment pourrait-on calculer la hauteur du cerf-volant sans le mesurer directement ?`,
      habilitesContenus: [
        { habilete: "Connaître", contenu: "la propriété de Pythagore et sa réciproque" },
        { habilete: "Connaître", contenu: "les rapports trigonométriques : sin, cos, tan dans un triangle rectangle" },
        { habilete: "Calculer", contenu: "un côté ou un angle d'un triangle rectangle" },
        { habilete: "Traiter", contenu: "une situation faisant appel à Pythagore ou à la trigonométrie" },
      ],
      criteresEvaluation: [
        "L'élève applique Pythagore pour calculer un côté manquant",
        "L'élève utilise sin, cos ou tan selon le côté et l'angle disponibles",
        "L'élève résout une situation géométrique pratique",
      ],
      ressources: [
        "Racines carrées (C01-L02)",
        "Calculatrice (mode DEG)",
        "Table trigonométrique",
      ],
    },
  ]);

  console.log("✓ Maths competences and leçons seeded");

  // ─── PC 3ème — COMPETENCES (abbreviated seed) ──────────────────────────────

  await db.insert(schema.competences).values([
    {
      id: "CI-PC-3E-C01",
      libelle: "Traiter une situation se rapportant à l'optique",
      domaine: "Optique",
      subject: "PC",
      masteryThreshold: 70,
    },
    {
      id: "CI-PC-3E-C02",
      libelle: "Traiter une situation se rapportant à la mécanique",
      domaine: "Mécanique",
      subject: "PC",
      masteryThreshold: 70,
    },
    {
      id: "CI-PC-3E-C03",
      libelle: "Traiter une situation se rapportant à l'électricité",
      domaine: "Électricité",
      subject: "PC",
      masteryThreshold: 70,
    },
    {
      id: "CI-PC-3E-C04",
      libelle: "Traiter une situation se rapportant aux réactions chimiques",
      domaine: "Chimie",
      subject: "PC",
      masteryThreshold: 70,
    },
  ]);

  await db.insert(schema.lecons).values([
    {
      id: "CI-PC-3E-C01-L01",
      competenceId: "CI-PC-3E-C01",
      leconNumero: 1,
      leconTitre: "Les lentilles",
      theme: "Optique",
      seancesCount: 2,
      situationApprentissage: `Un concours de lentilles est organisé au Lycée Moderne de DIMBOKRO. Les élèves de 3ème doivent identifier et classer différentes lentilles, puis expliquer la formation des images.`,
      sessionOpener: `Au Lycée Moderne de Dimbokro, des élèves examinent différentes lentilles lors d'un concours. Avant de parler de formation d'images, qu'est-ce qui distingue une lentille convergente d'une lentille divergente, rien qu'à la regarder ?`,
      habilitesContenus: [
        { habilete: "Identifier", contenu: "les types de lentilles (convergentes et divergentes)" },
        { habilete: "Connaître", contenu: "les éléments caractéristiques d'une lentille mince" },
        { habilete: "Construire", contenu: "l'image d'un objet à travers une lentille convergente" },
        { habilete: "Traiter", contenu: "une situation faisant appel aux lentilles" },
      ],
      criteresEvaluation: [
        "L'élève identifie et classe correctement les lentilles",
        "L'élève construit l'image d'un objet par une lentille convergente",
        "L'élève interprète la formation d'une image réelle ou virtuelle",
      ],
      ressources: ["Banc optique", "Lentilles", "Écran", "Source lumineuse"],
    },
  ]);

  console.log("✓ PC competences and sample leçons seeded");

  // ─── SVT 3ème — COMPETENCES (abbreviated seed) ─────────────────────────────

  await db.insert(schema.competences).values([
    {
      id: "CI-SVT-3E-C01",
      libelle: "Traiter une situation relative à la nutrition chez l'Homme",
      domaine: "Nutrition humaine",
      subject: "SVT",
      masteryThreshold: 70,
    },
    {
      id: "CI-SVT-3E-C02",
      libelle: "Traiter une situation en rapport avec la reproduction humaine et l'infection au VIH",
      domaine: "Reproduction et santé",
      subject: "SVT",
      masteryThreshold: 70,
    },
    {
      id: "CI-SVT-3E-C03",
      libelle: "Traiter une situation en rapport avec les relations sols-plantes",
      domaine: "Sols et plantes",
      subject: "SVT",
      masteryThreshold: 70,
    },
    {
      id: "CI-SVT-3E-C04",
      libelle: "Traiter une situation relative à la dégradation, à la protection et à l'amélioration des sols",
      domaine: "Dégradation et protection des sols",
      subject: "SVT",
      masteryThreshold: 70,
    },
  ]);

  await db.insert(schema.lecons).values([
    {
      id: "CI-SVT-3E-C02-L02",
      competenceId: "CI-SVT-3E-C02",
      leconNumero: 2,
      leconTitre: "L'infection due au VIH",
      theme: "Reproduction et santé",
      seancesCount: 2,
      situationApprentissage: `Au Lycée Moderne de Bondoukou, Sophie, 14 ans, entend des rumeurs sur le VIH dans son établissement. Elle veut comprendre comment fonctionne le virus, comment il se transmet, et comment se protéger.`,
      sessionOpener: `Sophie, 14 ans à Bondoukou, a entendu des informations contradictoires sur le VIH. Elle veut comprendre vraiment. Pour commencer, qu'est-ce que tu sais déjà sur la différence entre être séropositif et avoir le SIDA ?`,
      habilitesContenus: [
        { habilete: "Identifier", contenu: "le VIH et ses modes de transmission" },
        { habilete: "Expliquer", contenu: "le mécanisme d'action du VIH sur le système immunitaire" },
        { habilete: "Distinguer", contenu: "séropositivité et SIDA" },
        { habilete: "Énoncer", contenu: "les moyens de prévention de l'infection au VIH" },
      ],
      criteresEvaluation: [
        "L'élève explique les modes de transmission du VIH",
        "L'élève distingue VIH et SIDA avec précision",
        "L'élève identifie les comportements à risque et les mesures de prévention",
      ],
      ressources: ["Schémas du système immunitaire", "Documents sur le VIH/SIDA"],
    },
  ]);

  console.log("✓ SVT competences and sample leçons seeded");

  // ─── HINT BANK — CI-MATHS-3E-C01-L05 (systèmes d'équations) ───────────────

  await db.insert(schema.hintBanks).values([
    {
      id: "CI-MATHS-3E-C01-L05-H",
      leconId: "CI-MATHS-3E-C01-L05",
      hints: [
        {
          level: 1,
          text: "Le problème parle de deux quantités inconnues. Quelles sont ces deux inconnues ? Comment pourrais-tu les appeler ?",
        },
        {
          level: 2,
          text: "Tu as deux informations dans le problème : une sur la quantité totale, l'autre sur le prix total. Peux-tu écrire une équation mathématique pour chacune de ces deux informations ?",
        },
        {
          level: 3,
          text: "Tu as maintenant deux équations et deux inconnues. Réfléchis : si tu isoles x dans la première équation, tu peux le remplacer dans la seconde. Qu'obtiens-tu ?",
        },
        {
          level: 4,
          text: "Voici la structure du système : x + y = 20 et 400x + 500y = 9200. En substituant x = 20 − y dans la deuxième équation, tu obtiens une équation avec une seule inconnue. Résous-la.",
        },
      ],
    },
  ]);

  console.log("✓ Hint bank seeded for CI-MATHS-3E-C01-L05");

  // ─── TP FICHES — PC 3ème (sample) ──────────────────────────────────────────

  await db.insert(schema.tpFiches).values([
    {
      id: "CI-TP-PC-3E-01",
      subject: "PC",
      titre: "Lentilles convergentes — formation d'images",
      objectif: "Observer et comprendre la formation d'images par une lentille convergente",
      phetSimName: "Geometric Optics",
      phetSimUrl: "https://phet.colorado.edu/fr/simulations/geometric-optics",
      customSimRequired: false,
      phases: {
        prediction:
          "Avant de lancer la simulation, préds : si on éloigne l'objet de la lentille, l'image va-t-elle s'approcher ou s'éloigner également ? Justifie ta réponse.",
        observation:
          "Lance la simulation. Déplace l'objet de part et d'autre du foyer. Observe et décris ce qui se passe à l'image. Note au moins trois observations précises.",
        analyse:
          "À partir de tes observations, formule une règle générale sur la relation entre la position de l'objet et celle de l'image. Dans quel cas l'image est-elle réelle ? Virtuelle ?",
      },
    },
    {
      id: "CI-TP-PC-3E-02",
      subject: "PC",
      titre: "Masse, poids et pesanteur",
      objectif: "Distinguer masse et poids, comprendre la variation du poids selon la planète",
      phetSimName: "Gravity And Orbits",
      phetSimUrl: "https://phet.colorado.edu/fr/simulations/gravity-and-orbits",
      customSimRequired: false,
      phases: {
        prediction:
          "Un sac d'anacarde pèse 10 kg à Koun-Fao, en Côte d'Ivoire. Si on emportait ce même sac sur la Lune, est-ce que sa masse changerait ? Et son poids ? Explique la différence.",
        observation:
          "Utilise la simulation pour comparer le poids d'un objet sur Terre, sur la Lune et sur Jupiter. Note les valeurs. Calcule le rapport poids Lune / poids Terre.",
        analyse:
          "Que peut-on conclure sur la relation entre masse et poids ? Pourquoi le poids varie-t-il selon la planète mais pas la masse ?",
      },
    },
  ]);

  // ─── TP FICHE — SVT 3ème (custom sim required) ─────────────────────────────

  await db.insert(schema.tpFiches).values([
    {
      id: "CI-TP-SVT-3E-01",
      subject: "SVT",
      titre: "Infection au VIH — mécanisme d'action",
      objectif: "Comprendre comment le VIH attaque le système immunitaire",
      phetSimName: null,
      phetSimUrl: null,
      customSimRequired: true, // No PhET equivalent — custom HTML5 sim required in Stage 3
      customSimHtml: null,     // Will be generated in Stage 3
      phases: {
        prediction:
          "Avant de voir la simulation, décris ce que tu imagines : comment un virus pourrait-il affaiblir le système immunitaire ? Que se passe-t-il dans le corps d'une personne séropositive ?",
        observation:
          "Observe la simulation du cycle de réplication du VIH. Identifie les étapes clés : entrée dans la cellule CD4, copie de l'ARN viral, production de nouveaux virus.",
        analyse:
          "Pourquoi une personne séropositive peut-elle vivre longtemps sans symptômes, puis développer le SIDA ? Quel lien y a-t-il entre le nombre de cellules CD4 et l'état de santé ?",
      },
    },
  ]);

  console.log("✓ TP fiches seeded (PC with PhET, SVT custom sim flagged)");

  await pool.end();
  console.log("✅ Seed complete.");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
