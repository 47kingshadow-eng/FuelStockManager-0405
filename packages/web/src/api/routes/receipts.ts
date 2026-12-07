import { ORPCError } from "@orpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { CARD_ID } from "../../shared/fuel";
import { RECEIPT_MAX_BYTES, RECEIPT_MAX_OPERATIONS, RECEIPT_TYPES } from "../../shared/receipts";
import { db } from "../database";
import { audit, movements, receiptMovements, stationReceipts } from "../database/schema";
import {
  createReadUrl,
  createUploadUrl,
  deleteReceiptObject,
  removeReceiptObject,
  storeVerifiedReceipt,
} from "../lib/receipt-storage";
import { receiptScope, visibleKinds } from "../lib/receipt-access";
import { permitted } from "../middleware/session";
import { auditRecord } from "./accounts";

const file = z.object({
  filename: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((name) => !/[\p{Cc}\p{Cs}/\\]/u.test(name)),
  mime: z.enum(RECEIPT_TYPES),
  size: z.number().int().min(1).max(RECEIPT_MAX_BYTES),
});
const ticket = z.uuid();
const stagingKey = (actor: string, id: string) =>
  `fuel/receipts/staging/${encodeURIComponent(actor)}/${id}`;
const receiptColumns = {
  id: stationReceipts.id,
  filename: stationReceipts.filename,
  size: stationReceipts.size,
  mime: stationReceipts.mime,
  createdAt: stationReceipts.createdAt,
  actor: stationReceipts.actor,
};
const movementColumns = {
  id: movements.id,
  ref: movements.ref,
  date: movements.date,
  kind: movements.kind,
  vehicle: movements.vehicle,
  voided: movements.voided,
};

