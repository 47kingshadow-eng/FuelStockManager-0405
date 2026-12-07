import { useId, useMemo, useState, type FormEvent } from "react";
import { Download, Eye, FileText, ListChecks, Search, Trash2, Upload, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RECEIPT_MAX_BYTES, RECEIPT_MAX_OPERATIONS, RECEIPT_TYPES } from "../../../shared/receipts";
import { client, orpc } from "../../lib/api";
import { dateLabel, errorText, fmt, norm, type Row } from "../../lib/fuel-data";
import { removeReceiptOptions, useReceipts } from "../../queries/receipts";
import { Empty, Field, InlineError, Modal } from "./ui";

const operationKind = (kind: Row["kind"]) => (kind === "in" ? "Recharge" : "Transaction");
const searchMatches = (query: string, ...values: string[]) => {
  const haystack = norm(values.join(" "));
  return norm(query)
    .split(/\s+/)
    .every((term) => haystack.includes(term));
};
const operationsLabel = (n: number) => `${n} opération${n === 1 ? "" : "s"}`;
const fileSize = (size: number) =>
  size >= 1024 * 1024 ? `${fmt(size / 1024 ** 2, 1)} Mo` : `${fmt(Math.ceil(size / 1024))} Ko`;
const pageSize = 15;

type StationReceipt = NonNullable<ReturnType<typeof useReceipts>["data"]>[number];

