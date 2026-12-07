import { useState, type FormEvent } from "react";
import { ArrowRight, CircleAlert, Droplet, LoaderCircle, LockKeyhole } from "lucide-react";
import { client } from "../../lib/api";
import { errorText } from "../../lib/fuel-data";
import { Field, InlineError } from "./ui";

export type Credentials = Awaited<ReturnType<typeof client.accounts.login>>;

type AccessProps = {
  state: "loading" | "error" | "setup" | "login";
  notice: string;
  onRetry: () => void;
  onDone: (x: Credentials) => void;
};

export function AccessScreen({ state, notice, onRetry, onDone }: AccessProps) {
  const setup = state === "setup";
  return (
    <main className="access-screen">
      <div className="access-shell">
        <aside className="access-brand" aria-label="Fuel Stock Manager">
          <div className="access-wordmark">
            <img src="/images/mark.png" alt="" />
            <div>
              <strong>
                Fuel Stock<span>.</span>
              </strong>
              <small>MANAGER</small>
            </div>
          </div>
          <div className="access-instrument" aria-hidden="true">
            <svg viewBox="0 0 280 280" fill="none">
              <circle cx="140" cy="140" r="130" stroke="#7399dc" opacity=".2" />
              <circle
                cx="140"
                cy="140"
                r="110"
                stroke="#7399dc"
                opacity=".35"
                strokeDasharray="2 9"
              />
              <circle cx="140" cy="140" r="91" stroke="#7299dc" strokeWidth="6" opacity=".25" />
              <circle
                cx="140"
                cy="140"
                r="91"
                stroke="#f2a446"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray="90 572"
                transform="rotate(128 140 140)"
              />
              <circle cx="140" cy="140" r="66" stroke="#7399dc" opacity=".24" />
              <path d="M34 72h16m-8-8v16M228 200h15m-7.5-7.5v15" stroke="#7399dc" opacity=".52" />
              <circle cx="247" cy="87" r="3" fill="#f2a446" />
            </svg>
            <Droplet size={51} strokeWidth={1.3} />
          </div>
          <div className="access-brand-copy">
            <p className="access-kicker">GESTION DU CARBURANT</p>
            <p>Le stock de votre carte, au même endroit.</p>
          </div>
        </aside>
        <section
          className="access-panel"
          aria-labelledby="access-heading"
          aria-busy={state === "loading"}
        >
          <div className="access-panel-content">
            <div className="access-kicker access-private">
              <LockKeyhole size={15} /> ESPACE SÉCURISÉ
            </div>
            <h1 id="access-heading">{setup ? "Activer le compte ADMIN" : "Connexion"}</h1>
            {notice && <output className="access-notice">{notice}</output>}
            {state === "loading" ? (
              <output className="access-state">
                <LoaderCircle size={18} /> Vérification de l’accès…
              </output>
            ) : state === "error" ? (
              <div className="access-retry">
                <p className="access-state" role="alert">
                  <CircleAlert size={18} /> Impossible de joindre le serveur.
                </p>
                <button className="btn secondary" onClick={onRetry}>
                  Réessayer
                </button>
              </div>
            ) : (
              <>
                <p className="access-description">
                  {setup
                    ? "Utilisez votre code d’activation, puis choisissez votre mot de passe."
                    : "Identifiez-vous pour accéder à votre espace de gestion."}
                </p>
                <LoginForm key={state} setup={setup} onDone={onDone} />
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function LoginForm({ setup, onDone }: { setup: boolean; onDone: (x: Credentials) => void }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      const password = String(f.get("password"));
      if (setup && password !== f.get("confirm"))
        throw new Error("Les mots de passe ne correspondent pas.");
      onDone(
        setup
          ? await client.accounts.setup({ code: String(f.get("code")), password })
          : await client.accounts.login({ name: String(f.get("name")), password }),
      );
    } catch (x) {
      setError(errorText(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="access-form" onSubmit={submit}>
      <div className="form-grid">
        {setup ? (
          <>
            <Field label="Identifiant" wide>
              <input aria-label="Identifiant" value="ADMIN" disabled />
            </Field>
            <Field label="Code d’activation" wide>
              <input
                aria-label="Code d’activation"
                name="code"
                required
                autoComplete="off"
                maxLength={128}
              />
            </Field>
          </>
        ) : (
          <Field label="Identifiant" wide>
            <input
              aria-label="Identifiant"
              name="name"
              placeholder="Votre identifiant"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={40}
            />
          </Field>
        )}
        <Field label={setup ? "Nouveau mot de passe" : "Mot de passe"} wide>
          <input
            aria-label={setup ? "Nouveau mot de passe" : "Mot de passe"}
            name="password"
            type="password"
            autoComplete={setup ? "new-password" : "current-password"}
            required
            minLength={setup ? 12 : 1}
            maxLength={128}
            placeholder={setup ? "12 caractères minimum" : undefined}
          />
        </Field>
        {setup && (
          <Field label="Confirmer le mot de passe" wide>
            <input
              aria-label="Confirmer le mot de passe"
              name="confirm"
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
            />
          </Field>
        )}
      </div>
      <InlineError text={error} />
      <button className="btn primary access-submit" disabled={busy}>
        {busy ? "Vérification…" : setup ? "Activer ADMIN" : "Se connecter"}
        <ArrowRight size={17} />
      </button>
    </form>
  );
}
