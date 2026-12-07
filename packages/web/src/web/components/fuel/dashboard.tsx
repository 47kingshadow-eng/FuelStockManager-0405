import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CircleAlert,
  ClipboardList,
  CreditCard,
  Droplets,
  Fuel,
  History,
  LineChart,
  Mail,
  Pause,
  Play,
  X,
  Plus,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { Card, Row } from "../../lib/fuel-data";
import {
  dateLabel,
  fmt,
  litres,
  money,
  quantityMoney,
  stockStatus,
  totals,
} from "../../lib/fuel-data";
import { today } from "../../../shared/fuel";
import { LedgerTable } from "./ledger";
import { Select } from "./ui";

type DashboardFilter = { kind: "all" | "in" | "out" | "month" } | { kind: "day"; date: string };

function RefreshValue({ replay, children }: { replay: number; children: ReactNode }) {
  return (
    <span key={replay} className="refresh-value">
      {children}
    </span>
  );
}

export function Dashboard({
  card,
  rows,
  balance,
  lastRecharge,
  updatedAt,
  onRecharge,
  onMail,
  onHistory,
  onDetails,
  canRecharge,
}: {
  card: Card;
  rows: Row[];
  balance: number;
  lastRecharge: number;
  updatedAt: number;
  onRecharge: () => void;
  onMail?: () => void;
  onHistory?: () => void;
  onDetails: (r: Row) => void;
  canRecharge: boolean;
}) {
  const reduced = useReducedMotion();
  const artId = useId();
  const [paused, setPaused] = useState(false);
  const replay = paused || reduced ? 0 : updatedAt;
  const [filter, setFilter] = useState<DashboardFilter>({ kind: "all" });
  const recentRef = useRef<HTMLElement>(null);
  const recentTitle = useRef<HTMLHeadingElement>(null);
  const jumpTo = (next: DashboardFilter) => {
    setFilter(next);
    recentTitle.current?.focus({ preventScroll: true });
    recentRef.current?.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
  };
  const reveal = (delay: number) => ({
    initial: reduced ? (false as const) : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: reduced ? 0 : 0.36,
      delay: reduced ? 0 : delay,
      ease: "easeOut" as const,
    },
  });
  const t = { ...totals(rows), balance, lastRecharge },
    status = stockStatus(t.balance, card.threshold);
  const ratio =
    t.lastRecharge > 0 ? Math.max(0, Math.min(100, (t.balance / t.lastRecharge) * 100)) : 0;
  const percent = Math.round(ratio);
  const filtered = rows.filter((r) => {
    switch (filter.kind) {
      case "all":
        return true;
      case "in":
      case "out":
        return r.kind === filter.kind;
      case "month":
        return r.kind === "out" && r.date.slice(0, 7) === today().slice(0, 7);
      case "day":
        return r.kind === "out" && r.date === filter.date;
    }
  });
  const filterText =
    filter.kind === "day"
      ? `Transactions du ${dateLabel(filter.date)}`
      : {
          all: "Les mouvements les plus récents sur votre carte",
          in: "Dernières recharges",
          out: "Dernières transactions",
          month: "Transactions du mois en cours",
        }[filter.kind];
  const recentKind = filter.kind === "all" ? "all" : filter.kind === "in" ? "in" : "out";
  const metrics = [
    {
      kind: "in",
      label: "Total des recharges",
      value: fmt(t.ins, 3),
      unit: "L",
      hint: "Entrées cumulées",
      icon: ArrowDownLeft,
      tone: "green",
    },
    {
      kind: "out",
      label: "Total consommé",
      value: fmt(t.outs, 3),
      unit: "L",
      hint: "Sorties cumulées",
      icon: ArrowUpRight,
      tone: "orange",
    },
    {
      kind: "month",
      label: "Consommation du mois",
      value: fmt(t.month, 3),
      unit: "L",
      hint: "Depuis le début du mois",
      icon: Activity,
      tone: "blue",
    },
    {
      kind: "all",
      label: "Total des opérations",
      value: fmt(t.count),
      unit: "",
      hint: "Recharges et transactions",
      icon: ClipboardList,
      tone: "slate",
    },
  ] as const;
  return (
    <div className={`dashboard-motion${replay ? " dashboard-motion-on" : ""}`}>
      <motion.section {...reveal(0)} className="stock-hero" aria-label="Stock actuel">
        <div className="hero-main">
          <div className="hero-top">
            <span className="hero-card-icon">
              <CreditCard size={19} />
            </span>
            <div>
              <div className="hero-kicker">CARTE CARBURANT</div>
              <div className="hero-card-name">{card.name}</div>
            </div>
          </div>
          <p className="stock-title">Stock disponible</p>
          <div className="stock-amount">
            <RefreshValue replay={replay}>{fmt(t.balance, 3)}</RefreshValue>{" "}
            <span className="value-unit">L</span>
          </div>
          <div className="hero-valuation">
            <Wallet size={17} />
            <strong>
              <RefreshValue replay={replay}>
                {money(quantityMoney(t.balance, card.price))}
              </RefreshValue>
            </strong>
            <span>Valeur estimée du stock</span>
          </div>
          <div className="hero-progress">
            <div className="progress-label">
              <span>Part restante de la dernière recharge</span>
              <strong>
                <RefreshValue replay={replay}>{percent} %</RefreshValue>
              </strong>
            </div>
            <progress
              className="progress-track"
              aria-label="Part restante de la dernière recharge"
              value={ratio}
              max={100}
            />
          </div>
        </div>
        <div className={`hero-art${paused ? " art-paused" : ""}`} aria-hidden="true">
          <svg viewBox="0 0 350 255" fill="none">
            <defs>
              <linearGradient id={artId} x1="0" x2="1" y1="0" y2="1">
                <stop stopColor="#89B7FF" stopOpacity=".26" />
                <stop offset="1" stopColor="#75A6FF" stopOpacity=".05" />
              </linearGradient>
            </defs>
            <circle
              cx="180"
              cy="128"
              r="118"
              stroke="#98B6F0"
              strokeOpacity=".14"
              strokeDasharray="2 6"
            />
            <circle cx="180" cy="128" r="106" stroke="#98B6F0" strokeOpacity=".14" />
            <circle cx="180" cy="128" r="62" stroke="#98B6F0" strokeOpacity=".16" />
            <path d="M58 128h244M180 5v245" stroke="#98B6F0" strokeOpacity=".09" />
            <path
              d="M116 182a84 84 0 1 1 128 0"
              stroke={`url(#${artId})`}
              strokeWidth="10"
              strokeLinecap="round"
            />
            {ratio > 0 && (
              <path
                className="hero-gauge-fill"
                d="M116 182a84 84 0 1 1 128 0"
                stroke="#FFAF52"
                strokeWidth="8"
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray={`${ratio} 100`}
              />
            )}
            {Array.from({ length: 19 }, (_, i) => {
              const a = ((140 + i * 14.45) * Math.PI) / 180;
              return (
                <line
                  key={i}
                  x1={180 + 69 * Math.cos(a)}
                  y1={128 + 69 * Math.sin(a)}
                  x2={180 + 74 * Math.cos(a)}
                  y2={128 + 74 * Math.sin(a)}
                  stroke="#A8C8FF"
                  strokeOpacity=".32"
                />
              );
            })}
            <path d="M144 211q36 11 72 0" stroke="#86B9FF" strokeOpacity=".26" />
            <g className="hero-water-ripple">
              <ellipse
                cx="180"
                cy="210"
                rx="26"
                ry="6"
                fill="#6BAEFF"
                fillOpacity=".24"
                stroke="#88C5FF"
              />
              <ellipse cx="180" cy="210" rx="18" ry="3.5" stroke="#C0E1FF" strokeOpacity=".62" />
            </g>
            <g className="hero-main-drop">
              <path
                d="M180 83c-7 13-23 25-23 39a23 23 0 1 0 46 0c0-14-16-26-23-39Z"
                fill="#6FAAFF"
                fillOpacity=".34"
                stroke="#BBD9FF"
                strokeWidth="2"
              />
              <path
                d="M169 126c1 5 4 8 8 9"
                stroke="#D4E8FF"
                strokeLinecap="round"
                strokeWidth="2"
              />
            </g>
            <circle cx="294" cy="77" r="3" fill="#76A5FF" />
            <circle cx="74" cy="200" r="2.5" fill="#F4A547" />
            <path
              d="M258 21h10m-5-5v10M79 59h8m-4-4v8M269 213h8m-4-4v8"
              stroke="#8DB5FF"
              strokeOpacity=".45"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="hero-price">
          <Droplets size={15} /> Prix du litre{" "}
          <strong>
            <RefreshValue replay={replay}>{money(card.price)}</RefreshValue>
          </strong>
        </div>
        {!reduced && (
          <button
            className="hero-motion"
            type="button"
            onClick={() => setPaused(!paused)}
            aria-label={paused ? "Reprendre les animations" : "Mettre les animations en pause"}
            title={paused ? "Reprendre les animations" : "Mettre les animations en pause"}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </button>
        )}
      </motion.section>
      <motion.section {...reveal(0.07)} className={`stock-alert ${status}`}>
        <div className="alert-mark">
          {status === "normal" ? <ShieldCheck size={21} /> : <CircleAlert size={21} />}
        </div>
        <div className="alert-copy">
          <strong>
            {status === "critical"
              ? "Niveau de stock critique"
              : status === "low"
                ? "Niveau de stock faible"
                : "Niveau de stock normal"}
          </strong>
          <p>
            {status === "critical"
              ? `Le stock est inférieur ou égal au seuil de ${litres(card.threshold)}. Prévoyez une recharge.`
              : status === "low"
                ? `Le stock se rapproche du seuil de ${litres(card.threshold)}.`
                : `Le stock est au-dessus du seuil d’alerte de ${litres(card.threshold)}.`}
          </p>
        </div>
        {onMail && status !== "normal" && (
          <button className="btn alert-btn" onClick={onMail}>
            <Mail size={16} /> Demander une recharge
          </button>
        )}
      </motion.section>
      <div className="metric-grid">
        {metrics.map(({ icon: Icon, ...m }, i) => (
          <motion.button
            {...reveal(0.1 + 0.035 * i)}
            type="button"
            className="surface metric metric-action"
            key={m.kind}
            aria-pressed={filter.kind === m.kind}
            onClick={() => jumpTo({ kind: m.kind })}
          >
            <span className={`tint-icon ${m.tone}`}>
              <Icon size={19} />
            </span>
            <span className="metric-label">{m.label}</span>
            <ArrowRight className="metric-arrow" size={16} aria-hidden="true" />
            <span className="metric-value">
              <RefreshValue replay={replay}>{m.value}</RefreshValue>{" "}
              <span className="value-unit">{m.unit}</span>
            </span>
            <small>{m.hint}</small>
          </motion.button>
        ))}
      </div>
      <motion.div {...reveal(0.23)} className="analysis-grid">
        <Trend rows={rows} replay={replay} onDay={(date) => jumpTo({ kind: "day", date })} />
        <section className="surface finance">
          <div className="panel-title">
            <div className="tint-icon blue">
              <Wallet size={19} />
            </div>
            <div>
              <h2>Synthèse financière</h2>
              <p>Valorisation des mouvements</p>
            </div>
          </div>
          <div className="finance-row">
            <span>
              <i className="dot green" /> Valeur des recharges
            </span>
            <strong>
              <RefreshValue replay={replay}>{money(t.inc)}</RefreshValue>
            </strong>
          </div>
          <div className="finance-row">
            <span>
              <i className="dot orange" /> Valeur consommée
            </span>
            <strong>
              <RefreshValue replay={replay}>{money(t.outc)}</RefreshValue>
            </strong>
          </div>
          <div className="finance-total">
            <div>
              <span>Valeur du stock restant</span>
              <small>Au prix actuel du litre</small>
            </div>
            <strong>
              <RefreshValue replay={replay}>
                {money(quantityMoney(t.balance, card.price))}
              </RefreshValue>
            </strong>
          </div>
        </section>
      </motion.div>
      <section className="surface recent dashboard-recent" ref={recentRef}>
        <div className="recent-head">
          <div className="panel-title">
            <div className="tint-icon blue">
              <History size={19} />
            </div>
            <div>
              <h2 ref={recentTitle} tabIndex={-1}>
                Dernières opérations
              </h2>
              <p aria-live="polite">{filterText}</p>
            </div>
          </div>
          <div className="recent-actions">
            {filter.kind !== "all" && (
              <button className="btn secondary" onClick={() => jumpTo({ kind: "all" })}>
                <X size={15} /> Effacer le filtre
              </button>
            )}
            {onHistory && (
              <button className="btn secondary" onClick={onHistory}>
                Voir l’historique <ArrowRight size={16} />
              </button>
            )}
          </div>
        </div>
        <LedgerTable
          rows={filter.kind === "day" ? filtered : filtered.slice(0, 5)}
          kind={recentKind}
          onDetails={onDetails}
          blank={
            filter.kind === "all" ? "Aucune opération enregistrée" : "Aucun résultat pour ce filtre"
          }
          note={
            filter.kind === "all" ? "Les recharges et transactions apparaîtront ici." : undefined
          }
          emptyAction={
            canRecharge &&
            (filter.kind === "all" || filter.kind === "in") && (
              <button className="btn text" onClick={onRecharge}>
                <Plus size={16} /> Enregistrer une recharge
              </button>
            )
          }
        />
      </section>
    </div>
  );
}

