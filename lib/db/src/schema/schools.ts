import { pgTable, uuid, text, timestamp, boolean } from "drizzle-orm/pg-core";

export const schools = pgTable("schools", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: text("type").notNull(), // "public" | "private"
  city: text("city").notNull(),
  district: text("district").notNull(),
  isPilotSchool: boolean("is_pilot_school").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
