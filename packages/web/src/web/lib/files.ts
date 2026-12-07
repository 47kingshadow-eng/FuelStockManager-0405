import { CEMENT_REASON, MOTIFS } from "../../shared/fuel";
import { dateLabel, type Draft, norm, type Row } from "./fuel-data";
export type FileData = { title: string; columns: string[]; rows: (string | number)[][] };
export const ledgerData = (rows: Row[], rechargesOnly = false): FileData => {
  if (rechargesOnly)
    return {
      title: "Historique des recharges",
      columns: [
        "Date",
        "Référence",
        "Stock avant (L)",
        "Valeur avant (FCFA)",
        "Quantité rechargée (L)",
        "Montant recharge (FCFA)",
        "Stock après (L)",
        "Utilisateur",
        "Observation",
      ],
      rows: rows.map((r) => [
        dateLabel(r.date),
        r.ref,
        r.rechargeStock ? r.rechargeStock.beforeMl / 1000 : "",
        r.rechargeStock ? r.rechargeStock.beforeCents / 100 : "",
        r.ml / 1000,
        r.amountCents / 100,
        r.rechargeStock ? r.rechargeStock.afterMl / 1000 : "",
        r.actor,
        r.observation,
      ]),
    };
  const includeRecharge = rows.some((r) => r.kind === "in");
  return {
    title: "Historique des opérations",
    columns: [
      "Date",
      "Type",
      "Référence / ATC",
      "Immatriculation",
      "Conducteur",
      "Destination",
      "Quantité (L)",
      "Prix du litre",
      "Montant (FCFA)",
      "Motif",
      "Utilisateur",
      "Observation",
      ...(includeRecharge ? ["Stock avant (L)", "Valeur avant (FCFA)", "Stock après (L)"] : []),
    ],
    rows: rows.map((r) => [
      dateLabel(r.date),
      r.kind === "in" ? "Recharge" : "Transaction",
      r.ref,
      r.vehicle,
      r.driver,
      r.destination,
      r.ml / 1000,
      r.price,
      r.amountCents / 100,
      r.reason,
      r.actor,
      r.observation,
      ...(includeRecharge
        ? r.rechargeStock
          ? [
              r.rechargeStock.beforeMl / 1000,
              r.rechargeStock.beforeCents / 100,
              r.rechargeStock.afterMl / 1000,
            ]
          : ["", "", ""]
        : []),
    ]),
  };
};
function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export async function excel(data: FileData, name = "fuel-stock.xlsx") {
  const { Workbook } = await import("exceljs");
  const w = new Workbook(),
    s = w.addWorksheet("Fuel Stock", {
      views: [{ state: "frozen", ySplit: 1, showGridLines: false }],
    });
  s.addRow(data.columns);
  s.addRows(data.rows);
  s.getRow(1).height = 27;
  s.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  s.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF10284E" } };
  s.getRow(1).alignment = { vertical: "middle" };
  s.columns.forEach((c, i) => {
    c.width = Math.min(
      38,
      Math.max(
        15,
        (data.columns[i]?.length ?? 0) + 4,
        ...data.rows.slice(0, 200).map((r) => String(r[i] ?? "").length + 3),
      ),
    );
  });
  s.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, data.rows.length + 1), column: data.columns.length },
  };
  s.eachRow((row, i) => {
    if (i > 1)
      row.eachCell((c) => {
        if (typeof c.value === "number") c.numFmt = "#,##0.###";
      });
  });
  const buffer = await w.xlsx.writeBuffer();
  save(
    new Blob([new Uint8Array(buffer as ArrayBuffer)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    name,
  );
}
export async function pdf(data: FileData) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ orientation: data.columns.length > 7 ? "landscape" : "portrait" });
  doc.setTextColor(13, 37, 77).setFontSize(19).text("Fuel Stock Manager", 14, 19);
  const clean = (s: string | number) =>
    String(s)
      .replace(/[\u202f\u00a0]/g, " ")
      .replace(/œ/g, "oe");
  doc.setFontSize(11).text(clean(data.title), 14, 28);
  autoTable(doc, {
    startY: 35,
    head: [data.columns.map(clean)],
    body: data.rows.map((r) => r.map(clean)),
    styles: { fontSize: data.columns.length > 7 ? 7 : 9 },
    headStyles: { fillColor: [13, 37, 77] },
  });
  doc.save("fuel-stock.pdf");
}
const cols = [
  "Date",
  "ATC / Référence",
  "Immatriculation",
  "Conducteur",
  "Destination",
  "Quantité (L)",
  "Montant (FCFA)",
  "Motif",
  "Observation",
];
export const downloadTemplate = () =>
  excel({ title: "Modèle", columns: cols, rows: [] }, "modele-transactions.xlsx");
type ImportEntry = Extract<Draft, { kind: "out" }>;
type ImportIssue = { ref: string; message: string };
type ImportFile = { entries: ImportEntry[]; issues: ImportIssue[] };

