export type StockMovement = {
  id: string;
  date: string;
  createdAt: string;
  kind: "in" | "out";
  ml: number;
};

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function stockTimeline<T extends StockMovement>(rows: readonly T[]) {
  const ordered = [...rows].sort(
    (a, b) => compare(a.date, b.date) || compare(a.createdAt, b.createdAt) || compare(a.id, b.id),
  );
  let balanceMl = 0;
  let lastRechargeMl = 0;
  const recharges = new Map<string, { beforeMl: number; afterMl: number }>();
  const deficits = new Map<string, { date: string; ml: number }>();
  for (const r of ordered) {
    if (r.kind === "in") {
      recharges.set(r.id, { beforeMl: balanceMl, afterMl: r.ml });
      balanceMl = lastRechargeMl = r.ml;
    } else {
      balanceMl -= r.ml;
      if (balanceMl < 0) deficits.set(r.id, { date: r.date, ml: -balanceMl });
    }
  }
  return { balanceMl, lastRechargeMl, recharges, deficits };
}

export const rechargeReference = (date: string) => {
  const [year, month, day] = date.split("-");
  return `RECH${day}-${month}-${year.slice(-2)}`;
};

export const amountForMl = (ml: number, price: number) => Math.round((ml * price) / 10);
