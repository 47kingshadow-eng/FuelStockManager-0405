import { permissionLabels, type Permission } from "../../../shared/permissions";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, History, Search, X } from "lucide-react";
import { dateLabel, errorText, litres, money, norm } from "../../lib/fuel-data";
import { useHistory } from "../../queries/fuel";
import { roleLabel } from "./dialogs";
import { Empty, Modal, Select } from "./ui";

type Event = NonNullable<ReturnType<typeof useHistory>["data"]>[number];
type Values = Record<string, unknown>;
const categories = {
  stock: ["Mouvement", "blue", "Mouvements"],
  excel: ["Import Excel", "green", "Imports Excel"],
  receipt: ["Justificatif", "green", "Justificatifs"],
  cancel: ["Annulation", "orange", "Annulations"],
  settings: ["Paramètres", "blue", "Paramètres"],
  account: ["Compte", "", "Comptes et accès"],
  other: ["Autre", "", "Autres événements"],
} as const;
type Category = keyof typeof categories;
const actions: Record<string, [Category, string]> = {
  "Import Excel": ["excel", "Transaction importée depuis Excel"],
  "Recharge enregistrée": ["stock", "Recharge enregistrée"],
  "Consommation enregistrée": ["stock", "Transaction enregistrée"],
  "Autorisations modifiées": ["account", "Autorisations modifiées"],
  "Opération validée": ["stock", "Opération validée"],
  "Opération modifiée": ["stock", "Opération modifiée"],
  "Opération annulée": ["cancel", "Opération annulée"],
  "Paramètres modifiés": ["settings", "Paramètres de la carte modifiés"],
  "Activation du compte": ["account", "Compte administrateur activé"],
  "Création utilisateur": ["account", "Utilisateur créé"],
  "Modification de l’identifiant": ["account", "Identifiant utilisateur modifié"],
  "Modification utilisateur": ["account", "Accès utilisateur modifié"],
  "Changement de mot de passe": ["account", "Mot de passe changé"],
  "Import d’un reçu de station": ["receipt", "Reçu de station importé"],
  "Suppression d’un reçu de station": ["receipt", "Reçu de station supprimé"],
};
const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value : "Non renseigné";
const formatRole = (v: unknown) =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(roleLabel, v)
    ? roleLabel[v]
    : text(v);
const units = (value: unknown, formatter: (v: number) => string) =>
  typeof value === "number" && Number.isFinite(value) ? formatter(value) : "Non renseigné";
const bool = (v: unknown, yes: string, no: string) =>
  v === true ? yes : v === false ? no : "Non renseigné";
const countOperations = (value: unknown) =>
  Array.isArray(value)
    ? `${value.length} opération${value.length === 1 ? "" : "s"}`
    : "Non renseigné";
