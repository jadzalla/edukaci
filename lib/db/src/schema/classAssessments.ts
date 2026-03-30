import { pgTable, uuid, text, timestamp } from "drizzle-orm/pg-core";
import { teachers } from "./users";
import { assessments } from "./assessments";

export const classAssessments = pgTable("class_assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  teacherId: uuid("teacher_id").references(() => teachers.id).notNull(),
  assessmentId: uuid("assessment_id").references(() => assessments.id).notNull(),
  className: text("class_name").notNull(),
  competenceId: text("competence_id"),
  subject: text("subject").notNull(),
  assignedAt: timestamp("assigned_at").defaultNow().notNull(),
});