function offsetDate(delta: number) {
  const d = new Date(today() + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function Trend({
  rows,
  replay,
  onDay,
}: {
  rows: Row[];
  replay: number;
  onDay: (date: string) => void;
}) {
  const [range, setRange] = useState("7");
  const [selection, setSelection] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const id = useId();
  const helpId = `${id}-help`;
  const n = Number(range),
    days = Array.from({ length: n }, (_, i) => offsetDate(i - n + 1));
  const perDay = new Map<string, number>();
  for (const r of rows)
    if (r.kind === "out") perDay.set(r.date, (perDay.get(r.date) ?? 0) + r.ml / 1000);
  const values = days.map((d) => perDay.get(d) ?? 0),
    peak = Math.max(...values);
  const tick = peak ? Math.max(1, Math.ceil(peak / 3)) : 250;
  const y = (value: number) => 105 - (value / (tick * 3)) * 100;
  const points = values.map((v, i) => `${(i * 600) / (n - 1)},${y(v)}`).join(" ");
  const index = hovered ?? selection ?? n - 1;
  const day = days[index];
  const pinned = selection === null ? null : days[selection];
  const markerStyle = {
    "--chart-x": `${(index * 100) / (n - 1)}%`,
    "--chart-y": `${(y(values[index]) * 100) / 106}%`,
  } as CSSProperties;
  return (
    <section className="surface chart">
      <div className="chart-top">
        <div className="panel-title">
          <div className="tint-icon blue">
            <LineChart size={19} />
          </div>
          <div>
            <h2>Évolution de la consommation</h2>
            <p>Volume consommé en litres</p>
          </div>
        </div>
        <Select
          aria-label="Période du graphique"
          value={range}
          onChange={(e) => {
            setRange(e.target.value);
            setSelection(null);
            setHovered(null);
          }}
        >
          <option value="7">7 derniers jours</option>
          <option value="30">30 derniers jours</option>
          <option value="90">90 derniers jours</option>
        </Select>
      </div>
      <div className="chart-body">
        <div className="chart-y">
          {[3, 2, 1, 0].map((i) => (
            <span key={i}>{fmt(i * tick)} L</span>
          ))}
        </div>
        <div className="chart-plot">
          <div className="chart-lines">
            <i />
            <i />
            <i />
            <i />
          </div>
          <svg
            key={range}
            viewBox="0 0 600 106"
            preserveAspectRatio="none"
            className="chart-data"
            aria-hidden="true"
          >
            <title>{`Consommation sur ${range} jours : ${litres(values.reduce((a, b) => a + b, 0))}`}</title>
            <defs>
              <linearGradient id={id} x2="0" y2="1">
                <stop stopColor="#1b56d7" stopOpacity=".2" />
                <stop offset="1" stopColor="#1b56d7" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {peak > 0 ? (
              <>
                <polygon points={`0,106 ${points} 600,106`} fill={`url(#${id})`} />
                <polyline
                  points={points}
                  fill="none"
                  stroke="#2a63dc"
                  strokeWidth="2.5"
                  vectorEffect="non-scaling-stroke"
                />
                {replay > 0 && (
                  <polyline
                    key={replay}
                    className="chart-refresh"
                    points={points}
                    fill="none"
                    stroke="#75aaff"
                    strokeWidth="4"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </>
            ) : (
              <path
                d="M0 105H600"
                stroke="#a6bbeb"
                strokeDasharray="5 5"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          <div className="chart-interaction" style={markerStyle}>
            {(hovered !== null || selection !== null) && (
              <div className="chart-marker" aria-hidden="true">
                <i />
              </div>
            )}
            <input
              type="range"
              min={0}
              max={n - 1}
              value={selection ?? n - 1}
              aria-label="Explorer les jours du graphique"
              aria-describedby={helpId}
              aria-valuetext={`${dateLabel(days[selection ?? n - 1])} : ${litres(values[selection ?? n - 1])}`}
              onChange={(e) => {
                setHovered(null);
                setSelection(Number(e.currentTarget.value));
              }}
              onPointerMove={(e) => {
                if (e.pointerType !== "mouse") return;
                const bounds = e.currentTarget.getBoundingClientRect();
                setHovered(
                  Math.round(
                    Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width)) * (n - 1),
                  ),
                );
              }}
              onPointerDown={() => setHovered(null)}
              onPointerLeave={() => setHovered(null)}
              onFocus={() => setSelection((prev) => prev ?? n - 1)}
            />
          </div>
          {!peak && hovered === null && selection === null && (
            <span className="chart-empty">
              <Fuel size={15} /> Aucune consommation sur la période
            </span>
          )}
          <div className="chart-x">
            {Array.from({ length: 7 }, (_, i) => days[Math.round((i * (n - 1)) / 6)]).map((d) => (
              <span key={d}>
                {d.slice(8)}/{d.slice(5, 7)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="chart-explore" id={helpId}>
        Survolez ou touchez la courbe pour explorer les jours.
      </p>
      <div className="chart-readout">
        <div className="chart-day" aria-live={hovered === null ? "polite" : "off"}>
          <span>{dateLabel(day)}</span>{" "}
          <strong>
            <RefreshValue replay={replay}>{litres(values[index])}</RefreshValue>
          </strong>
        </div>
        <button type="button" className="btn text" onClick={() => onDay(pinned ?? days[n - 1])}>
          Transactions du {dateLabel(pinned ?? days[n - 1]).slice(0, 5)} <ArrowRight size={14} />
        </button>
      </div>
    </section>
  );
}
