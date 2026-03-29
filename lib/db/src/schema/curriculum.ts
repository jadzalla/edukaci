import {
  pgTable, text, integer, boolean, jsonb, timestamp,
} from "drizzle-orm/pg-core";

export const competences = pgTable("competences", {
  id: text("id").primaryKey(), // e.g. CI-MATHS-3E-C01
  libelle: text("libelle").notNull(),
  domaine: text("domaine").notNull(),
  subject: text("subject").notNull(), // MATHS | PC | SVT
  masteryThreshold: integer("mastery_threshold").notNull().default(70),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const lecons = pgTable("lecons", {
  id: text("id").primaryKey(), // e.g. CI-MATHS-3E-C01-L01
  competenceId: text("competence_id").references(() => competences.id).notNull(),
  leconNumero: integer("lecon_numero").notNull(),
  leconTitre: text("lecon_titre").notNull(),
  theme: text("theme").notNull(),
  seancesCount: integer("seances_count").notNull().default(2),
  situationApprentissage: text("situation_apprentissage").notNull(),
  // EASE OF USE — Innovation 1: session opener
  // Claude sends this as the FIRST message of every tutoring session.
  // Student never sees a blank input box. Grounded in DPFC situation.
  // Stored in DB so it is available offline. Never null in seeded leçons.
  sessionOpener: text("session_opener"),
  habilitesContenus: jsonb("habiletes_contenus").notNull().$type<
    Array<{ habilete: string; contenu: string }>
  >(),
  criteresEvaluation: jsonb("criteres_evaluation").notNull().$type<string[]>(),
  ressources: jsonb("ressources").notNull().$type<string[]>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const competencePrerequisites = pgTable("competence_prerequisites", {
  competenceId: text("competence_id").references(() => competences.id).notNull(),
  prerequisiteId: text("prerequisite_id").references(() => competences.id).notNull(),
});

export const hintBanks = pgTable("hint_banks", {
  id: text("id").primaryKey(), // e.g. CI-MATHS-3E-C01-L05-H
  leconId: text("lecon_id").references(() => lecons.id).notNull(),
  // 4-level hints: level 1 = Socratic question, level 4 = near-direct scaffold
  hints: jsonb("hints").notNull().$type<
    Array<{ level: number; text: string }>
  >(),
});

export const tpFiches = pgTable("tp_fiches", {
  id: text("id").primaryKey(), // e.g. CI-TP-PC-3E-01
  subject: text("subject").notNull(), // PC | SVT
  titre: text("titre").notNull(),
  objectif: text("objectif").notNull(),
  phetSimName: text("phet_sim_name"),
  phetSimUrl: text("phet_sim_url"),
  customSimRequired: boolean("custom_sim_required").notNull().default(false),
  customSimHtml: text("custom_sim_html"),
  claudeTpPrompt: text("claude_tp_prompt"),
  // Three-phase TP supervisor prompts
  phases: jsonb("phases").notNull().$type<{
    prediction: string;
    observation: string;
    analyse: string;
  }>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
