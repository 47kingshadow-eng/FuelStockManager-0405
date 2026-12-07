export const permissionGroups = {
  Recharges: {
    "in.view": "Consulter les recharges",
    "in.create": "Créer une recharge",
    "in.edit": "Modifier une recharge",
    "in.delete": "Supprimer une recharge",
    "in.approve": "Valider une recharge",
  },
  Consommations: {
    "out.view": "Consulter les consommations",
    "out.create": "Enregistrer une consommation",
    "out.edit": "Modifier une consommation",
    "out.delete": "Supprimer une consommation",
    "out.approve": "Valider une consommation",
    "out.import": "Importer depuis Excel",
  },
  Paramètres: {
    "settings.view": "Consulter les paramètres",
    "settings.general": "Modifier les paramètres généraux",
    "settings.price": "Modifier le prix au litre",
    "settings.threshold": "Modifier les seuils d’alerte",
  },
  "Consultation et exports": {
    "stock.view": "Consulter le tableau de bord et le stock",
    "history.view": "Consulter l’historique",
    "reports.view": "Consulter les rapports",
    "export.excel": "Exporter vers Excel",
    "export.pdf": "Exporter en PDF",
    "recharge.request": "Préparer une demande de recharge",
    "assistant.use": "Utiliser l’assistant",
  },
  "Reçus de station": {
    "receipts.view": "Consulter les reçus",
    "receipts.manage": "Importer et supprimer les reçus",
  },
  Administration: {
    "users.manage": "Gérer les utilisateurs",
    "permissions.manage": "Gérer les autorisations",
    "audit.view": "Consulter le journal d’audit",
  },
} as const;
type Group = (typeof permissionGroups)[keyof typeof permissionGroups];
type Keys<T> = T extends unknown ? keyof T : never;
export type Permission = Keys<Group>;
export const permissionLabels = Object.assign({}, ...Object.values(permissionGroups)) as Record<
  Permission,
  string
>;
export const permissionKeys = Object.keys(permissionLabels) as Permission[];
const common: Permission[] = [
  "out.view",
  "stock.view",
  "history.view",
  "reports.view",
  "export.excel",
  "export.pdf",
  "receipts.view",
  "assistant.use",
];
export function roleTemplate(role: string): Permission[] {
  switch (role) {
    case "admin":
      return [...permissionKeys];
    case "operator":
      return [...common, "out.create", "recharge.request"];
    case "recharge":
      return [...common, "in.view", "in.create"];
    default:
      return [...common, "in.view"];
  }
}
export const primaryEmail = "admin@fuel-stock.invalid";
export const effectivePermissions = (account: {
  role: string;
  email: string;
  permissions: Permission[] | null;
}) =>
  permissionKeys.filter(
    (key) =>
      (key === "permissions.manage" && account.email === primaryEmail) ||
      (account.permissions ?? roleTemplate(account.role)).includes(key),
  );
export const settingsPermissions = [
  "settings.view",
  "settings.general",
  "settings.price",
  "settings.threshold",
] as const;
export const movementPagePermissions = (kind: "in" | "out"): Permission[] => [
  `${kind}.view`,
  `${kind}.create`,
  `${kind}.edit`,
  `${kind}.delete`,
  `${kind}.approve`,
  ...(kind === "out" ? ["out.import" as const] : []),
];