export const receipts = {
  list: permitted("receipts.view", "receipts.manage").handler(async ({ context }) => {
    const rows = await db
      .select({ receipt: receiptColumns, movement: movementColumns })
      .from(stationReceipts)
      .innerJoin(receiptMovements, eq(receiptMovements.receiptId, stationReceipts.id))
      .innerJoin(
        movements,
        and(eq(movements.id, receiptMovements.movementId), eq(movements.cardId, CARD_ID)),
      )
      .where(receiptScope(context.me.permissions))
      .orderBy(desc(stationReceipts.createdAt), desc(movements.date));
    const items = new Map<
      string,
      (typeof rows)[number]["receipt"] & { operations: (typeof rows)[number]["movement"][] }
    >();
    for (const row of rows) {
      const item = items.get(row.receipt.id);
      if (item) item.operations.push(row.movement);
      else items.set(row.receipt.id, { ...row.receipt, operations: [row.movement] });
    }
    return [...items.values()];
  }),
  prepare: permitted("receipts.manage")
    .input(file)
    .handler(async ({ context, input }) => {
      const id = crypto.randomUUID();
      const url = await createUploadUrl(stagingKey(context.me.id, id), input.mime, input.size);
      return { id, url };
    }),
  commit: permitted("receipts.manage")
    .input(
      file.extend({
        id: ticket,
        movementIds: z.array(z.string().min(1).max(128)).min(1).max(RECEIPT_MAX_OPERATIONS),
      }),
    )
    .handler(async ({ input, context }) => {
      const { id, filename, mime, size } = input;
      const movementIds = [...new Set(input.movementIds)];
      const stage = stagingKey(context.me.id, id);
      const storageKey = `fuel/receipts/files/${crypto.randomUUID()}`;
      const createdAt = new Date().toISOString();
      const actorId = context.me.id;
      const actor = context.me.name;
      let written = false;
      try {
        const already = await db
          .select({ id: stationReceipts.id })
          .from(stationReceipts)
          .where(and(eq(stationReceipts.id, id), eq(stationReceipts.actorId, actorId)))
          .get();
        if (already) return { id };
        await storeVerifiedReceipt(stage, storageKey, mime, size);
        written = true;
        await db.transaction(async (tx) => {
          const selected = await tx
            .select({ id: movements.id })
            .from(movements)
            .where(
              and(
                eq(movements.cardId, CARD_ID),
                eq(movements.voided, false),
                eq(movements.approval, "validated"),
                inArray(movements.kind, visibleKinds(context.me.permissions)),
                inArray(movements.id, movementIds),
              ),
            );
          if (selected.length !== movementIds.length)
            throw new ORPCError("BAD_REQUEST", {
              message:
                "Au moins une opération est introuvable ou a été annulée. Revoyez la sélection.",
            });
          const linked = await tx
            .select({ id: receiptMovements.movementId })
            .from(receiptMovements)
            .where(inArray(receiptMovements.movementId, movementIds))
            .get();
          if (linked)
            throw new ORPCError("CONFLICT", {
              message:
                "Une ou plusieurs opérations ont déjà un justificatif. Vérifiez la sélection mise à jour, puis réessayez.",
            });
          await tx
            .insert(stationReceipts)
            .values({ id, filename, mime, size, storageKey, createdAt, actorId, actor });
          await tx
            .insert(receiptMovements)
            .values(movementIds.map((movementId) => ({ receiptId: id, movementId })));
          await tx.insert(audit).values(
            auditRecord(actor, "Import d’un reçu de station", filename, undefined, {
              id,
              movementIds,
            }),
          );
        });
        return { id };
      } catch (e) {
        if (written) await deleteReceiptObject(storageKey);
        if (e instanceof ORPCError) throw e;
        throw new ORPCError("INTERNAL_SERVER_ERROR", {
          message: "Le justificatif n’a pas pu être enregistré. Réessayez.",
        });
      } finally {
        await deleteReceiptObject(stage);
      }
    }),
  remove: permitted("receipts.manage")
    .input(z.strictObject({ id: ticket, reason: z.string().trim().min(1).max(150) }))
    .handler(async ({ context, input }) => {
      const { id, reason } = input;
      const receipt = await db.transaction(async (tx) => {
        const file = await tx
          .select({ filename: stationReceipts.filename, key: stationReceipts.storageKey })
          .from(stationReceipts)
          .innerJoin(receiptMovements, eq(receiptMovements.receiptId, stationReceipts.id))
          .innerJoin(movements, eq(movements.id, receiptMovements.movementId))
          .where(
            and(
              eq(stationReceipts.id, id),
              eq(movements.cardId, CARD_ID),
              receiptScope(context.me.permissions),
            ),
          )
          .get();
        if (!file)
          throw new ORPCError("NOT_FOUND", {
            message: "Justificatif introuvable ou déjà supprimé.",
          });
        const linked = await tx
          .select({ id: receiptMovements.movementId, ref: movements.ref })
          .from(receiptMovements)
          .innerJoin(movements, eq(movements.id, receiptMovements.movementId))
          .where(eq(receiptMovements.receiptId, id));
        await tx.delete(receiptMovements).where(eq(receiptMovements.receiptId, id));
        await tx.delete(stationReceipts).where(eq(stationReceipts.id, id));
        await tx.insert(audit).values(
          auditRecord(context.me.name, "Suppression d’un reçu de station", file.filename, {
            id,
            movementIds: linked.map((op) => op.id),
            references: linked.map((op) => op.ref),
            motifSuppression: reason,
          }),
        );
        return file;
      });
      try {
        await removeReceiptObject(receipt.key);
        return { fileDeleted: true };
      } catch {
        // The database removal is committed; any previously signed URLs expire independently.
        console.error("Receipt file cleanup failed", { id, key: receipt.key });
        return { fileDeleted: false };
      }
    }),
  open: permitted("receipts.view")
    .input(z.object({ id: ticket, download: z.boolean() }))
    .handler(async ({ input, context }) => {
      const file = await db
        .select({
          filename: stationReceipts.filename,
          mime: stationReceipts.mime,
          key: stationReceipts.storageKey,
        })
        .from(stationReceipts)
        .innerJoin(receiptMovements, eq(receiptMovements.receiptId, stationReceipts.id))
        .innerJoin(
          movements,
          and(eq(movements.id, receiptMovements.movementId), eq(movements.cardId, CARD_ID)),
        )
        .where(and(eq(stationReceipts.id, input.id), receiptScope(context.me.permissions)))
        .get();
      if (!file) throw new ORPCError("NOT_FOUND", { message: "Justificatif introuvable." });
      return { url: await createReadUrl(file.key, file.filename, file.mime, input.download) };
    }),
};