export function StationReceipts({
  focus,
  scope,
  onClearFocus,
  admin,
  canOpen,
  onRemoved,
}: {
  focus: Row | null;
  scope: string;
  onClearFocus: () => void;
  admin: boolean;
  canOpen: boolean;
  onRemoved: (message: string) => void;
}) {
  const qc = useQueryClient();
  const result = useReceipts(scope);
  const [removing, setRemoving] = useState<StationReceipt | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const items = (result.data ?? []).filter(
    (file) =>
      (!focus || file.operations.some((op) => op.id === focus.id)) &&
      searchMatches(
        query,
        file.filename,
        dateLabel(file.createdAt),
        ...file.operations.map((op) =>
          [op.ref, op.vehicle, op.date, dateLabel(op.date), operationKind(op.kind)].join(" "),
        ),
      ),
  );
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages);
  const open = async (id: string, download: boolean) => {
    setError("");
    const tab = download ? null : window.open("about:blank", "_blank");
    if (!download && !tab) {
      setError(
        "Le navigateur a bloqué l’aperçu. Autorisez les fenêtres contextuelles ou téléchargez le fichier.",
      );
      return;
    }
    if (tab) tab.opener = null;
    setPending(`${id}-${download}`);
    try {
      const { url } = await client.receipts.open({ id, download });
      if (tab) tab.location.replace(url);
      else {
        const link = document.createElement("a");
        link.href = url;
        link.rel = "noreferrer";
        link.click();
      }
    } catch (e) {
      tab?.close();
      setError(errorText(e));
    } finally {
      setPending("");
    }
  };
  return (
    <section className="surface" aria-label="Registre des reçus de station">
      <div className="ledger-toolbar receipt-toolbar">
        <label className="search-input">
          <Search size={16} />
          <input
            type="search"
            aria-label="Rechercher un justificatif"
            placeholder="Nom, référence, date, véhicule…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        {focus && (
          <button
            className="btn secondary"
            onClick={() => {
              onClearFocus();
              setPage(1);
            }}
          >
            <X size={15} /> Opération : {focus.ref}
          </button>
        )}
        <div className="toolbar-spacer" />
        {result.isSuccess && (
          <span className="tag" aria-live="polite">
            {items.length} justificatif{items.length === 1 ? "" : "s"}
          </span>
        )}
      </div>
      <InlineError text={error} />
      {result.isPending ? (
        <Empty title="Chargement des justificatifs…" />
      ) : result.isError ? (
        <Empty
          title="Les justificatifs sont momentanément indisponibles"
          note={errorText(result.error)}
          action={
            <button className="btn secondary" onClick={() => void result.refetch()}>
              Réessayer
            </button>
          }
        />
      ) : !items.length ? (
        <Empty
          title={
            query
              ? "Aucun justificatif trouvé"
              : focus
                ? "Aucun justificatif pour cette opération"
                : "Aucun reçu de station"
          }
          note={
            query
              ? "Essayez une autre référence ou un autre nom de fichier."
              : "Les justificatifs apparaîtront ici après leur import par un utilisateur habilité."
          }
        />
      ) : (
        <>
          <ul className="receipt-list">
            {items.slice((current - 1) * pageSize, current * pageSize).map((item) => (
              <li className="receipt-row" key={item.id}>
                <div className="receipt-identity">
                  <span className="receipt-icon">
                    <FileText size={20} />
                  </span>
                  <div>
                    <strong>{item.filename}</strong>
                    <p>
                      {fileSize(item.size)} · Importé le {dateLabel(item.createdAt)} par{" "}
                      {item.actor}
                    </p>
                    <details>
                      <summary>
                        {operationsLabel(item.operations.length)} liée
                        {item.operations.length === 1 ? "" : "s"} · {item.operations[0].ref}
                        {item.operations.length > 1 ? ` +${item.operations.length - 1}` : ""}
                      </summary>
                      <ul>
                        {item.operations.map((op) => (
                          <li key={op.id}>
                            {dateLabel(op.date)} · {operationKind(op.kind)} ·{" "}
                            <strong>{op.ref}</strong>
                            {op.vehicle && ` · ${op.vehicle}`}
                            {op.voided && " · Annulée"}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </div>
                </div>
                <div className="receipt-actions">
                  {canOpen && (
                    <>
                      <button
                        className="btn secondary"
                        disabled={Boolean(pending)}
                        onClick={() => void open(item.id, false)}
                      >
                        <Eye size={16} /> {pending === `${item.id}-false` ? "Ouverture…" : "Voir"}
                      </button>
                      <button
                        className="btn secondary"
                        disabled={Boolean(pending)}
                        onClick={() => void open(item.id, true)}
                      >
                        <Download size={16} />{" "}
                        {pending === `${item.id}-true` ? "Préparation…" : "Télécharger"}
                      </button>
                    </>
                  )}
                  {admin && (
                    <button
                      type="button"
                      className="btn danger"
                      disabled={Boolean(pending)}
                      aria-label={`Supprimer ${item.filename}`}
                      onClick={() => {
                        setError("");
                        setRemoving(item);
                      }}
                    >
                      <Trash2 size={16} /> Supprimer
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="table-footer">
              <span>
                Page {current} / {pages}
              </span>
              <div>
                <button
                  className="btn secondary"
                  disabled={current <= 1}
                  onClick={() => setPage(current - 1)}
                >
                  Précédente
                </button>
                <button
                  className="btn secondary"
                  disabled={current >= pages}
                  onClick={() => setPage(current + 1)}
                >
                  Suivante
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {admin && removing && (
        <RemoveReceiptDialog
          item={removing}
          onClose={() => setRemoving(null)}
          onDone={(fileDeleted) => {
            const key = orpc.receipts.list.key();
            void qc.cancelQueries({ queryKey: key });
            qc.setQueryData<StationReceipt[]>(orpc.receipts.list.queryOptions().queryKey, (items) =>
              items?.filter((item) => item.id !== removing.id),
            );
            void qc.invalidateQueries({ queryKey: key });
            void qc.invalidateQueries({ queryKey: orpc.accounts.history.key() });
            setRemoving(null);
            if (fileDeleted) onRemoved("Reçu supprimé. Les opérations sont inchangées.");
            else
              setError(
                "Le reçu a été retiré du registre, mais la suppression du fichier n’a pas pu être confirmée. Les opérations sont inchangées.",
              );
          }}
        />
      )}
    </section>
  );
}

function RemoveReceiptDialog({
  item,
  onClose,
  onDone,
}: {
  item: StationReceipt;
  onClose: () => void;
  onDone: (fileDeleted: boolean) => void;
}) {
  const mutation = useMutation(removeReceiptOptions());
  const [reason, setReason] = useState("");
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (mutation.isPending || !reason.trim()) return;
    mutation.mutate(
      { id: item.id, reason: reason.trim() },
      { onSuccess: (result) => onDone(result.fileDeleted) },
    );
  };
  return (
    <Modal
      title="Supprimer ce justificatif ?"
      subtitle={item.filename}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
    >
      <form className="modal-body" onSubmit={send}>
        <p className="soft-note">
          Le justificatif sera supprimé du registre et détaché des opérations liées (
          {item.operations.length}). Vous pourrez joindre un autre reçu. Le stock et les montants ne
          changeront pas.
        </p>
        <Field label="Motif de la suppression">
          <textarea
            aria-label="Motif de la suppression"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            required
            maxLength={150}
            disabled={mutation.isPending}
          />
        </Field>
        <InlineError text={mutation.isError ? errorText(mutation.error) : ""} />
        <div className="modal-actions">
          <button
            className="btn secondary"
            type="button"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            Retour
          </button>
          <button
            className="btn danger"
            type="submit"
            disabled={mutation.isPending || !reason.trim()}
          >
            {mutation.isPending ? "Suppression…" : "Confirmer la suppression"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ImportReceiptDialog({
  rows,
  focus,
  onClose,
  onDone,
}: {
  rows: Row[];
  focus: Row | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const qc = useQueryClient();
  const receipts = useReceipts();
  const [file, setFile] = useState<File | null>(null);
  const [selection, setSelected] = useState<string[]>(() =>
    focus && rows.some((r) => r.id === focus.id) ? [focus.id] : [],
  );
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("");
  const [limit, setLimit] = useState(40);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const summary = useId();
  const linkedIds = useMemo(
    () => new Set(receipts.data?.flatMap((receipt) => receipt.operations.map((op) => op.id))),
    [receipts.data],
  );
  const availableRows = rows.filter((r) => !linkedIds.has(r.id));
  const ready = receipts.isSuccess && !receipts.isFetching;
  const availableIds = new Set(availableRows.map((r) => r.id));
  const selected = selection.filter((id) => availableIds.has(id));
  const selectedIds = new Set(selected);
  const operations = availableRows.filter(
    (r) =>
      (!date || r.date === date) &&
      searchMatches(
        query,
        r.ref,
        r.vehicle,
        r.driver,
        r.date,
        dateLabel(r.date),
        operationKind(r.kind),
      ),
  );
  const matchingIds = new Set(operations.map((r) => r.id));
  const selectedInFilter = selected.filter((id) => matchingIds.has(id)).length;
  const overLimit = selected.length + operations.length - selectedInFilter > RECEIPT_MAX_OPERATIONS;
  const clearGroup = selectedInFilter > 0 && (selectedInFilter === operations.length || overLimit);
  const toggleGroup = () => {
    if (!ready || !operations.length || (!clearGroup && overLimit)) return;
    setSelected(
      clearGroup
        ? selected.filter((id) => !matchingIds.has(id))
        : [...new Set([...selected, ...matchingIds])],
    );
  };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || !file || !selected.length || busy) return;
    const mime = RECEIPT_TYPES.find((type) => type === file.type);
    if (!mime || !file.size || file.size > RECEIPT_MAX_BYTES || file.name.length > 200) {
      setError(
        "Choisissez un fichier PDF, JPEG ou PNG non vide, de 12 Mo maximum et dont le nom ne dépasse pas 200 caractères.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const meta = { filename: file.name, mime, size: file.size };
      const { id, url } = await client.receipts.prepare(meta);
      const transfer = await fetch(url, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": mime },
      }).catch(() => null);
      if (!transfer?.ok)
        throw new Error("Le transfert a échoué. Vérifiez la connexion, puis réessayez.");
      await client.receipts.commit({ ...meta, id, movementIds: selected });
      void qc.invalidateQueries({ queryKey: orpc.receipts.list.key() });
      void qc.invalidateQueries({ queryKey: orpc.accounts.history.key() });
      onDone(`Justificatif importé pour ${operationsLabel(selected.length)}.`);
    } catch (e) {
      setError(errorText(e));
      if (e instanceof Error && "code" in e && e.code === "CONFLICT") {
        const latest = await receipts.refetch();
        if (latest.isSuccess) {
          const nowLinked = new Set(
            latest.data.flatMap((receipt) => receipt.operations.map((op) => op.id)),
          );
          setSelected((prev) => prev.filter((id) => !nowLinked.has(id)));
        }
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Importer un justificatif"
      subtitle="Associez un reçu de station à une ou plusieurs opérations existantes."
      onClose={() => {
        if (!busy) onClose();
      }}
      wide
    >
      <form className="modal-body" onSubmit={send} aria-busy={busy}>
        <Field label="Fichier justificatif">
          <input
            type="file"
            aria-label="Fichier justificatif"
            accept={RECEIPT_TYPES.join(",")}
            disabled={busy}
            required
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError("");
            }}
          />
          <small>PDF, JPEG ou PNG · 12 Mo maximum par fichier.</small>
        </Field>
        <fieldset className="receipt-picker" aria-describedby={summary} disabled={busy}>
          <legend>Opérations à associer</legend>
          <div className="receipt-filters">
            <Field label="Rechercher une opération">
              <input
                type="search"
                aria-label="Rechercher une opération"
                value={query}
                placeholder="Référence, véhicule, date…"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(40);
                }}
              />
            </Field>
            <Field label="Date de l’opération">
              <input
                type="date"
                aria-label="Date de l’opération"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setLimit(40);
                }}
              />
            </Field>
          </div>
          <div className="receipt-picker-actions">
            <p className="soft-note" id={summary} aria-live="polite">
              {operationsLabel(selected.length)} sélectionnée{selected.length === 1 ? "" : "s"}
              {selected.length >= RECEIPT_MAX_OPERATIONS ? " · Maximum atteint" : ""}
            </p>
            {ready && operations.length > 0 && (
              <button
                type="button"
                className="btn secondary"
                disabled={overLimit && !clearGroup}
                onClick={toggleGroup}
              >
                <ListChecks size={16} />{" "}
                {clearGroup
                  ? `Tout désélectionner (${selectedInFilter})`
                  : `Tout sélectionner (${operations.length})`}
              </button>
            )}
          </div>
          {ready && overLimit && (
            <p className="soft-note">
              Affinez les filtres ou retirez des choix pour ne pas dépasser {RECEIPT_MAX_OPERATIONS}{" "}
              opérations par fichier.
            </p>
          )}
          {selected.length > 0 && (
            <div className="receipt-selection">
              {selected.map((id) => {
                const row = rows.find((r) => r.id === id);
                return (
                  <button
                    type="button"
                    className="tag blue"
                    key={id}
                    onClick={() => setSelected((prev) => prev.filter((x) => x !== id))}
                    aria-label={`Retirer ${row?.ref ?? "cette opération"}`}
                  >
                    <X size={12} /> {row?.ref ?? "Opération indisponible"}
                  </button>
                );
              })}
            </div>
          )}
          <div className="receipt-choices">
            {receipts.isFetching ? (
              <Empty title="Vérification des opérations déjà justifiées…" />
            ) : receipts.isError ? (
              <Empty
                title="Impossible de vérifier les justificatifs"
                action={
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => void receipts.refetch()}
                  >
                    Réessayer
                  </button>
                }
              />
            ) : (
              !operations.length && (
                <Empty
                  title="Aucune opération sans justificatif"
                  note="Toutes les opérations correspondantes sont déjà justifiées, ou les filtres ne donnent aucun résultat."
                />
              )
            )}
            {ready &&
              operations.slice(0, limit).map((row) => {
                const checked = selectedIds.has(row.id);
                return (
                  <label
                    key={row.id}
                    className="receipt-choice"
                    aria-label={`${row.ref} · ${operationKind(row.kind)}`}
                  >
                    <input
                      type="checkbox"
                      aria-label={`${row.ref} · ${operationKind(row.kind)}`}
                      checked={checked}
                      disabled={!checked && selected.length >= RECEIPT_MAX_OPERATIONS}
                      onChange={() =>
                        setSelected(
                          checked ? selected.filter((id) => id !== row.id) : [...selected, row.id],
                        )
                      }
                    />
                    <span>
                      <strong>{row.ref}</strong>
                      <small>
                        {dateLabel(row.date)} · {operationKind(row.kind)}
                        {row.vehicle ? ` · ${row.vehicle}` : ""}
                      </small>
                    </span>
                  </label>
                );
              })}
            {ready && operations.length > limit && (
              <button type="button" className="btn text" onClick={() => setLimit((n) => n + 40)}>
                Afficher plus d’opérations
              </button>
            )}
          </div>
        </fieldset>
        <InlineError text={error} />
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button className="btn primary" disabled={busy || !ready || !file || !selected.length}>
            <Upload size={16} /> {busy ? "Import en cours…" : "Enregistrer le justificatif"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
