import { useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  CircleAlert,
  Download,
  FileText,
  Fuel,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { CARD_ID, DEFAULTS, NEW_RECHARGE_PATH, RECHARGES_PATH, today } from "../../shared/fuel";
import {
  movementPagePermissions,
  settingsPermissions,
  type Permission,
} from "../../shared/permissions";
import { client, orpc, tokenKey } from "../lib/api";
import {
  dateLabel,
  errorText,
  litres,
  matches,
  statusLabel,
  stockStatus,
  type Row,
} from "../lib/fuel-data";
import { statusOptions, useSessionStatus, useSnapshot } from "../queries/fuel";
import { AccessScreen, type Credentials } from "../components/fuel/access";
import { Dashboard } from "../components/fuel/dashboard";
import { FuelAssistant } from "../components/fuel/assistant";
import { Audit } from "../components/fuel/audit";
import { Ledger } from "../components/fuel/ledger";
import { ImportReceiptDialog, StationReceipts } from "../components/fuel/receipts";
import {
  AccessRequired,
  Accounts,
  DataUnavailable,
  ProtectedLoading,
  Reports,
  Settings,
} from "../components/fuel/management";
import {
  CancelDialog,
  DetailDialog,
  ImportDialog,
  MailDialog,
  MovementDialog,
  PasswordDialog,
  UserDialog,
  roleLabel,
  type Account,
} from "../components/fuel/dialogs";
import { Modal } from "../components/fuel/ui";

const settingsPath = "/parametres";
const usersPath = `${settingsPath}/utilisateurs`;
const accessPath = "/gestion-des-acces";
const transactionsPath = "/transactions";
const auditPath = "/audit";
const receiptsPath = "/recus-de-station";

const routes: Record<string, readonly Permission[]> = {
  "/": ["stock.view"],
  [RECHARGES_PATH]: movementPagePermissions("in"),
  [transactionsPath]: movementPagePermissions("out"),
  "/historique": ["history.view"],
  "/rapports": ["reports.view"],
  [receiptsPath]: ["receipts.view", "receipts.manage"],
  [auditPath]: ["audit.view"],
  [settingsPath]: settingsPermissions,
  [usersPath]: ["users.manage"],
  [accessPath]: ["permissions.manage"],
};
const deniedPage = {
  href: "",
  label: "Accès protégé",
  desc: "Cette page nécessite une autorisation.",
};
const nav = [
  {
    section: "GESTION DU STOCK",
    items: [
      {
        href: "/",
        label: "Tableau de bord",
        icon: LayoutDashboard,
        desc: "Suivez le stock de votre carte carburant et vos mouvements en un coup d’œil.",
      },
      {
        href: RECHARGES_PATH,
        label: "Recharges",
        icon: ArrowDownLeft,
        desc: "Enregistrez et consultez les entrées de carburant.",
      },
      {
        href: transactionsPath,
        label: "Transactions",
        icon: ArrowUpRight,
        desc: "Suivez les litrages attribués à chaque véhicule.",
      },
      {
        href: "/historique",
        label: "Historique",
        icon: History,
        desc: "Recherchez, filtrez et exportez les mouvements de stock.",
      },
      {
        href: receiptsPath,
        label: "Reçus de station",
        icon: FileText,
        desc: "Consultez et téléchargez les justificatifs associés aux opérations de carburant.",
      },
    ],
  },
  {
    section: "PILOTAGE",
    items: [
      {
        href: "/rapports",
        label: "Rapports & analyses",
        icon: ChartNoAxesCombined,
        desc: "Analysez les consommations par motif, véhicule ou période.",
      },
      {
        href: auditPath,
        label: "Journal d’audit",
        icon: ShieldCheck,
        desc: "Retrouvez les actions, leurs auteurs et les valeurs qui ont changé.",
      },
    ],
  },
  {
    section: "ADMINISTRATION",
    items: [
      {
        href: settingsPath,
        label: "Paramètres",
        icon: Settings2,
        desc: "Gérez la carte carburant de votre espace.",
      },
      {
        href: usersPath,
        label: "Utilisateurs",
        icon: Users,
        desc: "Créez et gérez les comptes de votre espace.",
      },
      {
        href: accessPath,
        label: "Gestion des accès",
        icon: KeyRound,
        desc: "Accordez ou retirez des autorisations par utilisateur, quel que soit son profil.",
      },
    ],
  },
];
const emptyCard = { id: CARD_ID, name: "Carte principale", ...DEFAULTS };
type Dialog =
  | {
      type:
        | "recharge"
        | "consumption"
        | "import"
        | "receipt"
        | "mail"
        | "install"
        | "password"
        | "account";
      account?: Account;
    }
  | { type: "detail" | "edit" | "cancel"; row: Row };
interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
let installEvent: InstallPrompt | undefined;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvent = e as InstallPrompt;
});
if ("serviceWorker" in navigator)
  window.addEventListener(
    "load",
    () => void navigator.serviceWorker.register("/worker.js").catch(() => {}),
  );
