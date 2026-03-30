import { pgTable, uuid, text, timestamp, boolean, integer } from "drizzle-orm/pg-core";

export const schools = pgTable("schools", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: text("type").notNull(), // "public" | "private"
  city: text("city").notNull(),
  district: text("district").notNull(),
  isPilotSchool: boolean("is_pilot_school").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// B2B school licence — one row per active contract.
// Pilot schools bypass this table via schools.is_pilot_school.
export const schoolLicences = pgTable("school_licences", {
  id: uuid("id").primaryKey().defaultRandom(),
  schoolId: uuid("school_id").notNull().references(() => schools.id),
  status: text("status").notNull().default("active"), // "active" | "suspended" | "expired"
  planType: text("plan_type").notNull().default("standard"), // "standard" | "premium"
  maxTeachers: integer("max_teachers").notNull().default(10),
  startsAt: timestamp("starts_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at"), // null = indefinite
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
