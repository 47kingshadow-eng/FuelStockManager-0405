export const RECEIPT_MAX_OPERATIONS = 100;
export const RECEIPT_MAX_BYTES = 12 * 1024 * 1024;
export const RECEIPT_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export type ReceiptMime = (typeof RECEIPT_TYPES)[number];
