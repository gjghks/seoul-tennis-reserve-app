// biome-ignore lint: control chars in regex are intentional for sanitization
const CONTROL_CHAR_REGEX = new RegExp('[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', 'g');

export function sanitizeText(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  return input.replace(CONTROL_CHAR_REGEX, '').normalize('NFC').trim();
}

/** 이모지도 한 글자로 센다. DB(char_length)가 세는 방식과 같다. */
export function charCount(text: string): number {
  return Array.from(text).length;
}

export function validateTextLength(
  text: string,
  min: number,
  max: number
): boolean {
  return charCount(text) >= min && text.length <= max;
}

export function validateDateRange(
  from: string | null,
  to: string | null,
  maxRangeDays = 730
): { from?: string; to?: string } | null {
  const result: { from?: string; to?: string } = {};

  if (from) {
    const d = Date.parse(from);
    if (Number.isNaN(d)) return null;
    result.from = from;
  }

  if (to) {
    const d = Date.parse(to);
    if (Number.isNaN(d)) return null;
    result.to = to;
  }

  if (result.from && result.to) {
    const diff = Date.parse(result.to) - Date.parse(result.from);
    if (diff < 0) return null;
    if (diff > maxRangeDays * 24 * 60 * 60 * 1000) return null;
  }

  return result;
}
