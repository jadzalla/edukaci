import {
  pgTable, uuid, text, integer, boolean, jsonb, timestamp,
} from "drizzle-orm/pg-core";
import { students, teachers } from "./users";
import { competences } from "./curriculum";

export const assessments = pgTable("assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: text("type").notNull(), // "pre_pilot" | "post_pilot" | "formative"
  subject: text("subject").notNull(), // MATHS | PC | SVT
  competenceId: text("competence_id").references(() => competences.id),
  createdByTeacherId: uuid("created_by_teacher_id").references(() => teachers.id),
  className: text("class_name"),
  markdownText: text("markdown_text"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const assessmentQuestions = pgTable("assessment_questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  assessmentId: uuid("assessment_id")
    .references(() => assessments.id)
    .notNull(),
  orderIndex: integer("order_index").notNull(),
  questionJson: jsonb("question_json").notNull().$type<{
    type: "open" | "mcq";
    question: string;
    choices?: string[];
    correctAnswer: string;
    explanation: string;
    competenceId: string;
    leconId: string | null;
    maxScore: number;
    bepcFormat: boolean;
    responseStructure?: {
      type: "explain" | "compare" | "calculate" | "describe" | "free";
      prompts: string[];
    };
  }>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const assessmentResponses = pgTable("assessment_responses", {
  id: uuid("id").primaryKey().defaultRandom(),
  assessmentId: uuid("assessment_id")
    .references(() => assessments.id)
    .notNull(),
  studentId: uuid("student_id")
    .references(() => students.id)
    .notNull(),
  questionId: uuid("question_id")
    .references(() => assessmentQuestions.id)
    .notNull(),
  responseText: text("response_text").notNull(),
  scoreAwarded: integer("score_awarded"),
  writingScore: integer("writing_score"), // 0 = fragment/non-structuré, 1 = complet mais mal structuré, 2 = bien rédigé
  maxScore: integer("max_score").notNull(),
  gradedAt: timestamp("graded_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
