import {
  pgTable, uuid, text, integer, jsonb, timestamp, boolean,
} from "drizzle-orm/pg-core";
import { students } from "./users";
import { lecons, tpFiches } from "./curriculum";

export const masteryScores = pgTable("mastery_scores", {
  id: uuid("id").primaryKey().defaultRandom(),
  studentId: uuid("student_id").references(() => students.id).notNull(),
  leconId: text("lecon_id").references(() => lecons.id).notNull(),
  score: integer("score").notNull().default(0), // 0-100
  sessionsCount: integer("sessions_count").notNull().default(0),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  studentId: uuid("student_id").references(() => students.id).notNull(),
  leconId: text("lecon_id").references(() => lecons.id),
  tpFicheId: text("tp_fiche_id").references(() => tpFiches.id),
  mode: text("mode").notNull(), // "tutor" | "tp_supervisor"
  tpPhase: text("tp_phase"), // "prediction" | "observation" | "analyse" (tp_supervisor only)
  conversationHistory: jsonb("conversation_history").notNull().$type<
    Array<{ role: "user" | "assistant"; content: string; timestamp: string }>
  >(),
  systemPromptText: text("system_prompt_text"),
  flaggedForTeacher: boolean("flagged_for_teacher").notNull().default(false),
  flagReason: text("flag_reason"),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  endedAt: timestamp("ended_at"),
});
