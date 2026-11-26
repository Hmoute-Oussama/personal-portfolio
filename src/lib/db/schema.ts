import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const recommendationStatus = pgEnum("recommendation_status", [
  "pending",
  "approved",
  "rejected",
]);

export const contactStatus = pgEnum("contact_status", ["new", "read", "archived"]);
export const deliveryStatus = pgEnum("delivery_status", ["pending", "sent", "failed"]);

export const recommendations = pgTable(
  "recommendations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 80 }).notNull(),
    title: varchar("title", { length: 120 }),
    content: text("content").notNull(),
    relationship: varchar("relationship", { length: 120 }),
    status: recommendationStatus("status").default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (table) => [index("recommendations_status_created_idx").on(table.status, table.createdAt)],
);

export const contactMessages = pgTable(
  "contact_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 80 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    subject: varchar("subject", { length: 160 }).notNull(),
    message: text("message").notNull(),
    status: contactStatus("status").default("new").notNull(),
    deliveryStatus: deliveryStatus("delivery_status").default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("contact_messages_status_created_idx").on(table.status, table.createdAt)],
);

export const portfolioStars = pgTable("portfolio_stars", {
  id: uuid("id").defaultRandom().primaryKey(),
  visitorKey: varchar("visitor_key", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [uniqueIndex("portfolio_stars_visitor_idx").on(table.visitorKey)]);

export const projectAppreciations = pgTable(
  "project_appreciations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectSlug: varchar("project_slug", { length: 80 }).notNull(),
    visitorKey: varchar("visitor_key", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("project_appreciations_project_visitor_idx").on(
      table.projectSlug,
      table.visitorKey,
    ),
  ],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").default(1).notNull(),
});

export const portfolioSettings = pgTable("portfolio_settings", {
  id: integer("id").primaryKey(),
  currentProject: text("current_project").default("").notNull(),
  technicalFocus: text("technical_focus").default("").notNull(),
  learning: text("learning").default("").notNull(),
  objective: text("objective").default("").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
