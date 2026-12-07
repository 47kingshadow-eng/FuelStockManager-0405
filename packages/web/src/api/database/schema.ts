import {
  sqliteTable,
  text,
  integer,
  index,
  primaryKey,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import type { Permission } from "../../shared/permissions";
import { user } from "./auth-schema";
export * from "./auth-schema";

export const cards = sqliteTable("fuel_card", {
  id: text().primaryKey(),
  name: text().notNull(),
  price: integer().notNull(),
  threshold: integer().notNull(),
  recipient: text().notNull().default(""),
});
export const movements = sqliteTable(
  "fuel_movement",
  {
    id: text().primaryKey(),
    cardId: text("card_id")
      .notNull()
      .references(() => cards.id),
    kind: text({ enum: ["in", "out"] }).notNull(),
    date: text().notNull(),
    ref: text().notNull(),
    vehicle: text().notNull().default(""),
    driver: text().notNull().default(""),
    destination: text().notNull().default(""),
    ml: integer().notNull(),
    price: integer().notNull(),
    amountCents: integer("amount_cents").notNull(),
    reason: text().notNull().default(""),
    observation: text().notNull().default(""),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    actor: text().notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    revision: integer().notNull().default(1),
    approval: text({ enum: ["pending", "validated"] })
      .notNull()
      .default("validated"),
    approvedAt: text("approved_at"),
    approvedBy: text("approved_by"),
    voided: integer({ mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    index("movement_card_date").on(t.cardId, t.date),
    uniqueIndex("movement_active_ref")
      .on(t.cardId, t.kind, t.ref)
      .where(sql`${t.voided} = 0`),
  ],
);
export const audit = sqliteTable("fuel_audit", {
  id: text().primaryKey(),
  date: text().notNull(),
  actor: text().notNull(),
  action: text().notNull(),
  target: text().notNull(),
  before: text(),
  after: text(),
  ip: text(),
});

export const stationReceipts = sqliteTable("fuel_station_receipt", {
  id: text().primaryKey(),
  storageKey: text("storage_key").notNull(),
  filename: text().notNull(),
  mime: text().notNull(),
  size: integer().notNull(),
  createdAt: text("created_at").notNull(),
  actorId: text("actor_id")
    .notNull()
    .references(() => user.id),
  actor: text().notNull(),
});

export const receiptMovements = sqliteTable(
  "fuel_station_receipt_movement",
  {
    receiptId: text("receipt_id")
      .notNull()
      .references(() => stationReceipts.id),
    movementId: text("movement_id")
      .notNull()
      .references(() => movements.id),
  },
  (t) => [
    primaryKey({ columns: [t.receiptId, t.movementId] }),
    index("receipt_movement_id").on(t.movementId),
  ],
);

export const userPermissions = sqliteTable("fuel_user_permissions", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  permissions: text({ mode: "json" }).$type<Permission[]>().notNull(),
});
