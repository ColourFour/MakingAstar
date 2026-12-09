// Deterministic answer-leak detector for CAIE 9709 tutor outputs.
// Scans tutor feedback against normalized final_answer + forbidden_tokens before
// the worked-solution (teach) or correct stage.

export interface LeakCheckResult {
  leaked: boolean;
  matched_tokens: string[];
}

/**
 * Normalize LaTeX and spacing into a canonical comparable math string.
 */
export function normalizeForLeakScan(input: string): string {
  let s = input.toLowerCase();
  // Normalize unicode math symbols
  s = s
    .replaceAll("−", "-")
    .replaceAll("–", "-")
    .replaceAll("—", "-")
    .replaceAll("×", "*")
    .replaceAll("·", "*")
    .replaceAll("÷", "/")
    .replaceAll("∶", ":")
    .replaceAll("±", "+-");

  // Convert \frac{a}{b} or \dfrac{a}{b} -> (a)/(b) and a/b forms
  s = s.replace(/\\d?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, "$1/$2");

  // Strip common LaTeX wrappers that do not change mathematical identity
  s = s
    .replace(/\\left|\\right|\\,|\\;|\\!|\\quad|\\qquad|\\text\{([^}]*)\}/g, "$1")
    .replaceAll("$$", "")
    .replaceAll("$", "")
    .replaceAll("\\(", "")
    .replaceAll("\\)", "")
    .replaceAll("\\[", "")
    .replaceAll("\\]", "")
    .replaceAll("{", "")
    .replaceAll("}", "");

  // Collapse whitespace
  s = s.replace(/\s+/g, "");
  return s;
}

/**
 * Expand a single forbidden token into normalized variants (e.g. fractions <-> decimals,
 * ratio spacing, stripped variable prefix like "p=9/2" -> "9/2" when long enough).
 */
function expandTokenVariants(token: string): string[] {
  const variants = new Set<string>();
  const norm = normalizeForLeakScan(token);
  if (norm.length >= 2) {
    variants.add(norm);
  }

  // If token contains a simple rational a/b, also add decimal expansion (e.g. 9/2 -> 4.5)
  const fracMatch = norm.match(/^([a-z]=)?(-?\d+)\/(\d+)$/);
  if (fracMatch) {
    const prefix = fracMatch[1] ?? "";
    const num = Number(fracMatch[2]);
    const den = Number(fracMatch[3]);
    if (den !== 0 && Number.isFinite(num / den)) {
      const dec = num / den;
      const decStr = Number.isInteger(dec) ? String(dec) : String(Number(dec.toFixed(4)));
      if (decStr.length >= 3) {
        variants.add(`${prefix}${decStr}`);
      }
    }
  }

  // If token is a comma-separated list (e.g. "p = 9/2, q = 3"), check each clause too
  if (token.includes(",")) {
    for (const piece of token.split(",")) {
      const pieceNorm = normalizeForLeakScan(piece);
      if (pieceNorm.length >= 3) {
        variants.add(pieceNorm);
      }
    }
  }

  return [...variants];
}

function isTokenSafeLength(normToken: string): boolean {
  // Ignore ultra-short 1-char tokens like "3" or "x" to avoid false positives;
  // require >= 2 chars AND at least one digit/operator/ratio/equals sign.
  if (normToken.length < 2) return false;
  if (normToken.length === 2 && /^[a-z]{2}$/.test(normToken)) return false;
  return /[0-9=/:^+\-*]/.test(normToken);
}

/**
 * Scan candidate tutor text for leaks of final_answer or any forbidden_tokens.
 */
export function detectAnswerLeak(
  candidateText: string,
  finalAnswer: string,
  forbiddenTokens: string[],
): LeakCheckResult {
  const normText = normalizeForLeakScan(candidateText);
  if (!normText) return { leaked: false, matched_tokens: [] };

  const rawTokens = [finalAnswer, ...(Array.isArray(forbiddenTokens) ? forbiddenTokens : [])]
    .filter((t) => typeof t === "string" && t.trim().length > 0);

  const matched: string[] = [];

  for (const rawTok of rawTokens) {
    for (const variant of expandTokenVariants(rawTok)) {
      if (!isTokenSafeLength(variant)) continue;
      if (normText.includes(variant)) {
        matched.push(rawTok);
        break;
      }
    }
  }

  return {
    leaked: matched.length > 0,
    matched_tokens: matched,
  };
}
