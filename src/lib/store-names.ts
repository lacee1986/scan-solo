/**
 * Normalizes and properly capitalizes supermarket / store names.
 * Ensures stores like "LIDL" -> "Lidl", "ALDI" -> "Aldi", "TESCO" -> "Tesco", etc.
 */
export function formatStoreName(name: string | null | undefined): string {
  if (!name) return "";
  const trimmed = name.trim();
  if (!trimmed) return "";

  const lower = trimmed.toLowerCase();

  // Common store canonical names
  if (lower === "lidl") return "Lidl";
  if (lower === "aldi") return "Aldi";
  if (lower === "tesco") return "Tesco";
  if (lower === "spar") return "Spar";
  if (lower === "dunnes" || lower === "dunnes stores") return "Dunnes Stores";
  if (lower === "supervalu" || lower === "super valu") return "SuperValu";
  if (lower === "marks & spencer" || lower === "m&s") return "M&S";
  if (lower === "waitrose") return "Waitrose";
  if (lower === "sainsbury" || lower === "sainsbury's" || lower === "sainsburys") return "Sainsbury's";
  if (lower === "asda") return "Asda";
  if (lower === "penny" || lower === "penny market") return "Penny";
  if (lower === "auchan") return "Auchan";
  if (lower === "coop") return "Coop";
  if (lower === "cba") return "CBA";

  // General Title Case for ALL-CAPS or all-lowercase store names
  if (trimmed === trimmed.toUpperCase() || trimmed === trimmed.toLowerCase()) {
    return trimmed
      .split(/\s+/)
      .map((word) => {
        if (!word) return "";
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(" ");
  }

  return trimmed;
}
