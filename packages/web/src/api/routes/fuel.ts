import { ORPCError } from "@orpc/server";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { CARD_ID, CEMENT_REASON, DEFAULTS, MOTIFS, REFERENCE_PREFIX } from "../../shared/fuel";
import {
  amountForMl,
  rechargeReference,
  stockTimeline,
  type StockMovement,
} from "../../shared/stock";
import { db } from "../database";
import { audit, cards, movements } from "../database/schema";
import {
  type Permission,
  movementPagePermissions,
  settingsPermissions,
} from "../../shared/permissions";
import { authed, permitted, requireAny } from "../middleware/session";
import { auditRecord } from "./accounts";

const code = z.string().trim().toUpperCase().min(1).max(90);
const required = z.string().trim().min(1).max(150);
const common = {
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((v) => {
      const d = new Date(v + "T00:00:00Z");
      return (
        Number.isFinite(+d) && d.toISOString().slice(0, 10) === v && Number(v.slice(0, 4)) >= 1900
      );
    }, "Date invalide."),
  litres: z
    .number()
    .min(0.001)
    .max(100_000_000)
    .refine((q) => Math.abs(q * 1000 - Math.round(q * 1000)) < 0.0001, "Trois décimales maximum."),
  observation: z.string().trim().max(1500).default(""),
};
const movement = z
  .discriminatedUnion("kind", [
    z.object({ ...common, kind: z.literal("in"), ref: code.optional() }),
    z.object({
      ...common,
      kind: z.literal("out"),
      ref: z.string().trim().toUpperCase().max(90).default(""),
      vehicle: code,
      driver: required,
      destination: required,
      reason: z.enum(MOTIFS),
    }),
  ])
  .refine((r) => r.kind !== "out" || r.reason !== CEMENT_REASON || !!r.ref, {
    message: "Le nº d’ATC est obligatoire pour une livraison de ciment.",
    path: ["ref"],
  })
  .refine((r) => r.kind !== "out" || r.reason !== "Autre" || !!r.observation, {
    message: "Un commentaire est obligatoire pour le motif « Autre ».",
    path: ["observation"],
  });
type Entry = z.output<typeof movement>;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const active = and(eq(movements.cardId, CARD_ID), eq(movements.voided, false));
const validated = and(active, eq(movements.approval, "validated"));
const fail = (message: string) => new ORPCError("BAD_REQUEST", { message });
const getCard = async (tx: Tx) =>
  (await tx.select().from(cards).where(eq(cards.id, CARD_ID)).get()) ?? {
    id: CARD_ID,
    name: "Carte principale",
    ...DEFAULTS,
  };
const stockRows = (tx: Tx) =>
  tx
    .select({
      id: movements.id,
      date: movements.date,
      createdAt: movements.createdAt,
      kind: movements.kind,
      ml: movements.ml,
    })
    .from(movements)
    .where(validated);

function validateStock(previous: StockMovement[], proposed: StockMovement[]) {
  const { deficits: oldDeficits } = stockTimeline(previous);
  const { deficits } = stockTimeline(proposed);
  for (const [id, deficit] of deficits) {
    const old = oldDeficits.get(id);
    // Preserve legacy movements, but do not allow a write to create or worsen a shortfall.
    if (!old || old.date !== deficit.date || old.ml < deficit.ml) {
      const date = deficit.date.split("-").reverse().join("/");
      throw fail(
        `Stock insuffisant le ${date}. Vérifiez le volume de la recharge qui précède cette sortie.`,
      );
    }
  }
}

function allocateRecharge(date: string, refs: Iterable<string>) {
  const base = rechargeReference(date);
  const reserved = new Set(Array.from(refs, (ref) => ref.trim().toUpperCase()));
  if (!reserved.has(base)) return base;
  let n = 2;
  while (reserved.has(`${base}-${String(n).padStart(2, "0")}`)) n++;
  return `${base}-${String(n).padStart(2, "0")}`;
}
// Reserve existing (including cancelled) and explicitly supplied references before generating.
function referenceAllocator(refs: Iterable<string>) {
  const last = new Map<string, bigint>();
  for (const ref of refs) {
    const match = /^([A-Z]{3})-([0-9]+)$/.exec(ref.toUpperCase());
    if (!match) continue;
    const n = BigInt(match[2]);
    if (n > (last.get(match[1]) ?? 0n)) last.set(match[1], n);
  }
  return (r: Entry) => {
    if (r.ref) return r.ref;
    if (r.kind !== "out" || r.reason === CEMENT_REASON)
      throw fail("Une référence ou un nº d’ATC est obligatoire pour ce mouvement.");
    const prefix = REFERENCE_PREFIX[r.reason];
    const n = (last.get(prefix) ?? 0n) + 1n;
    last.set(prefix, n);
    return `${prefix}-${String(n).padStart(6, "0")}`;
  };
}
const cardReferences = (tx: Tx) =>
  tx
    .select({ kind: movements.kind, ref: movements.ref, voided: movements.voided })
    .from(movements)
    .where(eq(movements.cardId, CARD_ID));
