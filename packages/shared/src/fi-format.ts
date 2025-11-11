/**
 * Finnish format helpers for amounts and dates
 */

/**
 * Normalize Finnish amount string to number
 * Examples:
 *   "1 234,56" -> 1234.56
 *   "1 234,56+" -> 1234.56
 *   "1 234,56-" -> -1234.56
 *   "20,00" -> 20.0
 */
export function normalizeAmountFi(amountStr: string): number {
  // Remove spaces, NBSP (\u00A0), and trim
  let cleaned = amountStr.replace(/[\s\u00A0]/g, '').trim();

  // Extract sign at the end
  const signMatch = cleaned.match(/^(.+?)([+-])?$/);
  if (!signMatch) {
    throw new Error(`Invalid amount format: ${amountStr}`);
  }

  const [, amountPart, sign] = signMatch;

  // Replace comma with dot
  const normalized = amountPart.replace(',', '.');

  // Parse as float
  const value = parseFloat(normalized);
  if (isNaN(value)) {
    throw new Error(`Cannot parse amount: ${amountStr}`);
  }

  // Apply sign
  return sign === '-' ? -value : value;
}

/**
 * Convert compact ddmm date + year from period end to ISO date
 * @param ddmm - Compact date string like "0306" (3rd June)
 * @param periodEndYear - Year from period end (e.g., "2023-06-30" -> 2023)
 * @returns ISO date string (yyyy-mm-dd)
 */
export function dateFromDdmm(ddmm: string, periodEndYear: number): string {
  if (ddmm.length !== 4) {
    throw new Error(`Invalid ddmm format: ${ddmm}`);
  }

  const day = parseInt(ddmm.slice(0, 2), 10);
  const month = parseInt(ddmm.slice(2, 4), 10);

  if (day < 1 || day > 31 || month < 1 || month > 12) {
    throw new Error(`Invalid date values: day=${day}, month=${month}`);
  }

  // Format as ISO date
  const monthStr = month.toString().padStart(2, '0');
  const dayStr = day.toString().padStart(2, '0');

  return `${periodEndYear}-${monthStr}-${dayStr}`;
}

/**
 * Parse period from S-Pankki header format
 * Format: "dd.mm.yyyy - dd.mm.yyyy"
 * @param periodStr - Period string from PDF header
 * @returns Period object with ISO dates
 */
export function parsePeriod(periodStr: string): { start: string; end: string } | null {
  const regex = /(\d{1,2})\.(\d{1,2})\.(\d{4})\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/;
  const match = periodStr.match(regex);

  if (!match) {
    return null;
  }

  const [, d1, m1, y1, d2, m2, y2] = match;

  const formatDate = (day: string, month: string, year: string): string => {
    const d = day.padStart(2, '0');
    const m = month.padStart(2, '0');
    return `${year}-${m}-${d}`;
  };

  return {
    start: formatDate(d1, m1, y1),
    end: formatDate(d2, m2, y2),
  };
}

