export const CEMENT_REASON = "Livraison ciment";
export const MOTIFS = [
  CEMENT_REASON,
  "Granite",
  "Pouzzolane",
  "Opération spéciale",
  "Pose de plaque",
  "Transbordement",
  "Maintenance",
  "Mission",
  "Autre",
] as const;
export const REFERENCE_PREFIX = {
  Granite: "GRA",
  Pouzzolane: "POU",
  "Opération spéciale": "OPS",
  "Pose de plaque": "POS",
  Transbordement: "TRA",
  Maintenance: "MAI",
  Mission: "MIS",
  Autre: "AUT",
} as const satisfies Record<Exclude<(typeof MOTIFS)[number], typeof CEMENT_REASON>, string>;
export const DEFAULTS = { price: 715, threshold: 5000, recipient: "" };
export const CARD_ID = "carte-principale";
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const ROLES = ["admin", "operator", "recharge", "reader"] as const;
export type Role = (typeof ROLES)[number];
export const RECHARGES_PATH = "/recharges";
export const NEW_RECHARGE_PATH = `${RECHARGES_PATH}/nouvelle`;
