// Discoveries, remembered in this browser.
import { DESTINATIONS, ALL_TRIPS, TOTAL_SCANS } from './destinations.js';
import { FINALE } from './finale.js';
import { DEMO } from './edition.js';

const KEY = 'grand-tour-progress-v1';
const RANKS = [[0, 'Passenger'], [4, 'Stargazer'], [12, 'Navigator'], [24, 'Explorer'], [40, 'Pathfinder'], ...(DEMO ? [] : [[TOTAL_SCANS, 'Grand Tourist']])]; // the demo cannot earn the last one

function load() { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } }
const data = { scans: {}, visited: {}, landed: {}, shelf: {}, pairs: {}, captions: true, music: true, ...load() };
function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private browsing: play on without saving */ } }

export const progress = {
  total: TOTAL_SCANS,
  get found() { return DESTINATIONS.reduce((n, d) => n + this.countFor(d), 0); },
  countFor: (d) => d.scans.filter((s) => data.scans[`${d.id}-${s.id}`]).length,
  has: (d, s) => !!data.scans[`${d.id}-${s.id}`],
  visited: (d) => !!data.visited[d.id],
  visit(d) { data.visited[d.id] = 1; save(); },
  /** Has this trip, down to a surface or into a black hole, been made? */
  been: (t) => !!data.landed[t.key],
  go(t) { data.landed[t.key] = 1; save(); },
  get landings() { return ALL_TRIPS.filter((t) => t.landing && data.landed[t.key]).length; },
  /** The next trip to suggest from here: one not made yet, or else the first. */
  next(d) { return d.trips.find((t) => !data.landed[t.key]) ?? d.trips[0]; },
  /** Everything is found, and the finale has not been seen yet. */
  get finished() { return !!FINALE && this.found === TOTAL_SCANS && !this.been(FINALE); },
  /** Souvenirs brought back since you were last aboard. Asking puts them on the shelf. */
  unpack() { const fresh = [...ALL_TRIPS, ...(FINALE ? [FINALE] : [])].filter((t) => data.landed[t.key] && !data.shelf[t.key]); for (const t of fresh) data.shelf[t.key] = 1; if (fresh.length) save(); return fresh; },
  /** Pairs of worlds compared in the size room. */
  compared: (p) => !!data.pairs[p.id],
  get pairs() { return Object.keys(data.pairs).length; },
  compare(p) { data.pairs[p.id] = 1; save(); },
  /** Records a scan. Returns the new rank if this one earned a promotion. */
  scan(d, s) { const before = this.rank; data.scans[`${d.id}-${s.id}`] = 1; save(); return this.rank !== before ? this.rank : null; },
  get rank() { const f = this.found; return RANKS.filter(([n]) => f >= n).pop()[1]; },
  get captions() { return data.captions; }, set captions(v) { data.captions = v; save(); },
  get music() { return data.music; }, set music(v) { data.music = v; save(); },
};