const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const shortFormat = new Intl.DateTimeFormat("fr-FR");
const timeFormat = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const timestamp = (value: string) => {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return { day: "Date inconnue", short: "", time: "—" };
  return { day: dayFormat.format(d), short: shortFormat.format(d), time: timeFormat.format(d) };
};
function parse(raw: string | null) {
  if (!raw) return { values: null, invalid: false };
  try {
    const value: unknown = JSON.parse(raw);
    if (value === null) return { values: null, invalid: false };
    if (typeof value === "object" && !Array.isArray(value))
      return { values: value as Values, invalid: false };
  } catch {
    /* An unreadable historical record must not break the journal. */
  }
  return { values: null, invalid: true };
}
const fields = [
  [
    "kind",
    "Type d’opération",
    (v: unknown) => (v === "in" ? "Recharge" : v === "out" ? "Transaction" : text(v)),
  ],
  ["ref", "Référence / ATC", text],
  [
    "date",
    "Date de l’opération",
    (v: unknown) =>
      typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? dateLabel(v) : text(v),
  ],
  ["ml", "Quantité", (v: unknown) => units(v, (n) => litres(n / 1000))],
  ["price", "Prix du litre", (v: unknown) => units(v, (n) => `${money(n)} / L`)],
  ["amountCents", "Montant", (v: unknown) => units(v, (n) => money(n / 100))],
  ["vehicle", "Immatriculation", text],
  ["driver", "Conducteur", text],
  ["destination", "Destination", text],
  ["reason", "Motif de l’opération", text],
  ["observation", "Observation", text],
  ["voided", "Statut de l’opération", (v: unknown) => bool(v, "Annulée", "Active")],
  ["motifAnnulation", "Motif d’annulation", text],
  ["threshold", "Seuil d’alerte", (v: unknown) => units(v, litres)],
  ["recipient", "Destinataire des demandes de recharge", text],
  ["name", "Identifiant", text],
  ["role", "Profil", formatRole],
  [
    "approval",
    "Validation",
    (v: unknown) => (v === "pending" ? "En attente" : v === "validated" ? "Validée" : text(v)),
  ],
  ["approvedBy", "Validée par", text],
  [
    "permissions",
    "Autorisations",
    (v: unknown) =>
      Array.isArray(v)
        ? v.map((key) => permissionLabels[key as Permission] ?? String(key)).join(" ; ") ||
          "Aucune autorisation"
        : "Non renseigné",
  ],
  ["enabled", "Statut du compte", (v: unknown) => bool(v, "Actif", "Désactivé")],
  ["movementIds", "Opérations associées", countOperations],
  [
    "references",
    "Références détachées",
    (v: unknown) => (Array.isArray(v) ? v.join(", ") : "Non renseigné"),
  ],
  ["motifSuppression", "Motif de la suppression", text],
] as const;
function describe(event: Event) {
  const [category, title] = Object.prototype.hasOwnProperty.call(actions, event.action)
    ? actions[event.action]
    : ["other" as const, event.action];
  const before = parse(event.before),
    after = parse(event.after);
  const values = after.values ?? before.values ?? {};
  const comparing = Boolean(before.values && after.values);
  const detail = fields.flatMap(([key, label, format]) => {
    const a = before.values?.[key],
      b = after.values?.[key];
    if (a === undefined && b === undefined) return [];
    const old = format(a),
      next = format(b);
    if (comparing ? old === next : format(values[key]) === "Non renseigné") return [];
    return [{ label, old, next, value: format(values[key]) }];
  });
  const subject =
    values.ref && values.ref !== event.target
      ? `${event.target} → ${text(values.ref)}`
      : event.target;
  let summary: string;
  if (category === "cancel" && typeof values.motifAnnulation === "string")
    summary = `Motif : ${values.motifAnnulation}`;
  else if (category === "receipt" && typeof values.motifSuppression === "string")
    summary = `Motif : ${values.motifSuppression}`;
  else if (event.action === "Autorisations modifiées") {
    const a = before.values?.permissions,
      b = after.values?.permissions;
    summary =
      Array.isArray(a) && Array.isArray(b)
        ? `${b.filter((p) => !a.includes(p)).length} accordée(s) · ${a.filter((p) => !b.includes(p)).length} retirée(s)`
        : "Autorisations mises à jour";
  } else if (comparing)
    summary = detail.length
      ? detail
          .slice(0, 2)
          .map((d) => `${d.label} : ${d.old} → ${d.next}`)
          .join(" · ") + (detail.length > 2 ? ` · +${detail.length - 2}` : "")
      : "Aucun changement visible";
  else if (category === "receipt" && Array.isArray(values.movementIds))
    summary = `${countOperations(values.movementIds)} associée${values.movementIds.length === 1 ? "" : "s"}`;
  else if (typeof values.ml === "number")
    summary = [
      units(values.ml, (n) => litres(n / 1000)),
      typeof values.amountCents === "number" ? money(values.amountCents / 100) : "",
      values.vehicle,
    ]
      .filter((v) => typeof v === "string" && v.trim())
      .join(" · ");
  else if (typeof values.role === "string") summary = formatRole(values.role);
  else
    summary =
      event.action === "Changement de mot de passe" ? "Aucun mot de passe n’est affiché" : "";
  const time = timestamp(event.date);
  const search = norm(
    [
      title,
      event.action,
      subject,
      event.actor,
      summary,
      time.day,
      time.short,
      event.date.slice(0, 10),
      text(values.vehicle),
      text(values.driver),
      text(values.destination),
      ...detail.flatMap((d) => [d.label, d.old, d.next]),
    ].join(" "),
  );
  return {
    event,
    category,
    title,
    subject,
    summary,
    time,
    detail,
    comparing,
    invalid: before.invalid || after.invalid,
    search,
  };
}