function fields(r: Entry & { ref: string }, price: number) {
  const ml = Math.round(r.litres * 1000);
  return {
    kind: r.kind,
    date: r.date,
    ref: r.ref,
    ml,
    price,
    amountCents: amountForMl(ml, price),
    observation: r.observation,
    vehicle: r.kind === "out" ? r.vehicle : "",
    driver: r.kind === "out" ? r.driver : "",
    destination: r.kind === "out" ? r.destination : "",
    reason: r.kind === "out" ? r.reason : "",
  };
}
async function insert(
  input: Entry[],
  actor: { id: string; name: string },
  isImport: boolean,
  expectedPrice?: number,
) {
  return db.transaction(async (tx) => {
    const existing = await cardReferences(tx);
    const known = new Set(
      existing.filter((r) => !r.voided).map((r) => `${r.kind}:${r.ref.trim().toUpperCase()}`),
    );
    const pending = input.filter((r) => {
      if (r.kind === "in" || !r.ref) return true;
      const key = `${r.kind}:${r.ref}`;
      if (known.has(key)) {
        if (isImport) return false;
        throw fail(`Référence ou ATC déjà enregistré : ${r.ref}.`);
      }
      known.add(key);
      return true;
    });
    const skipped = input.length - pending.length;
    if (!pending.length) return { count: 0, skipped, reference: null };

    const card = await getCard(tx);
    if (expectedPrice !== undefined && expectedPrice !== card.price)
      throw new ORPCError("CONFLICT", {
        message: "Le prix a changé. Vérifiez le montant dans le nouvel aperçu.",
      });
    await tx.insert(cards).values(card).onConflictDoNothing();
    const allocate = referenceAllocator(
      [...existing, ...pending].filter((r) => r.kind === "out").map((r) => r.ref ?? ""),
    );
    const chronology = await tx
      .select({ createdAt: movements.createdAt })
      .from(movements)
      .where(active);
    const lastCreatedAt = chronology.reduce(
      (max, r) => Math.max(max, Date.parse(r.createdAt) || 0),
      0,
    );
    const now = new Date(Math.max(Date.now(), lastCreatedAt + 1)).toISOString();
    const rechargeRefs = existing.filter((r) => r.kind === "in").map((r) => r.ref);
    const rows = pending.map((r) => {
      const ref = r.kind === "in" ? allocateRecharge(r.date, rechargeRefs) : allocate(r);
      if (r.kind === "in") rechargeRefs.push(ref);
      return {
        ...fields({ ...r, ref }, card.price),
        id: crypto.randomUUID(),
        cardId: CARD_ID,
        actorId: actor.id,
        actor: actor.name,
        createdAt: now,
        updatedAt: now,
        revision: 1,
        approval: "pending" as const,
        voided: false,
      };
    });
    for (let i = 0; i < rows.length; i += 30) {
      const batch = rows.slice(i, i + 30);
      await tx.insert(movements).values(batch);
      await tx
        .insert(audit)
        .values(
          batch.map((r) =>
            auditRecord(
              actor.name,
              isImport
                ? "Import Excel"
                : r.kind === "in"
                  ? "Recharge enregistrée"
                  : "Consommation enregistrée",
              r.ref,
              undefined,
              r,
            ),
          ),
        );
    }
    return { count: rows.length, skipped, reference: isImport ? null : (rows[0]?.ref ?? null) };
  });
}
const withCycles = (
  rows: (typeof movements.$inferSelect)[],
  timeline: ReturnType<typeof stockTimeline>,
) =>
  rows.map((row) => {
    const cycle = timeline.recharges.get(row.id);
    return {
      ...row,
      rechargeStock: cycle
        ? { ...cycle, beforeCents: amountForMl(cycle.beforeMl, row.price) }
        : null,
    };
  });
const can = (permissions: Permission[], key: Permission) => permissions.includes(key);
const ledgerRows = (where: typeof active = active) =>
  db
    .select()
    .from(movements)
    .where(where)
    .orderBy(desc(movements.date), desc(movements.createdAt), desc(movements.id));