const longDate = () =>
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(
    new Date(`${today()}T12:00:00`),
  );
export default function Index() {
  const [path, go] = useLocation(),
    qc = useQueryClient(),
    identity = useSessionStatus();
  const refetchIdentity = identity.refetch;
  const me = identity.data?.me ?? null;
  const permissions = me?.permissions ?? [];
  const has = (permission: Permission) => permissions.includes(permission);
  const canRecharge = has("in.create"),
    canConsume = has("out.create");
  const canUsers = has("users.manage"),
    canAccess = has("permissions.manage"),
    canImport = has("out.import");
  const canReceipts = has("receipts.view"),
    canManageReceipts = has("receipts.manage"),
    canHistory = has("history.view");
  const canStock = has("stock.view"),
    canMail = has("recharge.request"),
    canSettings = settingsPermissions.some(has);
  const scope = `${me?.id ?? ""}:${permissions.join()}`;
  const stock = useSnapshot(
    Boolean(me) &&
      (canStock ||
        canHistory ||
        canSettings ||
        canReceipts ||
        canManageReceipts ||
        canMail ||
        [...movementPagePermissions("in"), ...movementPagePermissions("out")].some(has)),
    scope,
  );
  const expired = Boolean(
    (stock.error && "code" in stock.error && stock.error.code === "UNAUTHORIZED") ||
    (identity.isSuccess && !me && sessionStorage.getItem(tokenKey)),
  );
  const card = me && stock.data ? stock.data.card : emptyCard;
  const rows = me && stock.data ? stock.data.rows : [];
  const validated = rows.filter((r) => r.approval === "validated" && has(`${r.kind}.view`));
  const balance = stock.data?.balance ?? 0;
  const status = stockStatus(balance, card.threshold);
  const [dialog, setDialog] = useState<Dialog | null>(null),
    [menu, setMenu] = useState(false),
    [pop, setPop] = useState<"alerts" | "user" | null>(null),
    [notice, setNotice] = useState(""),
    [search, setSearch] = useState(""),
    [searchFocus, setSearchFocus] = useState(false),
    [ledgerQuery, setLedgerQuery] = useState(""),
    [receiptFocus, setReceiptFocus] = useState<Row | null>(null),
    [installed, setInstalled] = useState(
      () => window.matchMedia("(display-mode: standalone)").matches,
    );
  const canonicalPath =
    path === "/consommations" ? transactionsPath : path === "/utilisateurs" ? usersPath : path;
  const isRechargeLink = canonicalPath === NEW_RECHARGE_PATH;
  const navPath = isRechargeLink ? RECHARGES_PATH : canonicalPath;
  const visibleNav = nav
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => routes[item.href]?.some(has) && (item.href !== usersPath || !canSettings),
      ),
    }))
    .filter((group) => group.items.length > 0);
  const allowedPage = nav
    .flatMap((group) => group.items)
    .find((item) => item.href === navPath && routes[item.href]?.some(has));
  const page = (!isRechargeLink || canRecharge) && allowedPage ? allowedPage : deniedPage;
  const firstPage = visibleNav[0]?.items[0]?.href;
  useEffect(() => {
    if (!me) return;
    if (path !== canonicalPath) go(canonicalPath, { replace: true });
    else if (path === "/" && !canStock && firstPage) go(firstPage, { replace: true });
  }, [go, me, path, canonicalPath, canStock, firstPage]);
  useEffect(() => {
    setDialog(null);
    setPop(null);
    setReceiptFocus(null);
    setSearch("");
    void qc.invalidateQueries({ queryKey: orpc.receipts.key() });
    void qc.invalidateQueries({ queryKey: orpc.accounts.list.key() });
    void qc.invalidateQueries({ queryKey: orpc.accounts.history.key() });
  }, [qc, scope]);
  const isDashboard = page.href === "/",
    list = [RECHARGES_PATH, transactionsPath, "/historique"].includes(page.href),
    showAdmin = [auditPath, settingsPath, usersPath, accessPath].includes(page.href),
    showingUsers = page.href === usersPath;
  const ledgerKind =
    page.href === RECHARGES_PATH ? "in" : page.href === transactionsPath ? "out" : "all";
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3800);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const listener = () => {
      installEvent = undefined;
      setInstalled(true);
    };
    window.addEventListener("appinstalled", listener);
    return () => window.removeEventListener("appinstalled", listener);
  }, []);
  useEffect(() => {
    if (!expired) return;
    sessionStorage.removeItem(tokenKey);
    void qc.cancelQueries({ queryKey: orpc.accounts.key() });
    qc.setQueryData(statusOptions().queryKey, { needsSetup: false, me: null });
    qc.removeQueries({ queryKey: orpc.fuel.key() });
    qc.removeQueries({ queryKey: orpc.receipts.key() });
    qc.removeQueries({ queryKey: orpc.accounts.list.key() });
    qc.removeQueries({ queryKey: orpc.accounts.history.key() });
    setDialog(null);
    setPop(null);
    setMenu(false);
    setSearch("");
    setSearchFocus(false);
    setLedgerQuery("");
    setReceiptFocus(null);
    setNotice("Votre session a expiré. Reconnectez-vous.");
    void refetchIdentity();
  }, [expired, qc, refetchIdentity]);
  const navigate = (href: string, query = "", operation: Row | null = null) => {
    go(href);
    setMenu(false);
    setPop(null);
    setSearchFocus(false);
    setLedgerQuery(query);
    setReceiptFocus(operation);
    window.scrollTo({ top: 0 });
  };
  const doSearch = (e: FormEvent) => {
    e.preventDefault();
    if (canHistory && search.trim()) navigate("/historique", search.trim());
  };
  const open = (d: Dialog) => {
    setPop(null);
    setDialog(d);
  };
  const done = (m: string, close = true) => {
    if (close) setDialog(null);
    setNotice(m);
    void qc.invalidateQueries({ queryKey: orpc.fuel.key() });
    void qc.invalidateQueries({ queryKey: orpc.accounts.status.key() });
    void qc.invalidateQueries({ queryKey: orpc.receipts.list.key() });
    void qc.invalidateQueries({ queryKey: orpc.accounts.list.key() });
    void qc.invalidateQueries({ queryKey: orpc.accounts.history.key() });
  };
  const login = (x: Credentials) => {
    sessionStorage.setItem(tokenKey, x.token);
    qc.setQueryData(statusOptions().queryKey, { needsSetup: false, me: x.me });
    setDialog(null);
    setNotice(`Connecté en tant que ${x.me.name}.`);
  };
  const logout = async (change = false) => {
    try {
      if (!change) await client.accounts.logout();
    } catch (e) {
      if (!(e instanceof Error && "code" in e && e.code === "UNAUTHORIZED")) {
        setNotice(errorText(e));
        return;
      }
    }
    sessionStorage.removeItem(tokenKey);
    void qc.cancelQueries();
    qc.setQueryData(statusOptions().queryKey, { needsSetup: false, me: null });
    qc.removeQueries({ queryKey: orpc.fuel.key() });
    qc.removeQueries({ queryKey: orpc.receipts.key() });
    qc.removeQueries({ queryKey: orpc.accounts.list.key() });
    qc.removeQueries({ queryKey: orpc.accounts.history.key() });
    setSearch("");
    setDialog(null);
    navigate("/");
    setNotice(change ? "Mot de passe modifié. Reconnectez-vous." : "Vous êtes déconnecté.");
  };
  const install = async () => {
    if (installEvent) {
      try {
        await installEvent.prompt();
        const choice = await installEvent.userChoice;
        installEvent = undefined;
        if (choice.outcome === "accepted") setNotice("Installation demandée au navigateur.");
      } catch {
        setDialog({ type: "install" });
      }
    } else setDialog({ type: "install" });
  };
  const primary =
    (isDashboard && canRecharge) || (page.href === RECHARGES_PATH && canRecharge)
      ? "recharge"
      : (isDashboard || page.href === transactionsPath) && canConsume
        ? "consumption"
        : null;
  const rechargeFromLink = isRechargeLink && canRecharge && Boolean(stock.data) && !stock.error;
  const movement = dialog ?? (rechargeFromLink ? { type: "recharge" as const } : null);
  const closeMovement = () => {
    setDialog(null);
    if (isRechargeLink) go(RECHARGES_PATH, { replace: true });
  };
  const searchResults =
    canHistory && search.trim() ? validated.filter((r) => matches(r, search)).slice(0, 5) : [];
  if (!me || expired || identity.isError) {
    return (
      <AccessScreen
        state={
          identity.isPending
            ? "loading"
            : identity.isError
              ? "error"
              : identity.data?.needsSetup
                ? "setup"
                : "login"
        }
        notice={notice}
        onRetry={() => void refetchIdentity()}
        onDone={login}
      />
    );
  }
  const refreshError = stock.error;
  return (
    <div className="workspace">
      {menu && (
        <button
          className="nav-overlay"
          aria-label="Fermer le menu"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={`sidebar ${menu ? "sidebar-open" : ""}`}>
        <Link
          href="/"
          className="brand"
          onClick={() => {
            setMenu(false);
            setLedgerQuery("");
            setReceiptFocus(null);
          }}
        >
          <img src="/images/mark.png" alt="" />
          <div>
            <strong>
              Fuel Stock<span>.</span>
            </strong>
            <small>MANAGER</small>
          </div>
        </Link>
        <div className="nav-scroll">
          {visibleNav.map((g) => (
            <div className="nav-section" key={g.section}>
              <p>{g.section}</p>
              {g.items.map(({ href, label, icon: Icon }) => (
                <Link
                  href={href}
                  key={href}
                  className={`nav-item ${page.href === href ? "active" : ""}`}
                  aria-current={page.href === href ? "page" : undefined}
                  onClick={() => {
                    setMenu(false);
                    setPop(null);
                    setLedgerQuery("");
                    setReceiptFocus(null);
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <Icon size={18} />
                  <span>{label}</span>
                  {page.href === href && <span className="nav-indicator" />}
                </Link>
              ))}
            </div>
          ))}
        </div>
        <div className="sidebar-bottom">
          {!installed && (
            <button className="install-btn" onClick={install}>
              <span className="install-icon">
                <Download size={17} />
              </span>
              <span>
                <strong>Installer l’application</strong>
                <small>Accès depuis votre écran</small>
              </span>
              <ChevronRight size={15} className="last-icon" />
            </button>
          )}
          <button
            className="sidebar-account"
            onClick={() => setPop(pop === "user" ? null : "user")}
          >
            <span className="mini-avatar">{me.name.slice(0, 2)}</span>
            <span>
              <strong>{me.name}</strong>
              <small>{roleLabel[me.role]}</small>
            </span>
            <ChevronRight size={15} className="last-icon" />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-btn mobile-menu"
              onClick={() => setMenu(true)}
              aria-label="Ouvrir le menu"
            >
              <Menu size={21} />
            </button>
            <span className="crumb-root">Espace de gestion</span>
            <ChevronRight className="crumb-root" size={14} />
            <strong>{page.label}</strong>
          </div>
          <div className="topbar-right">
            {canHistory && (
              <form
                className="global-search"
                onSubmit={doSearch}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) setSearchFocus(false);
                }}
              >
                <Search size={17} />
                <input
                  placeholder="Rechercher…"
                  aria-label="Recherche globale"
                  value={search}
                  onFocus={() => setSearchFocus(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSearchFocus(false);
                  }}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setSearchFocus(true);
                  }}
                />
                {search ? (
                  <button
                    className="search-clear"
                    type="button"
                    aria-label="Effacer la recherche"
                    onClick={() => {
                      setSearch("");
                      setSearchFocus(false);
                    }}
                  >
                    <X size={14} />
                  </button>
                ) : (
                  <kbd>↵</kbd>
                )}
                {searchFocus && search.trim() && (
                  <div className="popover search-results">
                    {searchResults.map((r) => (
                      <button
                        type="button"
                        key={r.id}
                        onClick={() => {
                          setSearchFocus(false);
                          open({ type: "detail", row: r });
                        }}
                      >
                        <strong>{r.ref}</strong>
                        <small>
                          {r.vehicle || "Recharge"} · {dateLabel(r.date)}
                        </small>
                      </button>
                    ))}
                    {!searchResults.length && (
                      <p>
                        {me
                          ? "Aucun mouvement correspondant."
                          : "Connectez-vous pour rechercher dans vos données."}
                      </p>
                    )}
                    <button type="submit" className="search-all">
                      Ouvrir la recherche <ArrowRight size={14} />
                    </button>
                  </div>
                )}
              </form>
            )}
            {canStock && stock.data && (
              <div className="relative-wrap">
                <button
                  className={`icon-btn bell ${pop === "alerts" ? "pressed" : ""}`}
                  aria-label="Notifications"
                  aria-expanded={pop === "alerts"}
                  onClick={() => setPop(pop === "alerts" ? null : "alerts")}
                >
                  <Bell size={19} />
                  {status !== "normal" && <i />}
                </button>
                {pop === "alerts" && (
                  <div className="popover notification">
                    <div className="pop-head">
                      <strong>Notifications</strong>
                      <button
                        className="icon-btn"
                        onClick={() => setPop(null)}
                        aria-label="Fermer les notifications"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <div className={`notification-body ${status}`}>
                      <CircleAlert size={19} />
                      <div>
                        <strong>{statusLabel[status]}</strong>
                        <p>
                          Stock : {litres(balance)} · Seuil : {litres(card.threshold)}
                        </p>
                        {canMail && status !== "normal" && (
                          <button className="btn text" onClick={() => open({ type: "mail" })}>
                            Préparer une demande
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
            <button
              className="mini-avatar top-avatar"
              aria-label="Mon compte"
              onClick={() => setPop(pop === "user" ? null : "user")}
            >
              {me.name.slice(0, 2)}
            </button>
            {pop === "user" && me && (
              <div className="popover user-pop">
                <div className="pop-head">
                  <div>
                    <strong>{me.name}</strong>
                    <p>{roleLabel[me.role]}</p>
                  </div>
                  <button
                    className="icon-btn"
                    onClick={() => setPop(null)}
                    aria-label="Fermer le menu du compte"
                  >
                    <X size={16} />
                  </button>
                </div>
                <button onClick={() => open({ type: "password" })}>
                  <KeyRound size={17} /> Changer mon mot de passe
                </button>
                <button onClick={() => logout()}>
                  <LogOut size={17} /> Déconnexion
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="main-content">
          <div className="page-intro">
            <div>
              <div className="page-kicker">
                {isDashboard ? (
                  <>
                    <span /> CONTRÔLE DU CARBURANT
                  </>
                ) : (
                  <>
                    <span /> {showAdmin ? "ADMINISTRATION" : "GESTION DU CARBURANT"}
                  </>
                )}
              </div>
              <h1>{page.label}</h1>
              <p>{page.desc}</p>
            </div>
            <div className="page-actions">
              {isDashboard && (
                <span className="date-chip">
                  <CalendarDays size={16} />
                  {longDate()}
                </span>
              )}
              {canImport && page.href === transactionsPath && (
                <button className="btn secondary" onClick={() => open({ type: "import" })}>
                  <Upload size={17} /> Importer Excel
                </button>
              )}
              {primary && (
                <>
                  <button
                    className="btn primary"
                    disabled={!stock.data}
                    onClick={() => open({ type: primary })}
                  >
                    <Plus size={19} />
                    {primary === "recharge" ? "Nouvelle recharge" : "Nouvelle transaction"}
                  </button>
                </>
              )}
              {page.href === receiptsPath && canManageReceipts && (
                <button
                  className="btn primary"
                  disabled={!stock.data || Boolean(stock.error)}
                  onClick={() => open({ type: "receipt" })}
                >
                  <Upload size={17} /> Importer un justificatif
                </button>
              )}
              {showingUsers && canUsers && (
                <button className="btn primary" onClick={() => open({ type: "account" })}>
                  <Plus size={18} /> Ajouter un utilisateur
                </button>
              )}
            </div>
          </div>
          {((page.href === settingsPath && canUsers) || (showingUsers && canSettings)) && (
            <nav className="settings-nav" aria-label="Sections des paramètres">
              <Link href={settingsPath} aria-current={!showingUsers ? "page" : undefined}>
                <Settings2 size={17} /> Carte carburant
              </Link>
              <Link href={usersPath} aria-current={showingUsers ? "page" : undefined}>
                <Users size={17} /> Utilisateurs
              </Link>
            </nav>
          )}
          {!page.href ? (
            <AccessRequired />
          ) : page.href === receiptsPath ? (
            <StationReceipts
              scope={scope}
              focus={receiptFocus}
              onClearFocus={() => setReceiptFocus(null)}
              admin={canManageReceipts}
              canOpen={canReceipts}
              onRemoved={setNotice}
            />
          ) : page.href === auditPath ? (
            <Audit key={scope} />
          ) : showingUsers || page.href === accessPath ? (
            <Accounts
              key={`${page.href}:${scope}`}
              access={page.href === accessPath}
              self={me.id}
              onEdit={(account) => open({ type: "account", account })}
            />
          ) : page.href === "/rapports" ? (
            <Reports canExcel={has("export.excel")} canPdf={has("export.pdf")} />
          ) : refreshError ? (
            <DataUnavailable
              onRetry={() => {
                void identity.refetch();
                if (me) void stock.refetch();
              }}
            />
          ) : stock.isLoading ? (
            <ProtectedLoading />
          ) : (
            <>
              {isDashboard && (
                <Dashboard
                  card={card}
                  rows={validated}
                  balance={balance}
                  lastRecharge={stock.data?.lastRecharge ?? 0}
                  updatedAt={stock.dataUpdatedAt}
                  canRecharge={canRecharge}
                  onMail={canMail ? () => open({ type: "mail" }) : undefined}
                  onRecharge={() => open({ type: "recharge" })}
                  onHistory={canHistory ? () => navigate("/historique") : undefined}
                  onDetails={(row) => open({ type: "detail", row })}
                />
              )}
              {list && (
                <Ledger
                  key={page.href}
                  rows={ledgerKind === "all" ? rows.filter((r) => has(`${r.kind}.view`)) : rows}
                  canExcel={
                    has("export.excel") &&
                    (ledgerKind === "all"
                      ? has("in.view") || has("out.view")
                      : has(`${ledgerKind}.view`))
                  }
                  canPdf={
                    has("export.pdf") &&
                    (ledgerKind === "all"
                      ? has("in.view") || has("out.view")
                      : has(`${ledgerKind}.view`))
                  }
                  kind={ledgerKind}
                  query={ledgerQuery}
                  onQuery={setLedgerQuery}
                  onDetails={(row) => open({ type: "detail", row })}
                  authorized
                />
              )}
              {page.href === settingsPath && (
                <Settings
                  key={`${scope}:${card.price}-${card.threshold}-${card.recipient}`}
                  card={card}
                  permissions={permissions}
                  onSaved={(m) => done(m, false)}
                />
              )}
            </>
          )}
          <footer className="footer">
            <span>
              <Fuel size={14} /> Fuel Stock Manager
            </span>
            <span>
              <Activity size={14} />
              Espace de gestion carburant
            </span>
          </footer>
        </main>
      </div>
      {has("assistant.use") && <FuelAssistant key={scope} />}
      {notice && (
        <output className="toast">
          <Check size={19} />
          {notice}
          <button
            className="icon-btn"
            aria-label="Masquer le message"
            onClick={() => setNotice("")}
          >
            <X size={16} />
          </button>
        </output>
      )}
      {movement &&
        ((movement.type === "recharge" && canRecharge) ||
          (movement.type === "consumption" && canConsume) ||
          (movement.type === "edit" &&
            has(`${movement.row.kind}.edit`) &&
            rows.some((row) => row.id === movement.row.id))) && (
          <MovementDialog
            kind={
              movement.type === "edit"
                ? movement.row.kind
                : movement.type === "recharge"
                  ? "in"
                  : "out"
            }
            row={movement.type === "edit" ? movement.row : undefined}
            card={card}
            balance={stock.data?.balance ?? null}
            onClose={closeMovement}
            onDone={(message) => {
              closeMovement();
              done(message, false);
            }}
          />
        )}
      {canImport && dialog?.type === "import" && (
        <ImportDialog card={card} rows={rows} onClose={() => setDialog(null)} onDone={done} />
      )}
      {canManageReceipts && page.href === receiptsPath && dialog?.type === "receipt" && (
        <ImportReceiptDialog
          rows={validated}
          focus={receiptFocus}
          onClose={() => setDialog(null)}
          onDone={(message) => {
            setDialog(null);
            setNotice(message);
          }}
        />
      )}
      {dialog?.type === "detail" && rows.some((row) => row.id === dialog.row.id) && (
        <DetailDialog
          row={dialog.row}
          canEdit={has(`${dialog.row.kind}.edit`)}
          canDelete={has(`${dialog.row.kind}.delete`)}
          canApprove={has(`${dialog.row.kind}.approve`)}
          onApproved={done}
          onClose={() => setDialog(null)}
          onReceipts={
            canReceipts && dialog.row.approval === "validated"
              ? () => {
                  setDialog(null);
                  navigate(receiptsPath, "", dialog.row);
                }
              : undefined
          }
          onEdit={() => setDialog({ ...dialog, type: "edit" })}
          onCancel={() => setDialog({ ...dialog, type: "cancel" })}
        />
      )}
      {dialog?.type === "cancel" &&
        has(`${dialog.row.kind}.delete`) &&
        rows.some((row) => row.id === dialog.row.id) && (
          <CancelDialog row={dialog.row} onClose={() => setDialog(null)} onDone={done} />
        )}
      {canMail && dialog?.type === "mail" && (
        <MailDialog card={card} balance={balance} onClose={() => setDialog(null)} />
      )}
      {me && dialog?.type === "password" && (
        <PasswordDialog me={me} onClose={() => setDialog(null)} onDone={() => logout(true)} />
      )}
      {dialog?.type === "account" &&
        ((showingUsers && canUsers) ||
          (page.href === accessPath && canAccess && dialog.account)) && (
          <UserDialog
            target={dialog.account}
            canManageAccount={
              canUsers &&
              (!dialog.account || (!dialog.account.primary && dialog.account.id !== me.id))
            }
            canManagePermissions={
              canAccess &&
              Boolean(dialog.account) &&
              (dialog.account?.primary === true || dialog.account?.id !== me.id)
            }
            accessFirst={page.href === accessPath}
            onClose={() => setDialog(null)}
            onDone={done}
          />
        )}
      {dialog?.type === "install" && (
        <Modal
          title="Installer Fuel Stock Manager"
          subtitle="Ajoutez l’espace de gestion à votre écran d’accueil."
          onClose={() => setDialog(null)}
        >
          <div className="modal-body">
            <p className="soft-note">
              Ouvrez l’application dans un onglet de votre navigateur, puis :
            </p>
            <ul className="install-help">
              <li>
                <strong>Chrome ou Edge :</strong> ouvrez le menu et sélectionnez l’option «
                Installer l’application » ou « Ajouter à l’écran d’accueil ».
              </li>
              <li>
                <strong>Safari sur iPhone ou iPad :</strong> ouvrez Partager, puis choisissez « Sur
                l’écran d’accueil ».
              </li>
            </ul>
            <div className="modal-actions">
              <button className="btn primary" onClick={() => setDialog(null)}>
                Compris
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
