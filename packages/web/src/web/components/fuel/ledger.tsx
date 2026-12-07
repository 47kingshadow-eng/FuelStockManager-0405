import { client } from "../../lib/api";
import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Filter,
  Search,
} from "lucide-react";
import { MOTIFS } from "../../../shared/fuel";
import { dateLabel, errorText, litres, matches, money, type Row } from "../../lib/fuel-data";
import { excel, ledgerData, pdf } from "../../lib/files";
import { Empty, InlineError, Select } from "./ui";
export type Kind = "in" | "out" | "all";
export function LedgerTable({
  rows,
  kind,
  onDetails,
  blank,
  note,
  emptyAction,
  showRechargeStock = kind === "in",
}: {
  rows: Row[];
  kind: Kind;
  onDetails: (r: Row) => void;
  blank?: string;
  note?: string;
  emptyAction?: ReactNode;
  showRechargeStock?: boolean;
}) {
  if (!rows.length)
    return <Empty title={blank ?? "Aucune opération trouvée"} note={note} action={emptyAction} />;
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Date</th>
            {kind === "all" && <th>Mouvement</th>}
            <th>{kind === "in" ? "Référence" : "Référence / ATC"}</th>
            {kind === "out" && (
              <>
                <th>Immatriculation</th>
                <th>Conducteur</th>
                <th>Destination</th>
                <th>Motif</th>
                <th>Prix / L</th>
              </>
            )}
            {showRechargeStock && (
              <>
                <th className="numeric">Stock avant recharge</th>
                <th className="numeric">Valeur avant recharge</th>
              </>
            )}
            <th className="numeric">{kind === "in" ? "Quantité rechargée" : "Quantité"}</th>
            <th className="numeric">{kind === "in" ? "Montant de la recharge" : "Montant"}</th>
            {showRechargeStock && <th className="numeric">Stock après recharge</th>}
            <th>Utilisateur</th>
            <th>
              <span className="sr-only">Détails</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{dateLabel(r.date)}</td>
              {kind === "all" && (
                <td>
                  <span className={`tag ${r.kind === "in" ? "green" : "orange"}`}>
                    {r.kind === "in" ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}{" "}
                    {r.kind === "in" ? "Recharge" : "Transaction"}
                  </span>
                </td>
              )}
              <td className="cell-strong">
                {r.ref}
                {r.approval === "pending" && (
                  <span className="tag orange pending-tag">En attente</span>
                )}
              </td>
              {kind === "out" && (
                <>
                  <td>{r.vehicle}</td>
                  <td>{r.driver}</td>
                  <td>{r.destination}</td>
                  <td>{r.reason}</td>
                  <td>{money(r.price)}</td>
                </>
              )}
              {showRechargeStock && (
                <>
                  <td className="numeric">
                    {r.rechargeStock ? litres(r.rechargeStock.beforeMl / 1000) : "—"}
                  </td>
                  <td className="numeric">
                    {r.rechargeStock ? money(r.rechargeStock.beforeCents / 100) : "—"}
                  </td>
                </>
              )}
              <td className={`numeric cell-strong ${r.kind === "in" ? "positive" : ""}`}>
                {r.kind === "in" ? "+" : "−"}
                {litres(r.ml / 1000)}
              </td>
              <td className="numeric cell-strong">{money(r.amountCents / 100)}</td>
              {showRechargeStock && (
                <td className="numeric cell-strong">
                  {r.rechargeStock ? litres(r.rechargeStock.afterMl / 1000) : "—"}
                </td>
              )}
              <td>{r.actor}</td>
              <td>
                <button
                  className="icon-btn table-more"
                  onClick={() => onDetails(r)}
                  aria-label={`Détails ${r.ref}`}
                >
                  <ChevronRight size={17} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Ledger({
  rows,
  kind,
  query,
  onQuery,
  onDetails,
  authorized,
  canExcel,
  canPdf,
}: {
  rows: Row[];
  kind: Kind;
  query: string;
  onQuery: (s: string) => void;
  onDetails: (r: Row) => void;
  authorized: boolean;
  canExcel: boolean;
  canPdf: boolean;
}) {
  const [filters, setFilters] = useState(false),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [type, setType] = useState<Kind>("all"),
    [approval, setApproval] = useState("all"),
    [reason, setReason] = useState(""),
    [page, setPage] = useState(1),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (kind === "all" || r.kind === kind) &&
          (type === "all" || r.kind === type) &&
          (approval === "all" || r.approval === approval) &&
          (!from || r.date >= from) &&
          (!to || r.date <= to) &&
          (!reason || r.reason === reason) &&
          (!query || matches(r, query)),
      ),
    [rows, kind, type, approval, from, to, reason, query],
  );
  const pageSize = 12,
    maxPage = Math.max(1, Math.ceil(filtered.length / pageSize)),
    current = Math.min(page, maxPage);
  const output = async (mode: "pdf" | "xlsx") => {
    setBusy(true);
    setErr("");
    try {
      const rechargesOnly = kind === "in" || type === "in";
      const exported = await client.fuel.export({ kind, format: mode === "pdf" ? "pdf" : "excel" });
      const data = ledgerData(
        exported.filter(
          (r) =>
            approval !== "pending" &&
            (type === "all" || r.kind === type) &&
            (!from || r.date >= from) &&
            (!to || r.date <= to) &&
            (!reason || r.reason === reason) &&
            (!query || matches(r, query)),
        ),
        rechargesOnly,
      );
      await (mode === "pdf"
        ? pdf(data)
        : excel(data, rechargesOnly ? "historique-recharges.xlsx" : undefined));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="surface ledger">
      <div className="ledger-toolbar">
        <div className="search-input">
          <Search size={17} />
          <input
            aria-label="Chercher dans les opérations"
            placeholder="Rechercher une opération…"
            value={query}
            onChange={(e) => {
              onQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <button
          className={`btn secondary ${filters ? "selected" : ""}`}
          onClick={() => setFilters((v) => !v)}
        >
          <Filter size={16} /> Filtres
          {(from || to || type !== "all" || reason) && <i className="dot blue" />}
        </button>
        <Select
          aria-label="Statut de validation"
          value={approval}
          onChange={(e) => {
            setApproval(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">Tous les statuts</option>
          <option value="pending">En attente</option>
          <option value="validated">Validées</option>
        </Select>
        <div className="toolbar-spacer" />
        {canExcel && (
          <button
            className="btn secondary"
            disabled={busy || approval === "pending"}
            onClick={() => output("xlsx")}
          >
            <Download size={16} /> Excel
          </button>
        )}
        {canPdf && (
          <button
            className="btn secondary"
            disabled={busy || approval === "pending"}
            onClick={() => output("pdf")}
          >
            <FileText size={16} /> PDF
          </button>
        )}
      </div>
      {filters && (
        <div className="filters">
          <label htmlFor="ledger-du">
            Du
            <input
              id="ledger-du"
              aria-label="Du"
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label htmlFor="ledger-au">
            Au
            <input
              id="ledger-au"
              aria-label="Au"
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </label>
          {kind === "all" && (
            <label htmlFor="ledger-mouvement">
              Mouvement
              <Select
                id="ledger-mouvement"
                aria-label="Mouvement"
                value={type}
                onChange={(e) => {
                  setType(e.target.value as Kind);
                  setPage(1);
                }}
              >
                <option value="all">Tous les mouvements</option>
                <option value="in">Recharges</option>
                <option value="out">Transactions</option>
              </Select>
            </label>
          )}
          {kind !== "in" && (
            <label htmlFor="ledger-motif">
              Motif
              <Select
                id="ledger-motif"
                aria-label="Motif"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Tous les motifs</option>
                {MOTIFS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </Select>
            </label>
          )}
          <button
            className="btn text"
            onClick={() => {
              setFrom("");
              setTo("");
              setType("all");
              setReason("");
              setPage(1);
            }}
          >
            Réinitialiser
          </button>
        </div>
      )}
      <InlineError text={err} />
      <LedgerTable
        rows={filtered.slice((current - 1) * pageSize, current * pageSize)}
        kind={kind === "all" && type !== "all" ? type : kind}
        showRechargeStock={
          kind === "in" ||
          type === "in" ||
          (kind === "all" && filtered.some((r) => r.kind === "in"))
        }
        onDetails={onDetails}
        blank={
          query || from || to || type !== "all" || reason
            ? "Aucun résultat pour ces filtres"
            : "Aucune opération enregistrée"
        }
        note={
          authorized
            ? "Les opérations correspondant à cette vue apparaîtront ici."
            : "Connectez-vous pour accéder aux opérations."
        }
      />
      <div className="table-footer">
        <span>
          {filtered.length} opération{filtered.length !== 1 ? "s" : ""}
        </span>
        <div>
          <button
            className="icon-btn"
            aria-label="Page précédente"
            disabled={current <= 1}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <span>
            {current} / {maxPage}
          </span>
          <button
            className="icon-btn"
            aria-label="Page suivante"
            disabled={current >= maxPage}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
    </section>
  );
}
