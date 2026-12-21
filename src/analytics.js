// Sends events to Google Tag Manager's dataLayer. GTM forwards them to GA4.
// Every push lists all param keys (unused ones undefined) so values from an
// earlier event don't leak into later ones through GTM's merged data model.
const PARAMS = ['count', 'source', 'tab', 'goal_target', 'goal_days', 'daily_goal', 'mode', 'duration_sec', 'saved'];

export function track(event, params = {}) {
  const payload = { event };
  for (const key of PARAMS) payload[key] = params[key];
  (window.dataLayer = window.dataLayer || []).push(payload);
}
