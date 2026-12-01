import { formatCurrency, type CurrencyCode } from "./currency.ts";

export interface ShareableShoppingItem {
  name: string;
  quantity: number;
}

export type GroupedShareItems = Record<
  string,
  { icon: string; items: ShareableShoppingItem[] }
>;

export interface FormatShoppingListParams {
  activeItems: ShareableShoppingItem[];
  completedItems: ShareableShoppingItem[];
  groupedActiveItems: GroupedShareItems;
  currency: CurrencyCode;
  estimatedTotalCents: number;
}

function formatQuantitySuffix(quantity: number): string {
  return quantity > 1 ? ` (${quantity}x)` : "";
}

/**
 * Formats the shopping list into clean plain-text Unicode lines suitable for
 * Signal and other messaging apps (without Markdown asterisks or tildes).
 */
export function formatShoppingListForShare({
  activeItems,
  completedItems,
  groupedActiveItems,
  currency,
  estimatedTotalCents,
}: FormatShoppingListParams): string {
  if (activeItems.length === 0 && completedItems.length === 0) {
    return "";
  }

  const sections: string[] = [];

  if (activeItems.length > 0) {
    const countLabel = `${activeItems.length} item${activeItems.length === 1 ? "" : "s"}`;
    const estimateLabel =
      estimatedTotalCents > 0
        ? ` • est. ${formatCurrency(estimatedTotalCents, currency)}`
        : "";
    sections.push(`🛒 Shopping List (${countLabel}${estimateLabel})`);

    for (const [categoryName, group] of Object.entries(groupedActiveItems)) {
      if (group.items.length === 0) continue;
      const heading = `${group.icon ? `${group.icon} ` : ""}${categoryName}`;
      const lines = group.items.map(
        (item) => `☐ ${item.name}${formatQuantitySuffix(item.quantity)}`
      );
      sections.push([heading, ...lines].join("\n"));
    }
  } else {
    sections.push("🛒 Shopping List (all checked off)");
  }

  if (completedItems.length > 0) {
    const completedLines = completedItems.map(
      (item) => `☑ ${item.name}${formatQuantitySuffix(item.quantity)}`
    );
    sections.push(["Checked off:", ...completedLines].join("\n"));
  }

  return sections.join("\n\n");
}

/**
 * Copies text to the clipboard, falling back to a hidden textarea when
 * navigator.clipboard is unavailable (e.g., over non-HTTPS homelab LAN).
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback below.
    }
  }

  if (typeof document === "undefined" || !document.body) {
    return false;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";

  document.body.appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}