export function prepareImport(parsed: ImportFile | null, rows: Row[]) {
  const known = new Set(
    rows.filter((r) => r.kind === "out" && !r.voided).map((r) => r.ref.trim().toUpperCase()),
  );
  const entries = (parsed?.entries ?? []).filter((r) => {
    if (!r.ref) return true;
    if (known.has(r.ref)) return false;
    known.add(r.ref);
    return true;
  });
  const issues = (parsed?.issues ?? [])
    .filter((i) => !i.ref || !known.has(i.ref))
    .map((i) => i.message);
  const skipped = parsed
    ? parsed.entries.length - entries.length + parsed.issues.length - issues.length
    : 0;
  if (entries.length > 1500)
    issues.push("Divisez le fichier : 1 500 nouvelles opérations maximum par import.");
  return { entries, issues, skipped };
}

function parseDate(v: unknown) {
  if (v instanceof Date && Number.isFinite(+v)) return v.toISOString().slice(0, 10);
  if (typeof v === "number" && v >= 1 && v < 100000)
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0, 10);
  const str = String(v ?? "").trim();
  let candidate = str;
  const local = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (local) candidate = `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
  const d = new Date(candidate + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(candidate) &&
    Number.isFinite(+d) &&
    d.toISOString().slice(0, 10) === candidate &&
    Number(candidate.slice(0, 4)) >= 1900
    ? candidate
    : "";
}
export async function readImport(file: File): Promise<ImportFile> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Sélectionnez un fichier au format .xlsx.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Le fichier dépasse 5 Mo.");
  const { Workbook } = await import("exceljs");
  const wb = new Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const s = wb.worksheets[0];
  if (!s) throw new Error("Le classeur ne contient aucune feuille.");
  let hdr = 0;
  const col = new Map<string, number>();
  for (let i = 1; i <= Math.min(s.rowCount, 12); i++) {
    const r = s.getRow(i);
    const current = new Map<string, number>();
    r.eachCell((c, n) => current.set(norm(c.text).replace(/\s+/g, " "), n));
    if (current.has("date") && current.has("motif")) {
      hdr = i;
      current.forEach((n, k) => col.set(k, n));
      break;
    }
  }
  if (!hdr) throw new Error("L’en-tête doit contenir les colonnes Date et Motif.");
  const refCol = ["ATC / Référence", "Référence / ATC", "ATC", "Référence"]
    .map((k) => col.get(norm(k)))
    .find(Boolean);
  const missing = cols.slice(0, 8).filter((k, i) => i !== 1 && !col.has(norm(k)));
  if (missing.length) throw new Error(`Colonnes manquantes : ${missing.join(", ")}.`);
  if (s.rowCount - hdr > 1700)
    throw new Error("Divisez le fichier : 1 700 lignes maximum par fichier.");
  const entries: ImportEntry[] = [];
  const issues: ImportIssue[] = [];
  s.eachRow((row, n) => {
    if (n <= hdr) return;
    const get = (key: string) => {
      const pos = col.get(norm(key));
      return pos ? row.getCell(pos) : null;
    };
    const val = (key: string) => get(key)?.text.trim() ?? "";
    const dateCell = get("Date");
    const ref = refCol ? row.getCell(refCol).text.trim().toUpperCase() : "",
      vehicle = val("Immatriculation").toUpperCase(),
      driver = val("Conducteur"),
      destination = val("Destination"),
      observation = val("Observation");
    const q = val("Quantité (L)"),
      rawReason = val("Motif");
    if (
      !ref &&
      !vehicle &&
      !driver &&
      !destination &&
      !q &&
      !rawReason &&
      !observation &&
      !dateCell?.text
    )
      return;
    const date = parseDate(
      dateCell?.value instanceof Date ? dateCell.value : (dateCell?.result ?? dateCell?.value),
    );
    const quantity = Number(q.replace(/\s/g, "").replace(",", "."));
    const reason = MOTIFS.find((m) => norm(m) === norm(rawReason));
    let error = "";
    if (!date) error = "date invalide ou absente";
    else if (reason === CEMENT_REASON && !ref)
      error = "nº d’ATC obligatoire pour une livraison de ciment";
    else if (!vehicle || !driver || !destination)
      error = "immatriculation, conducteur et destination obligatoires";
    else if (
      ref.length > 90 ||
      vehicle.length > 90 ||
      driver.length > 150 ||
      destination.length > 150 ||
      observation.length > 1500
    )
      error = "un champ est trop long";
    else if (
      quantity < 0.001 ||
      quantity > 100_000_000 ||
      !Number.isFinite(quantity) ||
      Math.abs(quantity * 1000 - Math.round(quantity * 1000)) >= 0.0001
    )
      error = "quantité invalide (trois décimales au maximum)";
    else if (!reason) error = "motif inconnu";
    else if (reason === "Autre" && !observation) error = "observation obligatoire pour « Autre »";
    if (error || !reason) {
      issues.push({ ref, message: `Ligne ${n} : ${error}.` });
      return;
    }
    entries.push({
      kind: "out",
      date,
      ref,
      vehicle,
      driver,
      destination,
      litres: quantity,
      reason,
      observation,
    });
  });
  if (!entries.length && !issues.length)
    throw new Error("Le fichier ne contient aucune transaction.");
  return { entries, issues };
}
