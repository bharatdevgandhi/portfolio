import { pgTable, text, timestamp, integer, primaryKey } from "drizzle-orm/pg-core";

// Contains no IPs, URLs, emails, user agents or free-form event properties.
export const homeExperimentVisitors = pgTable("home_experiment_visitors", {
  experiment: text("experiment").notNull(),
  visitor: text("visitor").notNull(),
  variant: text("variant").notNull(),
  exposedAt: timestamp("exposed_at", { withTimezone: true }).notNull(),
  contactAt: timestamp("contact_at", { withTimezone: true }),
  resumeAt: timestamp("resume_at", { withTimezone: true }),
  exploreAt: timestamp("explore_at", { withTimezone: true }),
}, (table) => [primaryKey({ columns: [table.experiment, table.visitor] })]);

// Aggregate-only operational health; never a raw rejected request body.
export const homeExperimentHealth = pgTable("home_experiment_health", {
  experiment: text("experiment").notNull(),
  day: text("day").notNull(),
  metric: text("metric").notNull(),
  count: integer("count").notNull().default(0),
}, (table) => [primaryKey({ columns: [table.experiment, table.day, table.metric] })]);
