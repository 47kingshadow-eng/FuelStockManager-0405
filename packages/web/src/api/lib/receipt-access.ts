import { and, eq, inArray, notExists, or } from "drizzle-orm";
import type { Permission } from "../../shared/permissions";
import { db } from "../database";
import { movements, receiptMovements, stationReceipts } from "../database/schema";
export const visibleKinds = (permissions: Permission[]) =>
  (["in", "out"] as const).filter((kind) => permissions.includes(`${kind}.view`));
export const receiptScope = (permissions: Permission[]) =>
  notExists(
    db
      .select({ id: receiptMovements.movementId })
      .from(receiptMovements)
      .innerJoin(movements, eq(movements.id, receiptMovements.movementId))
      .where(
        and(
          eq(receiptMovements.receiptId, stationReceipts.id),
          or(
            eq(movements.approval, "pending"),
            inArray(
              movements.kind,
              (["in", "out"] as const).filter((kind) => !permissions.includes(`${kind}.view`)),
            ),
          ),
        ),
      ),
  );
