// The same tour on an ordinary screen: page interface, mouse, touch and keys.
import { THREE } from './gl.js';
import { DESTINATIONS, PLACES, GROUPS } from './destinations.js';
import { ROOM } from './sizes.js';
import { LOCKED_TRIPS, FULL_GAME } from './edition.js';
import { progress } from './progress.js';
import { voiceState, fx } from './audio.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

/** A padlock drawn in the text's color. */
const padlock = () => { const t = document.createElement('template'); t.innerHTML = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 11V7.5a4.5 4.5 0 019 0V11" fill="none" stroke="currentColor" stroke-width="2.4"/><rect x="4.5" y="10.5" width="15" height="11" rx="2.5"/></svg>'; return t.content.firstChild; };

export function createFlat(app, canvas, markers) {
  // ── star map ──
  const tiles = new Map();
  for (const g of GROUPS) {
    const grid = el('div', { className: 'tiles' });
    for (const d of PLACES.filter((x) => x.group === g.id)) {
      const dots = el('span', { className: 'dots' });
      const b = el('button', { type: 'button', id: `go-${d.id}`, className: 'tile' }, el('img', { src: `assets/thumbs/${d.id}.jpg`, alt: '', loading: 'lazy' }), el('b', { textContent: d.name }), dots);
      b.style.setProperty('--c', d.color); b.onclick = () => { fx.press(); app.go(d.id); }; grid.append(b); tiles.set(d.id, { b, dots });
      if (d.locked) { b.classList.add('shut'); b.append(padlock()); dots.textContent = 'In the full game'; b.setAttribute('aria-label', `${d.name}, in the full game`); }
    }
    $('groups').append(el('section', {}, el('h3', { textContent: g.title }), grid));
  }
  const bind = (id, f) => { $(id).onclick = () => { fx.press(); f(); }; };
  bind('b-map', () => app.toggleMap()); bind('b-land', () => app.land()); bind('b-throw', () => app.throwOne()); bind('b-ship', () => app.board()); bind('b-sizes', () => app.sizes()); if (ROOM.locked) { $('b-sizes').classList.add('shut'); $('b-sizes').firstElementChild.replaceWith(padlock()); } bind('b-close', () => app.toggleMap(false)); bind('b-prev', () => app.step(-1)); bind('b-next', () => app.step(1)); bind('b-play', () => app.playPause());
  bind('b-cc', () => app.toggleCaptions()); bind('b-music', () => app.toggleMusic()); bind('b-exit', () => app.leave()); bind('b-facts', () => { document.body.classList.toggle('facts-open'); });

  let shownDest = null;
  function refresh() {
    const d = app.dest; if (!d) return;
    document.body.classList.toggle('busy', app.busy); document.body.classList.toggle('aboard', app.aboard); document.body.classList.toggle('landed', app.landed); document.body.classList.toggle('sizes', !!d.pairs); document.body.classList.toggle('staged', !!app.built?.things?.staged); document.body.classList.toggle('grounded', !!app.dest.landing); document.body.classList.toggle('skyworld', !!app.dest.scene?.world); document.body.classList.toggle('ship-right', app.dest.scene?.ship?.[0] > 0); $('map').hidden = !app.mapOpen; $('b-ship').hidden = app.landed && !app.base; // from the finale there is only one way back
    if (shownDest !== d.id) {
      shownDest = d.id; document.documentElement.style.setProperty('--accent', d.color); $('name').textContent = d.name; $('kind').textContent = d.kind; $('b-land').hidden = !app.landed && !d.trips?.length; $('land-label').textContent = app.landed ? d.back : d.trips?.[0]?.button ?? '';
      document.querySelectorAll('.trip').forEach((b) => b.remove()); if (!app.landed) $('b-land').after(...(d.trips ?? []).slice(1).map((t) => { const b = el('button', { type: 'button', id: `trip-${t.id}`, className: 'trip' }, $('b-land').firstElementChild.cloneNode(true), el('span', { textContent: t.button })); b.onclick = () => { fx.press(); app.land(t); }; return b; }));
      if (!app.landed) $('b-ship').before(...(LOCKED_TRIPS[d.id] ?? []).map((s) => { const b = el('button', { type: 'button', className: 'trip shut' }, padlock(), el('span', { textContent: s })); b.onclick = () => { fx.press(); app.locked(`${s} in the full game`); }; return b; }));
      $('stats').replaceChildren(...d.stats.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));
      $('finds').replaceChildren(...(d.pairs ?? d.scans).map((s) => { const b = el('button', { type: 'button', id: `${d.pairs ? 'pair' : 'scan'}-${s.id}` }, el('i'), el('span', { textContent: s.name })); b.onclick = () => (d.pairs ? app.built?.things.show(s.id) : app.scan(s.id)); return b; }));
    }
    const things = app.busy ? null : app.built?.things; $('b-throw').hidden = !things?.verb; $('throw-label').textContent = things?.verb ?? '';
    (d.pairs ?? d.scans).forEach((s, i) => { const b = $('finds').children[i]; b.classList.toggle('done', d.pairs ? progress.compared(s) : progress.has(d, s)); b.classList.toggle('on', app.active === s.id); });
    const line = progress.captions && app.line ? app.line : app.line ? null : app.hint;
    $('caption').textContent = line ?? ''; $('caption').classList.toggle('hint', !app.line);
    $('rank').textContent = d.pairs ? `Side by side, ${progress.pairs} of ${d.pairs.length} compared` : `${progress.rank}, ${progress.found} of ${progress.total} discoveries`;
    const v = voiceState(); $('b-play').dataset.state = v === 'playing' ? 'pause' : 'play'; $('b-play').setAttribute('aria-label', v === 'playing' ? 'Pause narration' : v === 'paused' ? 'Resume narration' : 'Replay narration');
    $('b-cc').setAttribute('aria-pressed', progress.captions); $('b-music').setAttribute('aria-pressed', progress.music);
    for (const x of DESTINATIONS) { const t = tiles.get(x.id), n = progress.countFor(x), done = x.trips.filter(progress.been); t.b.classList.toggle('here', x === app.base); t.dots.replaceChildren(...x.scans.map((_, i) => el('i', { className: i < n ? 'f' : '' })), ...done.map(() => el('span', { className: 'flag' }))); t.b.setAttribute('aria-label', `${x.name}, ${n} of ${x.scans.length} found${done.length ? `, ${done.length === 1 && done[0].landing ? 'landed' : `${done.length} of ${x.trips.length} trips made`}` : ''}`); }
  }

  let toastTimer; function toast(line) { $('toast').textContent = line; $('toast').classList.add('show'); requestAnimationFrame(() => { $('toast').style.top = innerWidth < 1180 ? `${document.querySelector('header').getBoundingClientRect().bottom + 14}px` : ''; }); // where there is little room, below the name and the buttons
    clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4500); }

  let noteTimer; const note = (title, sub, seconds = 6) => { $('note').hidden = false; if ($('note').dataset.is !== title + sub) { $('note').dataset.is = title + sub; $('note').replaceChildren(el('b', { textContent: title }), el('span', { textContent: sub ?? '' })); } clearTimeout(noteTimer); noteTimer = setTimeout(hush, seconds * 1000); }, hush = () => { $('note').hidden = true; };

  // ── in the demo: what the full game has ──
  const card = el('div', { id: 'offer', hidden: true }); card.setAttribute('role', 'alertdialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-labelledby', 'offer-title'); let back = null; const shutCard = () => { card.hidden = true; back?.focus?.(); };
  function offer(title, sub, shut = true) {
    const ok = el('button', { type: 'button', className: `big${FULL_GAME ? ' ghost' : ''}`, textContent: FULL_GAME ? 'Keep exploring' : 'OK', onclick: () => { fx.press(); shutCard(); } }), get = FULL_GAME && el('a', { className: 'big', href: FULL_GAME, target: '_blank', rel: 'noopener', textContent: 'Get the full game' });
    card.replaceChildren(el('div', {}, ...(shut ? [padlock()] : []), el('h2', { id: 'offer-title', textContent: title }), el('p', { textContent: `The full game has ${sub}.` }), el('div', { className: 'row' }, ...(get ? [get] : []), ok))); if (!card.isConnected) document.body.append(card); if (card.hidden) back = document.activeElement; card.hidden = false; ok.focus();
  }
  // The tap that opened the card also ends in a click, which lands on the card. Only a press that began here counts; keys have no press.
  let pressed = null; card.addEventListener('pointerdown', (e) => { pressed = e.target; }); card.addEventListener('click', (e) => { const from = pressed; pressed = null; if (e.detail && !from) { e.stopPropagation(); e.preventDefault(); } else if (e.target === card && from === card) shutCard(); }, true);

  // ── pointer ──
  const touches = new Map(), caster = new THREE.Raycaster(), v = new THREE.Vector2(); let moved = 0, pinch = 0;
  const pick = (o, d, t) => { if (app.busy) return null; const b = app.built; return b?.things?.pick(o, d, t) ?? (b?.holo ? b.holo.pick(o, d, t) : markers.pick(o, d, t)); };
  const under = (e, slack) => { const r = canvas.getBoundingClientRect(); v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); caster.setFromCamera(v, app.camera); return pick(caster.ray.origin, caster.ray.direction, (slack / r.height) * THREE.MathUtils.degToRad(app.camera.fov)); };
  canvas.addEventListener('pointerdown', (e) => { if (app.inXR || !app.started) return; canvas.setPointerCapture(e.pointerId); touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; pinch = 0; });
  canvas.addEventListener('pointermove', (e) => {
    if (app.inXR || !app.started) return;
    const t = touches.get(e.pointerId);
    if (!t) { const m = under(e, 26), h = app.built?.holo; const thing = m?.grab ? m : null; if (app.built?.things?.setHover(thing) || (h ?? markers).setHover(thing ? null : m)) fx.hover(); canvas.style.cursor = m ? 'pointer' : 'grab'; return; }
    const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (touches.size === 2) { const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) app.zoom((pinch - d) * 0.006); pinch = d; return; }
    if (moved < 6) return; canvas.style.cursor = 'grabbing';
    const k = 3.0 / Math.min(innerWidth, innerHeight * 1.2); if (e.buttons & 2 || e.shiftKey) app.look(dx * k * 0.35, dy * k * 0.35); else app.turn(dx * k, dy * k, 1 / 60);
  });
  const up = (e) => { if (!touches.delete(e.pointerId)) return; if (moved < 6 && e.type === 'pointerup' && !app.busy) { const m = under(e, e.pointerType === 'touch' ? 40 : 28); if (m) { if (m.tap) m.tap(app.camera); else if (m.go) { fx.press(); m.go(); } else app.scan(m.scan.id); } else app.built?.things?.miss?.(); } canvas.style.cursor = 'grab'; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (app.started) app.zoom(Math.sign(e.deltaY) * Math.min(0.2, Math.abs(e.deltaY) * 0.0015)); }, { passive: false });

  const held = new Set();
  addEventListener('keydown', (e) => {
    if (!app.started || app.inXR || e.metaKey || e.ctrlKey) return; const k = e.key.toLowerCase(); if (!card.hidden) { if (k === 'escape') shutCard(); return; }
    if (k.startsWith('arrow')) { held.add(k); e.preventDefault(); } else if (k === 'm') app.toggleMap(); else if (k === 'escape') app.toggleMap(); else if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); app.playPause(); } else if (k === 'n') app.step(1); else if (k === 'p') app.step(-1); else if (k === 'c') app.toggleCaptions(); else if (k === 'l') app.land(); else if (k === 't') app.throwOne(); else if (k === 's') app.board();
  });
  addEventListener('keyup', (e) => held.delete(e.key.toLowerCase())); addEventListener('blur', () => held.clear());

  // Where the list of discoveries is, for the names in the view to keep clear of. Looked up now and then.
  let list = null, looked = 0; const findList = () => { const r = $('finds').getBoundingClientRect(); list = innerWidth > 900 && r.width ? { left: (r.left / innerWidth) * 2 - 1, below: 1 - (r.bottom / innerHeight) * 2 } : null; };
  return { refresh, toast, note, hush, offer, get list() { return list; }, update(dt) { if ((looked -= dt) < 0) { looked = 0.4; findList(); } const x = held.has('arrowright') - held.has('arrowleft'), y = held.has('arrowdown') - held.has('arrowup'); if (x || y) { if (app.built?.fixed) app.look(-x * dt * 1.1, -y * dt * 0.8); else app.turn(x * dt * 1.2, y * dt * 0.9, dt); } } };
}
