export const RECEIPT_STATUS = {
  processing: "processing",
  needsReview: "needs_review",
  confirmed: "confirmed",
  failed: "failed",
} as const;

export type ReceiptStatus = (typeof RECEIPT_STATUS)[keyof typeof RECEIPT_STATUS];

export interface ReceiptStatusPresentation {
  label: string;
  className: string;
}

export function describeReceiptStatus(status: string): ReceiptStatusPresentation {
  switch (status) {
    case RECEIPT_STATUS.needsReview:
      return { label: "Review needed", className: "text-gold font-medium" };
    case RECEIPT_STATUS.confirmed:
      return { label: "Confirmed", className: "text-grass-green font-medium" };
    case RECEIPT_STATUS.failed:
      return { label: "Scan failed", className: "text-alert-red font-medium" };
    default:
      return { label: "Processing", className: "text-link-blue font-medium" };
  }
}
