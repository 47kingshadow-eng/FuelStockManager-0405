import { useQuery } from "@tanstack/react-query";
import type { Permission } from "../../../shared/permissions";
import { useState, type FormEvent } from "react";
import {
  BarChart3,
  Download,
  FileText,
  Fuel,
  Pencil,
  Settings2,
  Shield,
  Users,
} from "lucide-react";
import { client } from "../../lib/api";
import { dateLabel, errorText, litres, money, type Card } from "../../lib/fuel-data";
import { excel, pdf, type FileData } from "../../lib/files";
import { reportOptions, useAccounts } from "../../queries/fuel";
import { roleLabel, type Account } from "./dialogs";
import { Empty, Field, InlineError, Select } from "./ui";

export function Reports({ canExcel, canPdf }: { canExcel: boolean; canPdf: boolean }) {
  const [group, setGroup] = useState<"reason" | "vehicle" | "period">("reason"),
    [period, setPeriod] = useState<"day" | "week" | "month" | "year">("month"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const title =
    group === "reason"
      ? "Consommation par motif"
      : group === "vehicle"
        ? "Consommation par véhicule"
        : "Consommation par période";
  const keyLabel =
    group === "reason" ? "Motif" : group === "vehicle" ? "Immatriculation" : "Période";
  const params = { group, period, from, to };
  const result = useQuery(reportOptions(params));
  const groups = result.data ?? [];
  const periodLabel = (s: string) =>
    group !== "period"
      ? s
      : period === "day"
        ? dateLabel(s)
        : period === "week"
          ? `Semaine du ${dateLabel(s)}`
          : period === "month"
            ? `${s.slice(5, 7)}/${s.slice(0, 4)}`
            : s;
  const exportData = async (kind: "excel" | "pdf") => {
    setBusy(true);
    setErr("");
    try {
      const groups = await client.fuel.report({ ...params, format: kind });
      const total = groups.reduce((a, [, v]) => ({ ml: a.ml + v.ml, cents: a.cents + v.cents }), {
        ml: 0,
        cents: 0,
      });
      const data: FileData = {
        title,
        columns: [keyLabel, "Litres", "FCFA"],
        rows: [
          ...groups.map(([k, v]) => [periodLabel(k), v.ml / 1000, v.cents / 100]),
          ["Total", total.ml / 1000, total.cents / 100],
        ],
      };
      await (kind === "excel" ? excel(data, "rapport-carburant.xlsx") : pdf(data));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const total = groups.reduce((a, [, v]) => ({ ml: a.ml + v.ml, cents: a.cents + v.cents }), {
    ml: 0,
    cents: 0,
  });
  return (
    <>
      <fieldset className="tab-line" aria-label="Type de rapport">
        {[
          ["reason", "Par motif"],
          ["vehicle", "Par véhicule"],
          ["period", "Par période"],
        ].map(([k, v]) => (
          <button
            className={group === k ? "active" : ""}
            key={k}
            onClick={() => setGroup(k as typeof group)}
          >
            {v}
          </button>
        ))}
      </fieldset>
      <section className="surface">
        <div className="section-head panel-title">
          <div className="tint-icon blue">
            <BarChart3 size={20} />
          </div>
          <div>
            <h2>{title}</h2>
            <p>Volumes et coûts historiques des sorties</p>
          </div>
        </div>
        <div className="filters report-filters">
          <label htmlFor="report-du">
            Du
            <input
              id="report-du"
              aria-label="Du"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label htmlFor="report-au">
            Au
            <input
              id="report-au"
              aria-label="Au"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          {group === "period" && (
            <label htmlFor="report-frequence">
              Fréquence
              <Select
                id="report-frequence"
                aria-label="Fréquence"
                value={period}
                onChange={(e) => setPeriod(e.target.value as typeof period)}
              >
                <option value="day">Journalière</option>
                <option value="week">Hebdomadaire</option>
                <option value="month">Mensuelle</option>
                <option value="year">Annuelle</option>
              </Select>
            </label>
          )}
          <div className="toolbar-spacer" />
          {canExcel && (
            <button className="btn secondary" disabled={busy} onClick={() => exportData("excel")}>
              <Download size={16} /> Excel
            </button>
          )}
          {canPdf && (
            <button className="btn secondary" disabled={busy} onClick={() => exportData("pdf")}>
              <FileText size={16} /> PDF
            </button>
          )}
        </div>
        <InlineError text={err || (result.error ? errorText(result.error) : "")} />
        {result.isLoading ? (
          <Empty title="Chargement du rapport…" />
        ) : groups.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{keyLabel}</th>
                  <th className="numeric">Volume</th>
                  <th className="numeric">Montant</th>
                </tr>
              </thead>
              <tbody>
                {groups.map(([k, v]) => (
                  <tr key={k}>
                    <td className="cell-strong">{periodLabel(k)}</td>
                    <td className="numeric">
                      <div className="report-volume">
                        <span style={{ width: `${(v.ml / (groups[0][1].ml || 1)) * 75}px` }} />
                        {litres(v.ml / 1000)}
                      </div>
                    </td>
                    <td className="numeric">{money(v.cents / 100)}</td>
                  </tr>
                ))}
                <tr className="total-row">
                  <td>Total</td>
                  <td className="numeric">{litres(total.ml / 1000)}</td>
                  <td className="numeric">{money(total.cents / 100)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Aucune consommation sur la période"
            note="Les rapports s’alimentent automatiquement avec les sorties validées."
          />
        )}
      </section>
    </>
  );
}
export function Settings({
  card,
  permissions,
  onSaved,
}: {
  card: Card;
  permissions: Permission[];
  onSaved: (m: string) => void;
}) {
  const view = permissions.includes("settings.view"),
    price = permissions.includes("settings.price"),
    threshold = permissions.includes("settings.threshold"),
    general = permissions.includes("settings.general");
  const [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErr("");
    setBusy(true);
    try {
      await client.fuel.configure({
        ...(price && { price: Number(f.get("price")) }),
        ...(threshold && { threshold: Number(f.get("threshold")) }),
        ...(general && { recipient: String(f.get("recipient") ?? "").trim() }),
      });
      onSaved("Paramètres enregistrés.");
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="surface settings-panel">
      <div className="section-head panel-title">
        <div className="tint-icon blue">
          <Settings2 size={20} />
        </div>
        <div>
          <h2>Carte principale</h2>
          <p>Tarification et alertes de stock</p>
        </div>
      </div>
      <form className="settings-form" onSubmit={submit}>
        <div className="form-grid">
          {(view || price) && (
            <Field label="Prix du litre (FCFA)">
              <input
                aria-label="Prix du litre (FCFA)"
                type="number"
                name="price"
                disabled={!price}
                min="1"
                max="100000"
                step="1"
                required
                defaultValue={card.price}
              />
              <small>Les opérations passées conservent leur prix d’origine.</small>
            </Field>
          )}
          {(view || threshold) && (
            <Field label="Seuil critique (L)">
              <input
                aria-label="Seuil critique (L)"
                type="number"
                name="threshold"
                disabled={!threshold}
                min="1"
                max="100000000"
                step="1"
                required
                defaultValue={card.threshold}
              />
              <small>Le niveau faible s’étend jusqu’à 125 % de ce seuil.</small>
            </Field>
          )}
          {(view || general) && (
            <Field label="Destinataire de recharge (facultatif)" wide>
              <input
                aria-label="Destinataire de recharge (facultatif)"
                name="recipient"
                disabled={!general}
                type="email"
                maxLength={220}
                defaultValue={card.recipient}
                placeholder="carburant@entreprise.ci"
              />
              <small>Prérempli dans le brouillon de demande de recharge.</small>
            </Field>
          )}
        </div>
        <InlineError text={err} />
        {(price || threshold || general) && (
          <div className="modal-actions">
            <button className="btn primary" disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer les paramètres"}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
export function AccessRequired({
  onLogin,
  message = "Vous n’avez pas l’autorisation d’accéder à cette page.",
}: {
  onLogin?: () => void;
  message?: string;
}) {
  return (
    <section className="surface">
      <Empty
        title="Accès protégé"
        note={message}
        action={
          onLogin && (
            <button className="btn primary" onClick={onLogin}>
              Connexion
            </button>
          )
        }
      />
    </section>
  );
}
export function Accounts({
  self,
  access,
  onEdit,
}: {
  self: string;
  access: boolean;
  onEdit: (a: Account) => void;
}) {
  const q = useAccounts(true);
  return (
    <section className="surface">
      <div className="section-head panel-title">
        <div className="tint-icon blue">
          <Users size={20} />
        </div>
        <div>
          <h2>{access ? "Autorisations par utilisateur" : "Comptes de l’espace"}</h2>
          <p>
            {access
              ? "Accordez ou retirez des droits indépendamment du profil."
              : "Comptes et modèles de profil"}
          </p>
        </div>
      </div>
      {q.isLoading ? (
        <Empty title="Chargement des comptes…" />
      ) : q.error ? (
        <InlineError text={errorText(q.error)} />
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Identifiant</th>
                <th>Profil</th>
                <th>État</th>
                <th>Création</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {q.data?.map((a) => (
                <tr key={a.id}>
                  <td aria-label={a.name}>
                    <span className="account-cell">
                      <span className="mini-avatar">{a.name.slice(0, 2)}</span>
                      <strong>{a.name}</strong>
                    </span>
                  </td>
                  <td>
                    <span className="tag blue">
                      <Shield size={14} />
                      {roleLabel[a.role]}
                    </span>
                  </td>
                  <td>
                    <span className={`tag ${a.enabled ? "green" : "slate"}`}>
                      {a.enabled ? "Actif" : "Désactivé"}
                    </span>
                  </td>
                  <td>{new Intl.DateTimeFormat("fr-FR").format(a.createdAt)}</td>
                  <td>
                    {(access ? a.id !== self || a.primary : a.id !== self && !a.primary) && (
                      <button className="btn text" onClick={() => onEdit(a)}>
                        <Pencil size={15} /> {access ? "Autorisations" : "Modifier"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
export function ProtectedLoading() {
  return (
    <section className="surface">
      <Empty
        title="Synchronisation en cours…"
        note="Récupération des données de la carte carburant."
      />
    </section>
  );
}
export function DataUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="surface">
      <Empty
        title="Connexion au stock indisponible"
        note="Les valeurs ne sont pas affichées tant que le serveur n’a pas répondu."
        action={
          <button className="btn secondary" onClick={onRetry}>
            <Fuel size={16} /> Réessayer
          </button>
        }
      />
    </section>
  );
}
