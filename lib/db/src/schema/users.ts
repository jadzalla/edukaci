import { pgTable, uuid, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { schools } from "./schools";

export const students = pgTable("students", {
  id: uuid("id").primaryKey().defaultRandom(),
  fullName: text("full_name").notNull(),
  schoolId: uuid("school_id").references(() => schools.id).notNull(),
  grade: text("grade").notNull().default("3eme"),
  gender: text("gender"), // "F" | "M" | null — nullable, set at enrollment
  parentPhone: text("parent_phone"),
  parentWhatsappConsent: boolean("parent_whatsapp_consent").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const teachers = pgTable("teachers", {
  id: uuid("id").primaryKey().defaultRandom(),
  fullName: text("full_name").notNull(),
  schoolId: uuid("school_id").references(() => schools.id).notNull(),
  subjectAssignments: text("subject_assignments").array().notNull().default([]),
  classAssignments: text("class_assignments").array().notNull().default([]),
  lastPreparedLeconId: text("last_prepared_lecon_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const teacherStudents = pgTable("teacher_students", {
  teacherId: uuid("teacher_id").references(() => teachers.id).notNull(),
  studentId: uuid("student_id").references(() => students.id).notNull(),
  className: text("class_name").notNull(),
});
