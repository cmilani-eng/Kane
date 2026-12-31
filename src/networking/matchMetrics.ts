/**
 * Structured multiplayer diagnostics for playtests. Console-only for now — same
 * `[KANE]` style as other networking helpers, so DevTools filters stay simple.
 */

export type MatchMetricEvent =
  | 'transport'
  | 'rtt'
  | 'delay'
  | 'stall'
  | 'failover'
  | 'abandon'
  | 'rejoin'
  | 'desync'
  | 'summary';

export function logMatchMetric(
  event: MatchMetricEvent,
  fields: Record<string, string | number | boolean | null | undefined>,
): void {
  const parts: string[] = [`[KANE] mp ${event}`];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    parts.push(`${key}=${value === null ? 'null' : String(value)}`);
  }
  // info so playtest logs are visible without elevating to warn
  console.info(parts.join(' '));
}
