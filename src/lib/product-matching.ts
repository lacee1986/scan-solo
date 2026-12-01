/**
 * Normalizes text for product name comparison by separating digits and units,
 * lowercasing, stripping special punctuation, and collapsing whitespace.
 */
export function normalizeProductName(text: string): string {
  if (!text) return "";
  return text
    .replace(/(\d+)([a-zA-Z]+)/g, "$1 $2")
    .replace(/([a-zA-Z]+)(\d+)/g, "$1 $2")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strips common receipt prefixes such as line counters ("1 ", "2x ")
 * and store SKU numbers (e.g. "745910 " at Aldi/Lidl).
 */
export function cleanReceiptText(text: string): string {
  if (!text) return "";
  let s = text.trim();
  // Strip leading count/quantity prefix (e.g. "1 ", "2 x ", "1x ")
  s = s.replace(/^\d+\s*x?\s*/i, "");
  // Strip store SKU numbers (typically 4-8 digits at start of line)
  s = s.replace(/^\d{4,8}\s+/, "");
  return s.trim();
}

/**
 * Extracts distinct numeric tokens (integers or decimals) from a string,
 * used to verify that sizes/quantities/percentages (e.g. 400g vs 800g, 5% vs 3%)
 * match between product names.
 */
export function extractNumericTokens(text: string): string[] {
  const norm = normalizeProductName(text);
  const matches = norm.match(/\b\d+(?:\.\d+)?\b/g);
  return matches ? matches.sort() : [];
}

/**
 * Calculates Levenshtein edit distance between two strings with O(min(M, N)) memory.
 */
export function levenshteinDistance(s1: string, s2: string): number {
  if (s1 === s2) return 0;
  if (s1.length === 0) return s2.length;
  if (s2.length === 0) return s1.length;

  let rowPrev = new Array(s2.length + 1);
  let rowCurr = new Array(s2.length + 1);

  for (let j = 0; j <= s2.length; j++) {
    rowPrev[j] = j;
  }

  for (let i = 1; i <= s1.length; i++) {
    rowCurr[0] = i;
    const char1 = s1.charCodeAt(i - 1);

    for (let j = 1; j <= s2.length; j++) {
      const cost = char1 === s2.charCodeAt(j - 1) ? 0 : 1;
      rowCurr[j] = Math.min(
        rowCurr[j - 1] + 1, // insertion
        rowPrev[j] + 1, // deletion
        rowPrev[j - 1] + cost // substitution
      );
    }

    const tmp = rowPrev;
    rowPrev = rowCurr;
    rowCurr = tmp;
  }

  return rowPrev[s2.length];
}

/**
 * Calculates similarity between two product names (0.0 to 1.0).
 * Enforces exact number/size matching when both names contain numbers.
 * Uses maximum of character Levenshtein and token-sort Levenshtein.
 */
export function calculateProductSimilarity(nameA: string, nameB: string): number {
  const nA = normalizeProductName(nameA);
  const nB = normalizeProductName(nameB);

  if (!nA || !nB) return 0.0;
  if (nA === nB) return 1.0;

  const lenA = nA.length;
  const lenB = nB.length;
  const maxLen = Math.max(lenA, lenB);

  // If length difference alone exceeds 10%, similarity cannot reach 90%
  if (Math.abs(lenA - lenB) / maxLen > 0.1) {
    return 0.0;
  }

  // If numbers exist in both names (e.g. weights, counts, fat %), they MUST match.
  const numsA = extractNumericTokens(nA);
  const numsB = extractNumericTokens(nB);
  if (numsA.length > 0 && numsB.length > 0) {
    if (numsA.length !== numsB.length || numsA.some((val, idx) => val !== numsB[idx])) {
      return 0.0;
    }
  }

  const charDist = levenshteinDistance(nA, nB);
  const charSim = 1.0 - charDist / maxLen;
  if (charSim >= 0.9) {
    return charSim;
  }

  // Token sort similarity (handles minor word order variations like "Croissant Chocolate" vs "Chocolate Croissant")
  const tokensA = nA.split(" ").sort().join(" ");
  const tokensB = nB.split(" ").sort().join(" ");
  const maxTokenLen = Math.max(tokensA.length, tokensB.length);
  const tokenDist = levenshteinDistance(tokensA, tokensB);
  const tokenSim = 1.0 - tokenDist / maxTokenLen;

  return Math.max(charSim, tokenSim);
}

/**
 * Validates whether a candidate product canonical name strictly matches
 * a receipt item (exact match or >= 90% similarity).
 * Checks both Gemini's suggested canonical name and the cleaned raw receipt text.
 */
export function isStrictProductMatch(
  candidateCanonicalName: string,
  rawText: string,
  suggestedCanonicalName?: string | null,
  threshold = 0.9
): boolean {
  if (!candidateCanonicalName) return false;

  // 1. Check against suggested canonical name if available
  if (suggestedCanonicalName && suggestedCanonicalName.trim()) {
    const simSuggested = calculateProductSimilarity(candidateCanonicalName, suggestedCanonicalName.trim());
    if (simSuggested >= threshold) {
      return true;
    }
  }

  // 2. Check against rawText and cleaned rawText
  const simRaw = calculateProductSimilarity(candidateCanonicalName, rawText);
  if (simRaw >= threshold) {
    return true;
  }

  const cleaned = cleanReceiptText(rawText);
  if (cleaned && cleaned !== rawText) {
    const simCleaned = calculateProductSimilarity(candidateCanonicalName, cleaned);
    if (simCleaned >= threshold) {
      return true;
    }
  }

  return false;
}
