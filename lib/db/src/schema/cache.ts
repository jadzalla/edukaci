import { pgTable, uuid, text, timestamp } from "drizzle-orm/pg-core";
import { teachers } from "./users";
import { lecons } from "./curriculum";

// Cache for generated lesson plans.
// Key: teacherId + leconId + className. TTL: 24h (filtered at query time).
// Prevents duplicate Claude calls when a teacher regenerates the same plan.
export const lessonPlanCache = pgTable("lesson_plan_cache", {
  id: uuid("id").primaryKey().defaultRandom(),
  teacherId: uuid("teacher_id").notNull().references(() => teachers.id),
  leconId: text("lecon_id").notNull().references(() => lecons.id),
  className: text("class_name").notNull(),
  planMarkdown: text("plan_markdown").notNull(),
  generatedAt: timestamp("generated_at").defaultNow().notNull(),
});
