import { permissionGroups, type Permission } from "../../../shared/permissions";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Copy,
  Download,
  FileSpreadsheet,
  Mail,
  Pencil,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  CEMENT_REASON,
  MOTIFS,
  NEW_RECHARGE_PATH,
  REFERENCE_PREFIX,
  today,
  type Role,
} from "../../../shared/fuel";
import { rechargeReference } from "../../../shared/stock";
import { client } from "../../lib/api";
import {
  dateLabel,
  errorText,
  litres,
  money,
  quantityMoney,
  type Card,
  type Draft,
  type Me,
  type Row,
} from "../../lib/fuel-data";
import { downloadTemplate, prepareImport, readImport } from "../../lib/files";
import { Field, InlineError, Modal, Select } from "./ui";

const rowsToText = (e: unknown) => errorText(e);
const skippedLabel = (n: number) => `${n} doublon${n === 1 ? " ignoré" : "s ignorés"}`;
export const roleLabel = {
  admin: "Administrateur",
  operator: "Opérateur",
  recharge: "Responsable recharge",
  reader: "Lecteur",
} satisfies Record<Role, string> as Record<string, string>;
export function MovementDialog({
  kind,
  card,
  balance,
  row,
  onClose,
  onDone,
}: {
  kind: "in" | "out";
  card: Card;
  balance: number | null;
  row?: Row;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const [q, setQ] = useState(row ? String(row.ml / 1000) : ""),
    [ref, setRef] = useState(row?.ref ?? ""),
    [date, setDate] = useState(row?.date ?? today()),
    [reason, setReason] = useState(row?.reason ?? ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const price = row?.price ?? card.price,
    out = kind === "out";
  const needsAtc = out && reason === CEMENT_REASON;
  const referenceLabel = !out
    ? "Référence de recharge"
    : needsAtc
      ? "Nº d’ATC (obligatoire)"
      : "Référence (facultative)";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      v = (k: string) => String(f.get(k) ?? "").trim();
    setError("");
    setBusy(true);
    try {
      const base = {
        date: v("date"),
        litres: Number(q),
        observation: v("observation"),
      };
      const draft: Draft = out
        ? {
            ...base,
            kind: "out",
            ref: v("ref"),
            vehicle: v("vehicle"),
            driver: v("driver"),
            destination: v("destination"),
            reason: reason as (typeof MOTIFS)[number],
          }
        : { ...base, kind: "in" };
      if (needsAtc && !v("ref"))
        throw new Error("Indiquez le nº d’ATC pour cette livraison de ciment.");
      if (out && reason === "Autre" && !base.observation)
        throw new Error("Indiquez une observation pour le motif « Autre ».");
      if (row) await client.fuel.edit({ id: row.id, revision: row.revision, row: draft });
      else {
        const result = await client.fuel.add(draft);
        if (!out) {
          onDone(`Recharge ${result.reference} enregistrée, en attente de validation.`);
          return;
        }
      }
      onDone(row ? "Opération modifiée." : "Transaction enregistrée, en attente de validation.");
    } catch (x) {
      setError(rowsToText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={row ? "Modifier l’opération" : out ? "Nouvelle transaction" : "Nouvelle recharge"}
      subtitle={
        out
          ? `Sortie carburant pour un véhicule${balance === null ? "" : ` · Stock : ${litres(balance)}`}`
          : "Après validation, le volume rechargé remplace le stock disponible."
      }
      wide={out}
      onClose={onClose}
    >
      <form className="modal-body" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Date">
            <input
              aria-label="Date"
              type="date"
              name="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label={referenceLabel}>
            <input
              aria-label={referenceLabel}
              name="ref"
              required={needsAtc}
              readOnly={!out}
              maxLength={90}
              placeholder={
                out ? (needsAtc ? "Ex. IC10018437" : "Générée si laissée vide") : "Selon la date"
              }
              value={
                out ? ref : row && date === row.date ? row.ref : date ? rechargeReference(date) : ""
              }
              onChange={out ? (e) => setRef(e.target.value) : undefined}
            />
          </Field>
          {!out && (!row || date !== row.date) && (
            <p className="soft-note" style={{ gridColumn: "1 / -1", margin: 0 }}>
              Référence générée d’après la date. Un suffixe est ajouté si cette référence existe
              déjà.
            </p>
          )}
          {out && (
            <>
              <Field label="Immatriculation">
                <input
                  aria-label="Immatriculation"
                  name="vehicle"
                  required
                  maxLength={90}
                  defaultValue={row?.vehicle}
                />
              </Field>
              <Field label="Conducteur">
                <input
                  aria-label="Conducteur"
                  name="driver"
                  required
                  maxLength={150}
                  defaultValue={row?.driver}
                />
              </Field>
              <Field label="Destination">
                <input
                  aria-label="Destination"
                  name="destination"
                  required
                  maxLength={150}
                  defaultValue={row?.destination}
                />
              </Field>
              <Field label="Motif">
                <Select
                  aria-label="Motif"
                  value={reason}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next === CEMENT_REASON && reason !== CEMENT_REASON && ref === row?.ref)
                      setRef("");
                    setReason(next);
                  }}
                  required
                >
                  <option value="">Sélectionner un motif</option>
                  {MOTIFS.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </Select>
              </Field>
            </>
          )}
          <Field label="Quantité (L)">
            <input
              aria-label="Quantité (L)"
              type="number"
              required
              min="0.001"
              max="100000000"
              step="0.001"
              placeholder="0"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </Field>
          <Field label="Prix du litre (FCFA)">
            <input aria-label="Prix du litre (FCFA)" value={price} readOnly />
          </Field>
          <Field
            label={`Observation${reason === "Autre" ? " (obligatoire)" : " (facultatif)"}`}
            wide
          >
            <textarea
              aria-label={`Observation${reason === "Autre" ? " (obligatoire)" : " (facultatif)"}`}
              name="observation"
              rows={3}
              required={reason === "Autre"}
              maxLength={1500}
              placeholder="Ajouter une précision…"
              defaultValue={row?.observation}
            />
          </Field>
        </div>
        <div className="calculated">
          <span>Montant calculé</span>
          <strong>{money(quantityMoney(Number(q) || 0, price))}</strong>
        </div>
        <InlineError text={error} />
        <div className="modal-actions">
          <button className="btn secondary" type="button" onClick={onClose}>
            Fermer
          </button>
          <button className="btn primary" disabled={busy}>
            {busy ? "Enregistrement…" : "Enregistrer"} <ArrowRight size={16} />
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function ImportDialog({
  card,
  rows,
  onClose,
  onDone,
}: {
  card: Card;
  rows: Row[];
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const [parsed, setParsed] = useState<Awaited<ReturnType<typeof readImport>> | null>(null),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [reading, setReading] = useState(false),
    [busy, setBusy] = useState(false),
    [drag, setDrag] = useState(false);
  const load = async (f: File) => {
    setName(f.name);
    setParsed(null);
    setError("");
    setReading(true);
    try {
      setParsed(await readImport(f));
    } catch (x) {
      setError(rowsToText(x));
    } finally {
      setReading(false);
    }
  };
  const { entries, issues, skipped } = prepareImport(parsed, rows);
  const quantity = entries.reduce((acc, r) => acc + Math.round(r.litres * 1000), 0) / 1000;
  const save = async () => {
    if (!entries.length || issues.length) return;
    setBusy(true);
    setError("");
    try {
      const r = await client.fuel.import({ entries, expectedPrice: card.price });
      const totalSkipped = skipped + r.skipped;
      const result = !r.count
        ? "Aucune nouvelle transaction à importer"
        : `${r.count} transaction${r.count === 1 ? " importée" : "s importées"}`;
      onDone(
        `${result}${totalSkipped ? ` · ${skippedLabel(totalSkipped)}` : ""}. Les nouvelles opérations restent en attente de validation.`,
      );
    } catch (x) {
      setError(rowsToText(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Importer les transactions"
      subtitle="Vérifiez les lignes avant d’enregistrer les sorties de stock."
      onClose={onClose}
      wide
    >
      <div className="modal-body">
        <label
          className={`dropzone ${drag ? "drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files[0];
            if (f && !reading && !busy) void load(f);
          }}
        >
          <UploadCloud size={25} />
          <strong>
            {reading ? "Lecture du classeur…" : name || "Choisir ou déposer un fichier Excel"}
          </strong>
          <span>Format .xlsx · 5 Mo · 1 500 nouvelles lignes maximum</span>
          <input
            type="file"
            aria-label="Choisir un fichier Excel"
            accept=".xlsx"
            disabled={reading || busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void load(f);
              e.currentTarget.value = "";
            }}
          />
        </label>
        <button
          type="button"
          className="btn text"
          onClick={() => downloadTemplate().catch((x) => setError(errorText(x)))}
        >
          <Download size={16} /> Télécharger le modèle vierge
        </button>
        <p className="soft-note">
          Les ATC ou références en double sont ignorés. Seules les nouvelles lignes sont recalculées
          à {money(card.price)} par litre. Ajoutez une colonne Observation pour le motif « Autre ».
          L’ATC est obligatoire uniquement pour « Livraison ciment ». Pour les autres motifs, une
          référence est générée si la cellule est vide. À la validation, le stock est vérifié à la
          date de chaque sortie.
        </p>
        {parsed && (
          <>
            <div className="calculated">
              <span>
                {entries.length} {entries.length === 1 ? "nouvelle ligne" : "nouvelles lignes"} ·{" "}
                {litres(quantity)}
              </span>
              <strong>
                {money(entries.reduce((a, r) => a + quantityMoney(r.litres, card.price), 0))}
              </strong>
            </div>
            <output className="soft-note">
              {skippedLabel(skipped)}.
              {!entries.length && !issues.length && " Aucune nouvelle transaction à importer."}
            </output>
            {issues.length > 0 && (
              <div className="issue-list" role="alert">
                {issues.map((i, n) => (
                  <div key={n}>{i}</div>
                ))}
              </div>
            )}
            {entries.length > 0 && (
              <div className="table-scroll import-table">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>ATC / Référence</th>
                      <th>Véhicule</th>
                      <th>Motif</th>
                      <th>Quantité</th>
                      <th>Montant</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((r, i) => (
                      <tr key={i}>
                        <td>{dateLabel(r.date)}</td>
                        <td>
                          {r.ref ||
                            (r.reason !== CEMENT_REASON
                              ? `Automatique (${REFERENCE_PREFIX[r.reason]})`
                              : "—")}
                        </td>
                        <td>{r.vehicle}</td>
                        <td>{r.reason}</td>
                        <td>{litres(r.litres)}</td>
                        <td>{money(quantityMoney(r.litres, card.price))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
        <InlineError text={error} />
        <div className="modal-actions">
          <button className="btn secondary" onClick={onClose}>
            Fermer
          </button>
          <button
            className="btn primary"
            disabled={busy || reading || !entries.length || Boolean(issues.length)}
            onClick={save}
          >
            <FileSpreadsheet size={16} />
            {busy ? "Import en cours…" : "Confirmer l’import"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
export function DetailDialog({
  row,
  canEdit,
  canDelete,
  canApprove,
  onClose,
  onEdit,
  onCancel,
  onReceipts,
  onApproved,
}: {
  row: Row;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
  onClose: () => void;
  onApproved: (m: string) => void;
  onEdit: () => void;
  onCancel: () => void;
  onReceipts?: () => void;
}) {
  const [approve, setApprove] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const validate = async () => {
    setBusy(true);
    setError("");
    try {
      await client.fuel.approve({ id: row.id, revision: row.revision });
      onApproved("Opération validée. Stock actualisé.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const fields = [
    [
      "Validation",
      row.approval === "pending"
        ? "En attente"
        : row.approvedBy
          ? `Validée par ${row.approvedBy} le ${dateLabel(row.approvedAt ?? row.date)}`
          : "Validée",
    ],
    ["Date", dateLabel(row.date)],
    ["Référence / ATC", row.ref],
    ...(row.kind === "out"
      ? [
          ["Immatriculation", row.vehicle],
          ["Conducteur", row.driver],
          ["Destination", row.destination],
          ["Motif", row.reason],
        ]
      : []),
    ...(row.rechargeStock
      ? [
          ["Stock avant recharge", litres(row.rechargeStock.beforeMl / 1000)],
          ["Valeur avant recharge", money(row.rechargeStock.beforeCents / 100)],
        ]
      : []),
    [row.kind === "in" ? "Quantité rechargée" : "Quantité", litres(row.ml / 1000)],
    ["Prix du litre", money(row.price)],
    [row.kind === "in" ? "Montant de la recharge" : "Montant", money(row.amountCents / 100)],
    ...(row.rechargeStock
      ? [["Stock après recharge", litres(row.rechargeStock.afterMl / 1000)]]
      : []),
    ["Utilisateur", row.actor],
    ["Observation", row.observation || "—"],
  ];
  return (
    <Modal
      title={row.kind === "in" ? "Détail de la recharge" : "Détail de la transaction"}
      subtitle={row.ref}
      onClose={onClose}
    >
      <div className="modal-body">
        <dl className="detail-grid">
          {fields.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {!canEdit && !canDelete && !canApprove && (
          <p className="soft-note">
            Lecture seule : vous n’avez pas de droit de modification pour cette opération.
          </p>
        )}
        {approve && (
          <p className="soft-note">
            Confirmez la validation de cette opération. Le stock sera recalculé à sa date.
          </p>
        )}
        <InlineError text={error} />
        <div className="modal-actions">
          {onReceipts && (
            <button className="btn secondary" onClick={onReceipts}>
              Voir les reçus de station
            </button>
          )}
          {canDelete && (
            <button className="btn danger" onClick={onCancel}>
              <Trash2 size={16} /> Annuler l’opération
            </button>
          )}
          {canEdit && (
            <button className="btn secondary" onClick={onEdit}>
              <Pencil size={16} /> Modifier
            </button>
          )}
          {canApprove && row.approval === "pending" && (
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => (approve ? void validate() : setApprove(true))}
            >
              {busy ? "Validation…" : approve ? "Confirmer la validation" : "Valider"}
            </button>
          )}
          {!canEdit && !canDelete && !(canApprove && row.approval === "pending") && (
            <button className="btn secondary" onClick={onClose}>
              Fermer
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
export function CancelDialog({
  row,
  onClose,
  onDone,
}: {
  row: Row;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await client.fuel.cancel({
        id: row.id,
        revision: row.revision,
        reason: String(new FormData(e.currentTarget).get("reason")).trim(),
      });
      onDone("Opération annulée et conservée dans le journal.");
    } catch (x) {
      setError(errorText(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Annuler cette opération ?"
      subtitle={`${row.ref} · ${litres(row.ml / 1000)}`}
      onClose={onClose}
    >
      <form className="modal-body" onSubmit={send}>
        <p className="soft-note">
          Le stock sera recalculé. L’opération restera inscrite dans le journal d’audit.
        </p>
        <Field label="Motif de l’annulation">
          <textarea
            aria-label="Motif de l’annulation"
            name="reason"
            rows={3}
            required
            maxLength={150}
          />
        </Field>
        <InlineError text={error} />
        <div className="modal-actions">
          <button className="btn secondary" type="button" onClick={onClose}>
            Retour
          </button>
          <button className="btn danger" disabled={busy}>
            {busy ? "Annulation…" : "Confirmer l’annulation"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function MailDialog({
  card,
  balance,
  onClose,
}: {
  card: Card;
  balance: number;
  onClose: () => void;
}) {
  const rechargeLink = new URL(NEW_RECHARGE_PATH, window.location.origin).href;
  const [body, setBody] = useState(
      `Bonjour,\n\nLe stock actuellement disponible sur la carte carburant est de ${litres(balance)}, représentant une valeur de ${money(quantityMoney(balance, card.price))}.\n\n${balance <= card.threshold ? "Ce niveau est inférieur ou égal au seuil minimum défini.\n\n" : ""}Merci de procéder à une recharge. Une fois la recharge effectuée, connectez-vous à Fuel Stock Manager pour l’enregistrer :\n${rechargeLink}\n\nCordialement.`,
    ),
    [to, setTo] = useState(card.recipient),
    [copied, setCopied] = useState(false),
    [error, setError] = useState("");
  const subject = "Demande de recharge carte carburant";
  return (
    <Modal
      title="Demander une recharge carburant"
      subtitle="Vérifiez le brouillon avant de l’ouvrir dans votre messagerie."
      onClose={onClose}
    >
      <form
        className="modal-body"
        onSubmit={(e) => {
          e.preventDefault();
          location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        }}
      >
        <div className="form-grid">
          <Field label="À (facultatif)" wide>
            <input
              aria-label="À (facultatif)"
              type="email"
              placeholder="carburant@entreprise.ci"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
          <Field label="Objet" wide>
            <input aria-label="Objet" value={subject} readOnly />
          </Field>
          <Field label="Message" wide>
            <textarea
              aria-label="Message"
              rows={9}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                setCopied(false);
              }}
              required
            />
          </Field>
        </div>
        <InlineError text={error} />
        <div className="modal-actions">
          <button
            className="btn secondary"
            type="button"
            onClick={() =>
              navigator.clipboard
                .writeText(`${subject}\n\n${body}`)
                .then(() => setCopied(true))
                .catch(() => setError("Copie indisponible. Sélectionnez le texte du message."))
            }
          >
            <Copy size={16} /> {copied ? "Copié" : "Copier"}
          </button>
          <button className="btn primary">
            <Mail size={16} /> Ouvrir la messagerie
          </button>
        </div>
      </form>
    </Modal>
  );
}
export type Account = Awaited<ReturnType<typeof client.accounts.list>>[number];
export function UserDialog({
  target,
  canManageAccount,
  canManagePermissions,
  accessFirst = false,
  onClose,
  onDone,
}: {
  target?: Account;
  canManageAccount: boolean;
  canManagePermissions: boolean;
  accessFirst?: boolean;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const [access, setAccess] = useState(accessFirst || !canManageAccount),
    [rights, setRights] = useState<Permission[]>(target?.permissions ?? []);
  const [role, setRole] = useState<Role>((target?.role ?? "reader") as Role),
    [enabled, setEnabled] = useState(target?.enabled ?? true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name")).trim().toUpperCase();
    setError("");
    setBusy(true);
    try {
      if (target) await client.accounts.update({ id: target.id, name, role, enabled });
      else
        await client.accounts.create({
          name,
          password: String(f.get("password")),
          role,
        });
      onDone(
        !target
          ? "Utilisateur créé."
          : name !== target.name
            ? `Identifiant modifié : ${name}. L’utilisateur doit se reconnecter.`
            : "Utilisateur modifié.",
      );
    } catch (x) {
      setError(errorText(x));
    } finally {
      setBusy(false);
    }
  };
  const submitRights = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!target?.permissions) return;
    setBusy(true);
    setError("");
    try {
      await client.accounts.permissions({
        id: target.id,
        before: target.permissions,
        permissions: rights,
      });
      onDone("Autorisations enregistrées.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      wide={Boolean(target && access && canManagePermissions)}
      title={target ? "Fiche utilisateur" : "Ajouter un utilisateur"}
      subtitle={target?.name ?? "Définissez les permissions et le mot de passe initial."}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {target && canManageAccount && canManagePermissions && (
        <nav className="tab-line access-tabs" aria-label="Fiche utilisateur">
          <button
            type="button"
            className={!access ? "active" : ""}
            aria-current={!access}
            onClick={() => {
              setAccess(false);
              setError("");
            }}
          >
            Compte
          </button>
          <button
            type="button"
            className={access ? "active" : ""}
            aria-current={access}
            onClick={() => {
              setAccess(true);
              setError("");
            }}
          >
            Autorisations
          </button>
        </nav>
      )}
      {access && target && canManagePermissions ? (
        <form className="modal-body" onSubmit={submitRights}>
          <h3>Autorisations</h3>
          <p className="soft-note">
            Profil : {roleLabel[target.role]}. Le profil sert de modèle initial ; les droits cochés
            s’appliquent à ce compte.
          </p>
          <div className="permission-grid">
            {Object.entries(permissionGroups).map(([group, entries]) => (
              <fieldset key={group}>
                <legend>{group}</legend>
                {Object.entries(entries).map(([key, label]) => {
                  const permission = key as Permission;
                  const locked = target.primary && key === "permissions.manage";
                  return (
                    <label className="check-line" key={key}>
                      <input
                        type="checkbox"
                        aria-label={label}
                        checked={rights.includes(permission)}
                        disabled={busy || locked}
                        onChange={(e) =>
                          setRights((prev) =>
                            e.target.checked
                              ? [...prev, permission]
                              : prev.filter((x) => x !== permission),
                          )
                        }
                      />
                      <span>
                        {label}
                        {locked && <small> · Droit protégé</small>}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            ))}
          </div>
          <InlineError text={error} />
          <div className="modal-actions">
            <button className="btn secondary" type="button" onClick={onClose}>
              Fermer
            </button>
            <button className="btn primary" disabled={busy}>
              Enregistrer les autorisations
            </button>
          </div>
        </form>
      ) : (
        canManageAccount && (
          <form className="modal-body" onSubmit={submit}>
            <div className="form-grid">
              <Field label="Identifiant" wide>
                <input
                  aria-label="Identifiant"
                  aria-describedby={target ? "rename-account-note" : undefined}
                  name="name"
                  defaultValue={target?.name ?? ""}
                  required
                  minLength={2}
                  maxLength={40}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  disabled={busy}
                />
                {target && (
                  <p id="rename-account-note" className="soft-note">
                    Si vous modifiez l’identifiant, l’utilisateur devra se reconnecter avec le
                    nouveau. Son mot de passe reste inchangé.
                  </p>
                )}
              </Field>
              {!target && (
                <Field label="Mot de passe initial" wide>
                  <input
                    aria-label="Mot de passe initial"
                    name="password"
                    required
                    minLength={12}
                    maxLength={128}
                    type="password"
                    autoComplete="new-password"
                  />
                </Field>
              )}
              <Field
                label={target ? "Profil (n’affecte pas les autorisations)" : "Modèle de profil"}
                wide
              >
                <Select
                  disabled={busy}
                  aria-label={
                    target ? "Profil (n’affecte pas les autorisations)" : "Modèle de profil"
                  }
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                >
                  {Object.entries(roleLabel).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </Select>
                {!target && role === "recharge" && (
                  <p className="soft-note">
                    Peut enregistrer les recharges, mais ne peut ni saisir ni importer les
                    transactions.
                  </p>
                )}
              </Field>
              {target && (
                <label className="check-line">
                  <input
                    type="checkbox"
                    aria-label="Compte actif"
                    disabled={busy}
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                  />{" "}
                  Compte actif
                </label>
              )}
            </div>
            <InlineError text={error} />
            <div className="modal-actions">
              <button className="btn secondary" type="button" onClick={onClose} disabled={busy}>
                Fermer
              </button>
              <button className="btn primary" disabled={busy}>
                {busy ? "Enregistrement…" : "Enregistrer"}
              </button>
            </div>
          </form>
        )
      )}
    </Modal>
  );
}
export function PasswordDialog({
  me,
  onClose,
  onDone,
}: {
  me: Me;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      if (f.get("next") !== f.get("confirm"))
        throw new Error("Les mots de passe ne correspondent pas.");
      await client.accounts.password({
        current: String(f.get("current")),
        next: String(f.get("next")),
      });
      onDone();
    } catch (x) {
      setError(errorText(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Changer mon mot de passe" subtitle={me.name} onClose={onClose}>
      <form className="modal-body" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Mot de passe actuel" wide>
            <input
              aria-label="Mot de passe actuel"
              name="current"
              required
              type="password"
              autoComplete="current-password"
            />
          </Field>
          <Field label="Nouveau mot de passe" wide>
            <input
              aria-label="Nouveau mot de passe"
              name="next"
              required
              minLength={12}
              maxLength={128}
              type="password"
              autoComplete="new-password"
            />
          </Field>
          <Field label="Confirmer le nouveau mot de passe" wide>
            <input
              aria-label="Confirmer le nouveau mot de passe"
              name="confirm"
              required
              minLength={12}
              maxLength={128}
              type="password"
              autoComplete="new-password"
            />
          </Field>
        </div>
        <InlineError text={error} />
        <div className="modal-actions">
          <button className="btn secondary" type="button" onClick={onClose}>
            Fermer
          </button>
          <button className="btn primary" disabled={busy}>
            {busy ? "Enregistrement…" : "Modifier le mot de passe"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
