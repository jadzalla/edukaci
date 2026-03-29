import {
  pgTable, uuid, text, integer, timestamp,
} from "drizzle-orm/pg-core";
import { students } from "./users";

export const SUBSCRIPTION_TIERS = {
  eleve: {
    id: "eleve",
    labelFr: "Élève",
    priceXof: 3500,
    durationDays: 30,
    subjectsAllowed: ["MATHS"],
    maxStudents: 1,
  },
  eleve_plus: {
    id: "eleve_plus",
    labelFr: "Élève+",
    priceXof: 6000,
    durationDays: 30,
    subjectsAllowed: ["MATHS", "PC", "SVT"],
    maxStudents: 1,
  },
  famille: {
    id: "famille",
    labelFr: "Famille",
    priceXof: 10000,
    durationDays: 30,
    subjectsAllowed: ["MATHS", "PC", "SVT"],
    maxStudents: 3,
  },
  bac_prep: {
    id: "bac_prep",
    labelFr: "BAC Prep",
    priceXof: 8000,
    durationDays: 270,
    subjectsAllowed: ["MATHS", "PC", "SVT"],
    maxStudents: 1,
  },
} as const;

export type TierId = keyof typeof SUBSCRIPTION_TIERS;

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  studentId: uuid("student_id").references(() => students.id).notNull(),
  tierId: text("tier_id").notNull(),
  amountXof: integer("amount_xof").notNull(),
  provider: text("provider").notNull(),
  providerTransactionId: text("provider_transaction_id").unique(),
  status: text("status").notNull().default("pending"),
  webhookPayload: text("webhook_payload"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

export const subscriptions = pgTable("subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  studentId: uuid("student_id").references(() => students.id).notNull(),
  tierId: text("tier_id").notNull(),
  paymentId: uuid("payment_id").references(() => payments.id),
  status: text("status").notNull().default("active"),
  subjectsAllowed: text("subjects_allowed").array().notNull(),
  startsAt: timestamp("starts_at").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
