import { pgTable, uuid, text, timestamp } from "drizzle-orm/pg-core";

export const schools = pgTable("schools", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: text("type").notNull(), // "public" | "private"
  city: text("city").notNull(),
  district: text("district").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
