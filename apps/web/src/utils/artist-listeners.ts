/**
 * Formats verbose artist listener / subscriber counters into a compact number-unit label
 * (e.g. "2,6 M usuarios mensuales" -> "2,6 M", "7553 fans" -> "7553") suitable for
 * pairing alongside a headphones icon across tight and wide layouts without truncation.
 */
export function formatCompactArtistListeners(rawText?: string | null): string | null {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) return null;
  const cleaned = trimmed
    .replace(
      /(?:\s+(?:usuarios\s+mensuales|oyentes\s+mensuales|monthly\s+listeners|monthly\s+audience|suscriptores|subscribers|oyentes|listeners|fans|seguidores|followers))+$/i,
      ''
    )
    .trim();
  if (!cleaned || !/\d/.test(cleaned)) return null;
  return cleaned;
}