const snapshotPermissions = [
  ...movementPagePermissions("in"),
  ...movementPagePermissions("out"),
  ...settingsPermissions,
  "stock.view",
  "history.view",
  "reports.view",
  "receipts.view",
  "receipts.manage",
  "recharge.request",
] satisfies Permission[];
export const fuel = {
  snapshot: permitted(...snapshotPermissions).handler(async ({ context }) => {
    const { id, permissions } = context.me;
    const card = (await db.select().from(cards).where(eq(cards.id, CARD_ID)).get()) ?? {
      id: CARD_ID,
      name: "Carte principale",
      ...DEFAULTS,
    };
    const rows = await ledgerRows();
    const actual = rows.filter((r) => r.approval === "validated");
    const timeline = stockTimeline(actual);
    const visible = rows.filter(
      (r) =>
        can(permissions, `${r.kind}.view`) ||
        (r.approval === "pending" &&
          (can(permissions, `${r.kind}.approve`) ||
            (r.actorId === id &&
              (can(permissions, `${r.kind}.edit`) || can(permissions, `${r.kind}.delete`))))),
    );
    const setting = can(permissions, "settings.view");
    const showStock = can(permissions, "stock.view") || can(permissions, "recharge.request");
    return {
      card: {
        ...card,
        price:
          setting ||
          showStock ||
          ["in.create", "in.edit", "out.create", "out.edit", "out.import", "settings.price"].some(
            (p) => can(permissions, p as Permission),
          )
            ? card.price
            : DEFAULTS.price,
        threshold:
          setting || showStock || can(permissions, "settings.threshold")
            ? card.threshold
            : DEFAULTS.threshold,
        recipient:
          setting || can(permissions, "settings.general") || can(permissions, "recharge.request")
            ? card.recipient
            : "",
      },
      balance: showStock ? timeline.balanceMl / 1000 : null,
      lastRecharge: showStock ? timeline.lastRechargeMl / 1000 : null,
      rows: withCycles(visible, timeline),
    };
  }),
  report: permitted("reports.view")
    .input(
      z.object({
        group: z.enum(["reason", "vehicle", "period"]),
        period: z.enum(["day", "week", "month", "year"]),
        from: z.union([z.iso.date(), z.literal("")]),
        to: z.union([z.iso.date(), z.literal("")]),
        format: z.enum(["excel", "pdf"]).optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      if (input.format) requireAny(context.me, `export.${input.format}`);
      const week = (date: string) => {
        const d = new Date(date + "T00:00:00Z");
        d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
        return d.toISOString().slice(0, 10);
      };
      const { group, period, from, to } = input;
      const groups = new Map<string, { ml: number; cents: number }>();
      for (const r of await ledgerRows(and(validated, eq(movements.kind, "out")))) {
        if ((from && r.date < from) || (to && r.date > to)) continue;
        const key =
          group === "reason"
            ? r.reason
            : group === "vehicle"
              ? r.vehicle
              : period === "day"
                ? r.date
                : period === "week"
                  ? week(r.date)
                  : r.date.slice(0, period === "month" ? 7 : 4);
        const total = groups.get(key) ?? { ml: 0, cents: 0 };
        total.ml += r.ml;
        total.cents += r.amountCents;
        groups.set(key, total);
      }
      return [...groups].sort((a, b) =>
        group === "period" ? b[0].localeCompare(a[0]) : b[1].ml - a[1].ml,
      );
    }),
  export: permitted("export.excel", "export.pdf")
    .input(z.object({ kind: z.enum(["all", "in", "out"]), format: z.enum(["excel", "pdf"]) }))
    .handler(async ({ context, input }) => {
      requireAny(context.me, `export.${input.format}`);
      requireAny(context.me, input.kind === "all" ? "history.view" : `${input.kind}.view`);
      const all = await ledgerRows(validated);
      return withCycles(
        all.filter(
          (r) =>
            (input.kind === "all" || r.kind === input.kind) &&
            can(context.me.permissions, `${r.kind}.view`),
        ),
        stockTimeline(all),
      );
    }),
  add: authed.input(movement).handler(({ context, input }) => {
    requireAny(context.me, `${input.kind}.create`);
    return insert([input], context.me, false);
  }),
  import: permitted("out.import")
    .input(
      z.object({
        entries: z.array(movement).min(1).max(1500),
        expectedPrice: z.number().int().positive(),
      }),
    )
    .handler(async ({ context, input }) => {
      if (input.entries.some((r) => r.kind !== "out"))
        throw fail("Seules les consommations peuvent être importées.");
      return insert(input.entries, context.me, true, input.expectedPrice);
    }),
  edit: permitted("in.edit", "out.edit")
    .input(z.object({ id: z.string(), revision: z.number().int(), row: movement }))
    .handler(async ({ context, input }) =>
      db.transaction(async (tx) => {
        const [old] = await tx
          .select()
          .from(movements)
          .where(and(active, eq(movements.id, input.id)));
        if (!old) throw new ORPCError("NOT_FOUND");
        requireAny(context.me, `${old.kind}.edit`);
        if (old.revision !== input.revision)
          throw new ORPCError("CONFLICT", {
            message: "Cette opération a changé. Ouvrez-la de nouveau.",
          });
        if (input.row.kind !== old.kind)
          throw fail("Le type de mouvement ne peut pas être modifié.");
        const row = input.row;
        const ref =
          row.kind === "in"
            ? row.date === old.date
              ? old.ref
              : allocateRecharge(
                  row.date,
                  (await cardReferences(tx)).filter((r) => r.kind === "in").map((r) => r.ref),
                )
            : row.ref ||
              referenceAllocator(
                (await cardReferences(tx)).filter((r) => r.kind === "out").map((r) => r.ref),
              )(row);
        const [duplicate] = await tx
          .select({ id: movements.id })
          .from(movements)
          .where(
            and(
              active,
              eq(movements.kind, old.kind),
              sql`upper(${movements.ref}) = ${ref}`,
              ne(movements.id, old.id),
            ),
          );
        if (duplicate) throw fail(`Référence ou ATC déjà enregistré : ${ref}.`);
        const set = {
          ...fields({ ...input.row, ref }, old.price),
          revision: old.revision + 1,
          updatedAt: new Date().toISOString(),
        };
        const previous = await stockRows(tx);
        validateStock(
          previous,
          previous.map((r) => (r.id === old.id ? { ...r, ...set } : r)),
        );
        await tx.update(movements).set(set).where(eq(movements.id, old.id));
        await tx
          .insert(audit)
          .values(
            auditRecord(context.me.name, "Opération modifiée", old.ref, old, { ...old, ...set }),
          );
        return { ok: true };
      }),
    ),
  cancel: permitted("in.delete", "out.delete")
    .input(z.object({ id: z.string(), revision: z.number().int(), reason: required }))
    .handler(async ({ context, input }) =>
      db.transaction(async (tx) => {
        const [old] = await tx
          .select()
          .from(movements)
          .where(and(active, eq(movements.id, input.id)));
        if (!old) throw new ORPCError("NOT_FOUND");
        requireAny(context.me, `${old.kind}.delete`);
        if (old.revision !== input.revision)
          throw new ORPCError("CONFLICT", {
            message: "Cette opération a changé. Ouvrez-la de nouveau.",
          });
        const previous = await stockRows(tx);
        validateStock(
          previous,
          previous.filter((r) => r.id !== old.id),
        );
        const set = {
          voided: true,
          revision: old.revision + 1,
          updatedAt: new Date().toISOString(),
        };
        await tx.update(movements).set(set).where(eq(movements.id, old.id));
        await tx.insert(audit).values(
          auditRecord(context.me.name, "Opération annulée", old.ref, old, {
            ...old,
            ...set,
            motifAnnulation: input.reason,
          }),
        );
        return { ok: true };
      }),
    ),
  approve: permitted("in.approve", "out.approve")
    .input(z.object({ id: z.string(), revision: z.number().int() }))
    .handler(({ context, input }) =>
      db.transaction(async (tx) => {
        const old = await tx
          .select()
          .from(movements)
          .where(and(active, eq(movements.id, input.id)))
          .get();
        if (!old) throw new ORPCError("NOT_FOUND");
        requireAny(context.me, `${old.kind}.approve`);
        if (old.approval !== "pending" || old.revision !== input.revision)
          throw new ORPCError("CONFLICT", {
            message: "Cette opération n’est plus en attente ou a changé. Actualisez le registre.",
          });
        const previous = await stockRows(tx);
        validateStock(previous, [...previous, old]);
        const date = new Date().toISOString();
        const next = {
          approval: "validated" as const,
          approvedAt: date,
          approvedBy: context.me.name,
          updatedAt: date,
          revision: old.revision + 1,
        };
        await tx.update(movements).set(next).where(eq(movements.id, old.id));
        await tx
          .insert(audit)
          .values(
            auditRecord(
              context.me.name,
              "Opération validée",
              old.ref,
              old,
              { ...old, ...next },
              context.session.ipAddress,
            ),
          );
        return { ok: true };
      }),
    ),
  configure: permitted("settings.general", "settings.price", "settings.threshold")
    .input(
      z
        .object({
          price: z.number().int().positive().max(100_000),
          threshold: z.number().int().positive().max(100_000_000),
          recipient: z.union([z.literal(""), z.email().max(220)]),
        })
        .partial()
        .refine((input) => Object.keys(input).length > 0),
    )
    .handler(async ({ context, input }) =>
      db.transaction(async (tx) => {
        if (input.price !== undefined) requireAny(context.me, "settings.price");
        if (input.threshold !== undefined) requireAny(context.me, "settings.threshold");
        if (input.recipient !== undefined) requireAny(context.me, "settings.general");
        const old = await getCard(tx);
        const next = { ...old, ...input };
        await tx.insert(cards).values(next).onConflictDoUpdate({ target: cards.id, set: input });
        await tx
          .insert(audit)
          .values(auditRecord(context.me.name, "Paramètres modifiés", old.name, old, next));
        return { ok: true };
      }),
    ),
};
