import type { Permission } from "../../shared/permissions";
import { z } from "zod";
import { assistantShortcuts } from "../../shared/assistant";
import { today } from "../../shared/fuel";
import { operationsData, receiptsData, stockData } from "./fuel-data";

const fmt = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
const dateLabel = (iso: string) => iso.split("-").reverse().join("/");
const formatDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const shortcuts = Object.values(assistantShortcuts)
  .map(({ question }) => `« ${question} »`)
  .join("\n");
const help = `Le mode guidé comprend notamment :\n${shortcuts}\n\nVous pouvez aussi écrire « sorties du 2026-12-01 » ou « reçu pour ATC-123 », en remplaçant la date ou la référence.`;

export async function guidedAnswer(permissions: Permission[], question: string) {
  const q = question.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const isReceipt = /\b(recus?|justificatifs?)\b/.test(q);
  const isRecharge = /\brecharges?\b/.test(q);
  const isOut = /\b(sorties?|transactions?|consommations?)\b/.test(q);
  if (
    /\b(comment|ou|peux.je|puis.je)\b/.test(q) &&
    /\b(enregistrer|saisir|creer|importer|modifier|ajouter|supprimer|annuler)\b/.test(q)
  ) {
    if (isReceipt && /\b(modifier|supprimer|annuler)\b/.test(q))
      return permissions.includes("receipts.manage")
        ? "Dans Reçus de station, cliquez sur « Supprimer » à côté du justificatif, indiquez le motif et confirmez. Vous pourrez importer le bon reçu ensuite. Le stock et les montants ne changent pas."
        : "Vous ne pouvez pas supprimer de justificatif.";
    if (isReceipt)
      return permissions.includes("receipts.manage")
        ? "Dans Reçus de station, choisissez « Importer un justificatif », puis sélectionnez un fichier et les opérations associées."
        : "Vous ne pouvez pas importer de justificatif.";
    if (/\b(modifier|supprimer|annuler)\b/.test(q))
      return permissions.includes(
        `${isRecharge ? "in" : "out"}.${/\b(supprimer|annuler)\b/.test(q) ? "delete" : "edit"}`,
      )
        ? "Pour modifier ou annuler un mouvement, ouvrez sa fiche dans Historique. L’assistant ne peut pas modifier vos données."
        : "Vous ne pouvez pas effectuer cette action. L’assistant ne peut pas modifier vos données.";
    if (isRecharge)
      return permissions.includes("in.create")
        ? "Ouvrez Recharges, puis choisissez « Nouvelle recharge ». L’assistant ne peut pas l’enregistrer à votre place."
        : "Vous ne pouvez pas enregistrer de recharge.";
    if (isOut && /\bimporter\b/.test(q))
      return permissions.includes("out.import")
        ? "Ouvrez Transactions, puis choisissez « Importer Excel ». Vérifiez l’aperçu avant de valider."
        : "Vous ne pouvez pas importer de transactions Excel.";
    if (isOut)
      return permissions.includes("out.create")
        ? "Ouvrez Transactions → Nouvelle transaction. L’ATC est obligatoire pour une livraison de ciment ; sinon, une référence est attribuée si elle manque."
        : "Vous ne pouvez pas enregistrer de transaction.";
  }
  if (isReceipt && !permissions.includes("receipts.view"))
    return "Vous ne pouvez pas consulter les reçus.";
  if (isReceipt && /\b(ou|comment)\b/.test(q) && /\b(consulter|voir|telecharger|trouver)\b/.test(q))
    return "Ouvrez Reçus de station. Vous pouvez rechercher un fichier par date, référence ou véhicule, puis le voir ou le télécharger. Pour vérifier une référence dans le chat, écrivez « reçu pour » suivi de la référence exacte.";
  if (
    /\b(stock|solde|niveau)\b/.test(q) &&
    !isReceipt &&
    !isOut &&
    !isRecharge &&
    /\b(actuel|disponible|reste|seuil|niveau|solde|aujourd.hui)\b/.test(q) &&
    !/\b(si|apres|avant|hier|demain|prevision|mois|semaine)\b|\d/.test(q)
  ) {
    if (!permissions.includes("stock.view")) return "Vous ne pouvez pas consulter le stock.";
    const data = await stockData();
    return `Stock disponible : ${fmt.format(data.litres)} L.\nValeur au tarif actuel : ${fmt.format(data.fcfa)} FCFA.\nNiveau ${data.status} · Seuil d’alerte : ${fmt.format(data.thresholdLitres)} L.\nSource : Tableau de bord, consulté le ${dateLabel(data.date)}.`;
  }
  if (!isReceipt && !isOut && !isRecharge) return help;
  if (isRecharge && !isReceipt && !permissions.includes("in.view"))
    return "Votre profil ne peut pas consulter les recharges dans l’assistant. Vous pouvez demander le stock disponible.";
  if (!isReceipt && isOut && isRecharge) return help;
  if (/\b(si|simulation|prevision|estimer|comparer|annule[es]*|combien restera)\b/.test(q))
    return help;

  const refs = question.match(
    /^(?:reçu|justificatif) (?:pour |de |pour la référence )([\p{L}\p{N}][\p{L}\p{N}._/-]{0,119})[ ?.!]*$/iu,
  );
  const period = String.raw`(?:(?:de |du |pour |entre |sur )?(?:ce mois(?:-ci)?|le mois dernier|mois dernier|aujourd.hui|hier|\d{4}-\d{2}-\d{2}(?:(?: au | et | a )\d{4}-\d{2}-\d{2})?))`;
  const pattern = new RegExp(
    String.raw`^(?:(?:quelles sont |quels sont |combien de |quel est le total des |total des |liste des |montant des )?(?:(?:les |des )?(?:sorties|transactions|consommations|recharges|recus|justificatifs))) ${period}[ ?.]*$`,
  );
  if (!refs && !pattern.test(q)) return help;
  const dates = q.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  const bounds = { from: "", to: "" };
  if (refs) {
    const result = await receiptsData(permissions, { reference: refs[1] });
    if ("error" in result) return result.error ?? help;
    if (!result.rows.length)
      return `Aucun justificatif trouvé pour la référence ${refs[1]} parmi les opérations consultables dans l’assistant. Vérifiez la référence dans Reçus de station.`;
    return `Justificatifs associés à ${refs[1]} :\n${result.rows.map((r) => `• ${r.filename} — opération du ${dateLabel(r.date)}`).join("\n")}${result.truncated ? "\nAutres résultats dans Reçus de station." : "\nÀ ouvrir dans Reçus de station."}`;
  }
  if (dates.length) {
    if (dates.length > 2 || dates.some((date) => !z.iso.date().safeParse(date).success))
      return "Utilisez une date valide au format AAAA-MM-JJ, ou deux dates pour une période.";
    bounds.from = dates[0]!;
    bounds.to = dates[1] ?? bounds.from;
  } else if (/\b(ce mois|mois dernier)\b/.test(q)) {
    const now = new Date();
    const month = now.getMonth() - (/mois dernier/.test(q) ? 1 : 0);
    bounds.from = formatDay(new Date(now.getFullYear(), month, 1));
    bounds.to = formatDay(new Date(now.getFullYear(), month + 1, 0));
  } else if (/\b(aujourd.hui|hier)\b/.test(q)) {
    const now = new Date();
    if (/\bhier\b/.test(q)) now.setDate(now.getDate() - 1);
    bounds.from = bounds.to = formatDay(now);
  } else return help;

  const span =
    bounds.from === bounds.to
      ? `le ${dateLabel(bounds.from)}`
      : `du ${dateLabel(bounds.from)} au ${dateLabel(bounds.to)}`;
  if (isReceipt) {
    if (isRecharge)
      return "Pour consulter un reçu de recharge dans l’assistant, indiquez sa référence exacte, par exemple « reçu pour REF-123 ».";
    const result = await receiptsData(permissions, bounds);
    if ("error" in result) return result.error ?? help;
    return result.rows.length
      ? `Justificatifs liés à des opérations ${span} :\n${result.rows.map((r) => `• ${r.filename} — ${r.reference} (${dateLabel(r.date)})`).join("\n")}${result.truncated ? "\nListe partielle. Consultez Reçus de station pour la suite." : "\nÀ ouvrir dans Reçus de station."}`
      : `Aucun justificatif trouvé pour les opérations consultables dans l’assistant ${span}.`;
  }
  const result = await operationsData(permissions, { ...bounds, kind: isRecharge ? "in" : "out" });
  if ("error" in result) return result.error ?? help;
  const label = isRecharge ? "Recharges" : "Sorties";
  const list =
    q.startsWith("liste des ") && result.rows.length
      ? `\n${result.rows.map((r) => `• ${r.reference} — ${dateLabel(r.date)} : ${fmt.format(r.litres)} L`).join("\n")}${result.truncated ? "\nListe partielle." : ""}`
      : "";
  return `${label} ${span} : ${result.count} opération${result.count > 1 ? "s" : ""}, ${fmt.format(result.litres)} L, ${fmt.format(result.fcfa)} FCFA.${list}\nSource : ${isRecharge ? "Recharges" : "Transactions"}, consulté le ${dateLabel(today())}.`;
}
