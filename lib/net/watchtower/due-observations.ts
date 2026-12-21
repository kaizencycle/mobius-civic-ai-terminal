/**
 * Phase I due observation registry — consumed by swarm cron only (no new schedules).
 */

export type WatchtowerDueObservation = {
  id: string;
  agentSlug: 'ATLAS' | 'ZEUS' | 'HERMES' | 'ECHO';
  url: string;
  subject: string;
};

/** Registered public sources only; expand via reviewed policy change. */
export const WATCHTOWER_DUE_OBSERVATIONS: readonly WatchtowerDueObservation[] = [
  {
    id: 'atlas-usgs-2.5-day',
    agentSlug: 'ATLAS',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    subject: 'USGS M2.5+ earthquakes — 2.5 day summary feed',
  },
] as const;