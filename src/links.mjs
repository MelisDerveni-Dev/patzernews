// How a link-check result is judged. See scripts/check-links.mjs for why.
export const BLOCKED = new Set([401, 403, 429]);
export const classify = (s) => (typeof s === 'number' && s < 400 ? 'ok' : BLOCKED.has(s) ? 'blocked' : 'broken');
