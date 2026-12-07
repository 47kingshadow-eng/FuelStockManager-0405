import type { client } from "./api";
import { today } from "../../shared/fuel";
import { amountForMl, stockTimeline } from "../../shared/stock";
export type Snapshot = Awaited<ReturnType<typeof client.fuel.snapshot>>;
export type Row = Snapshot["rows"][number];
export type Card = Snapshot["card"];
export type Draft = Parameters<typeof client.fuel.add>[0];
export type Me = NonNullable<Awaited<ReturnType<typeof client.accounts.status>>["me"]>;
export const fmt = (n: number, max = 2) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: max }).format(n);
export const litres = (n: number) => `${fmt(n, 3)} L`;
export const money = (n: number) => `${fmt(n)} FCFA`;
export const dateLabel = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
export const norm = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
export const matches = (r: Row, q: string) =>
  norm(
    [
      r.ref,
      r.vehicle,
      r.driver,
      r.destination,
      r.reason,
      r.actor,
      r.observation,
      dateLabel(r.date),
    ].join(" "),
  ).includes(norm(q));
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Une erreur est survenue.";
export function totals(rows: Row[]) {
  let ins = 0,
    outs = 0,
    month = 0,
    inc = 0,
    outc = 0,
    count = 0;
  const validated = rows.filter((r) => r.approval === "validated");
  for (const r of validated) {
    if (r.kind === "in") {
      ins += r.ml;
      inc += r.amountCents;
    } else {
      outs += r.ml;
      outc += r.amountCents;
      if (r.date.slice(0, 7) === today().slice(0, 7)) month += r.ml;
    }
    count++;
  }
  const { balanceMl, lastRechargeMl } = stockTimeline(validated);
  return {
    ins: ins / 1000,
    outs: outs / 1000,
    month: month / 1000,
    inc: inc / 100,
    outc: outc / 100,
    balance: balanceMl / 1000,
    lastRecharge: lastRechargeMl / 1000,
    count,
  };
}
export function stockStatus(balance: number, threshold: number) {
  return balance <= threshold ? "critical" : balance <= threshold * 1.25 ? "low" : "normal";
}
export const statusLabel = {
  critical: "Niveau critique",
  low: "Niveau faible",
  normal: "Niveau normal",
};
export function week(d: string) {
  const dt = new Date(d + "T00:00:00Z");
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
}
export function quantityMoney(q: number, p: number) {
  return amountForMl(Math.round(q * 1000), p) / 100;
}
