import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { CARD_ID, DEFAULTS, today } from "../../shared/fuel";
import type { Permission } from "../../shared/permissions";
import { receiptScope } from "../lib/receipt-access";
import { amountForMl, stockTimeline } from "../../shared/stock";
import { db } from "../database";
import { cards, movements, receiptMovements, stationReceipts } from "../database/schema";

const active = and(
  eq(movements.cardId, CARD_ID),
  eq(movements.voided, false),
  eq(movements.approval, "validated"),
);
const size = 8;
export const filters = {
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  reference: z.string().trim().min(1).max(120).optional(),
};
export const filterSchema = z.object(filters);
export const operationSchema = z.object({ ...filters, kind: z.enum(["out", "in"]) });
type Filter = z.infer<typeof filterSchema>;
const reversed = ({ from, to }: Filter) => Boolean(from && to && from > to);
const filtered = ({ from, to, reference }: Filter) =>
  and(
    active,
    from ? gte(movements.date, from) : undefined,
    to ? lte(movements.date, to) : undefined,
    reference ? sql`upper(${movements.ref}) = upper(${reference})` : undefined,
  );

export async function stockData() {
  const [rows, snapshots] = await db.batch([
    db
      .select({
        id: movements.id,
        date: movements.date,
        createdAt: movements.createdAt,
        kind: movements.kind,
        ml: movements.ml,
      })
      .from(movements)
      .where(active),
    db
      .select({ threshold: cards.threshold, price: cards.price })
      .from(cards)
      .where(eq(cards.id, CARD_ID)),
  ]);
  const { balanceMl } = stockTimeline(rows);
  const litres = balanceMl / 1000;
  const thresholdLitres = snapshots[0]?.threshold ?? DEFAULTS.threshold;
  return {
    date: today(),
    litres,
    fcfa: amountForMl(balanceMl, snapshots[0]?.price ?? DEFAULTS.price) / 100,
    thresholdLitres,
    status:
      litres <= thresholdLitres
        ? "critique"
        : litres <= thresholdLitres * 1.25
          ? "faible"
          : "normal",
  };
}

export async function operationsData(
  permissions: Permission[],
  input: z.infer<typeof operationSchema>,
) {
  if (!permissions.includes(`${input.kind}.view`))
    return { error: "Vous ne pouvez pas consulter ces opérations dans l’assistant." };
  if (reversed(input)) return { error: "La date de début doit précéder la date de fin." };
  const where = and(filtered(input), eq(movements.kind, input.kind));
  const [total, rows] = await db.batch([
    db
      .select({
        count: sql<number>`count(*)`,
        ml: sql<number>`coalesce(sum(${movements.ml}), 0)`,
        cents: sql<number>`coalesce(sum(${movements.amountCents}), 0)`,
      })
      .from(movements)
      .where(where),
    db
      .select({
        date: movements.date,
        reference: movements.ref,
        ml: movements.ml,
        cents: movements.amountCents,
      })
      .from(movements)
      .where(where)
      .orderBy(desc(movements.date), desc(movements.createdAt))
      .limit(size),
  ]);
  const { count, ml, cents } = total[0]!;
  return {
    count,
    litres: ml / 1000,
    fcfa: cents / 100,
    truncated: count > rows.length,
    rows: rows.map(({ ml, cents, reference, date }) => ({
      reference: reference.slice(0, 120),
      date,
      litres: ml / 1000,
      fcfa: cents / 100,
    })),
  };
}

export async function receiptsData(permissions: Permission[], input: Filter) {
  if (!permissions.includes("receipts.view"))
    return { error: "Vous ne pouvez pas consulter les reçus." };
  if (reversed(input)) return { error: "La date de début doit précéder la date de fin." };
  const rows = await db
    .select({ filename: stationReceipts.filename, reference: movements.ref, date: movements.date })
    .from(stationReceipts)
    .innerJoin(receiptMovements, eq(receiptMovements.receiptId, stationReceipts.id))
    .innerJoin(movements, eq(movements.id, receiptMovements.movementId))
    .where(and(filtered(input), receiptScope(permissions)))
    .orderBy(desc(movements.date), desc(stationReceipts.createdAt))
    .limit(size + 1);
  return {
    truncated: rows.length > size,
    rows: rows.slice(0, size).map((row) => ({
      ...row,
      filename: row.filename.slice(0, 160),
      reference: row.reference.slice(0, 120),
    })),
  };
}
