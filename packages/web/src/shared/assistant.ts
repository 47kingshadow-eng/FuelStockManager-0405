export const assistantShortcuts = {
  stock: { label: "Stock disponible", question: "Quel est le stock disponible ?" },
  transactions: { label: "Sorties du mois", question: "Quelles sont les sorties de ce mois ?" },
  receipts: { label: "Reçus de station", question: "Où consulter les reçus de station ?" },
} as const;
export const assistantQuestionLimit = 800;
export const assistantAnswerLimit = 3500;
export const assistantHistoryLimit = 8;