const PAGE_SIZE = 20;
export function Audit() {
  const q = useHistory(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const all = useMemo(() => (q.data ?? []).map(describe), [q.data]);
  const terms = norm(query).split(/\s+/);
  const matches = all.filter(
    (row) =>
      (!filter || row.category === filter) && terms.every((term) => row.search.includes(term)),
  );
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const shown = matches.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const active = all.find((row) => row.event.id === selected);
  const reset = () => {
    setQuery("");
    setFilter("");
    setPage(1);
  };
  return (
    <section className="surface" aria-label="Journal des modifications">
      <div className="section-head panel-title audit-heading">
        <div className="tint-icon blue">
          <History size={20} />
        </div>
        <div>
          <h2>Journal des modifications</h2>
          <p>Qui a fait quoi, quand et sur quel élément.</p>
        </div>
      </div>
      <div className="ledger-toolbar audit-toolbar">
        <label className="search-input">
          <Search size={16} />
          <input
            type="search"
            aria-label="Rechercher dans le journal"
            placeholder="Référence, utilisateur, action…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <Select
          aria-label="Catégorie d’événement"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Toutes les catégories</option>
          {Object.entries(categories).map(([key, [, , label]]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
        {(query || filter) && (
          <button className="btn text" onClick={reset}>
            <X size={15} /> Effacer les filtres
          </button>
        )}
        <span className="toolbar-spacer" />
        {q.isSuccess && (
          <span className="tag" aria-live="polite">
            {matches.length}
            {matches.length !== all.length ? ` / ${all.length}` : ""} événement
            {matches.length === 1 && all.length === 1 ? "" : "s"}
          </span>
        )}
      </div>
      {q.isPending ? (
        <Empty title="Chargement du journal…" />
      ) : q.isError ? (
        <Empty
          title="Le journal est indisponible"
          note={errorText(q.error)}
          action={
            <button className="btn secondary" onClick={() => void q.refetch()}>
              Réessayer
            </button>
          }
        />
      ) : !shown.length ? (
        <Empty
          title={all.length ? "Aucun événement ne correspond" : "Aucun événement enregistré"}
          note={
            all.length
              ? "Essayez une autre recherche ou une autre catégorie."
              : "Les actions enregistrées dans l’application apparaîtront ici."
          }
        />
      ) : (
        <>
          <div className="audit-columns" aria-hidden="true">
            <span>Heure</span>
            <span>Action et élément concerné</span>
            <span>Effectué par</span>
            <span>Détails</span>
          </div>
          <ul className="audit-timeline">
            {shown.map((row, i) => {
              const [label, color] = categories[row.category];
              return (
                <li key={row.event.id}>
                  {(i === 0 || shown[i - 1].time.day !== row.time.day) && (
                    <div className="audit-day">{row.time.day}</div>
                  )}
                  <div className="audit-entry">
                    <time dateTime={row.event.date}>{row.time.time}</time>
                    <div className="audit-entry-main">
                      <div className="audit-action">
                        <span className={`tag ${color}`}>{label}</span>
                        <strong>{row.title}</strong>
                      </div>
                      <p className="audit-subject">{row.subject}</p>
                      {row.summary && <p className="audit-summary">{row.summary}</p>}
                    </div>
                    <span className="audit-actor">
                      <span className="audit-actor-prefix">Par </span>
                      {row.event.actor}
                    </span>
                    <button
                      className="btn secondary audit-open"
                      aria-label={`Consulter : ${row.title} · ${row.subject}`}
                      onClick={() => setSelected(row.event.id)}
                    >
                      <Eye size={15} /> Consulter
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {totalPages > 1 && (
            <div className="table-footer">
              <span>
                Page {current} sur {totalPages}
              </span>
              <div>
                <button
                  className="icon-btn"
                  aria-label="Page précédente"
                  disabled={current === 1}
                  onClick={() => setPage(current - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  className="icon-btn"
                  aria-label="Page suivante"
                  disabled={current === totalPages}
                  onClick={() => setPage(current + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {active && (
        <Modal
          title={active.title}
          subtitle={active.subject}
          wide
          onClose={() => setSelected(null)}
        >
          <div className="modal-body audit-sheet">
            <dl className="audit-meta">
              <div>
                <dt>Effectué par</dt>
                <dd>{active.event.actor}</dd>
              </div>
              <div>
                <dt>Le</dt>
                <dd>
                  {active.time.day} · {active.time.time}
                </dd>
              </div>
              {active.event.ip && (
                <div>
                  <dt>Adresse IP</dt>
                  <dd>{active.event.ip}</dd>
                </div>
              )}
              <div>
                <dt>Catégorie</dt>
                <dd>{categories[active.category][0]}</dd>
              </div>
            </dl>
            {active.invalid && (
              <p className="soft-note">Une partie des détails enregistrés est illisible.</p>
            )}
            {active.detail.length ? (
              active.comparing ? (
                <>
                  <h3>Ce qui a changé</h3>
                  <table className="audit-diff">
                    <thead>
                      <tr>
                        <th>Champ</th>
                        <th>Avant</th>
                        <th>Après</th>
                      </tr>
                    </thead>
                    <tbody>
                      {active.detail.map((d) => (
                        <tr key={d.label}>
                          <th scope="row">{d.label}</th>
                          <td>{d.old}</td>
                          <td>{d.next}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <>
                  <h3>Informations enregistrées</h3>
                  <dl className="detail-grid">
                    {active.detail.map((d) => (
                      <div key={d.label}>
                        <dt>{d.label}</dt>
                        <dd>{d.value}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )
            ) : (
              <p className="soft-note">
                {active.comparing
                  ? "Aucune valeur métier n’a changé."
                  : active.event.action === "Changement de mot de passe"
                    ? "Le changement a été enregistré. Les mots de passe ne sont jamais affichés ici."
                    : "Aucun détail supplémentaire n’est disponible pour cet événement."}
              </p>
            )}
            <div className="modal-actions">
              <button className="btn secondary" onClick={() => setSelected(null)}>
                Fermer
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
