// Everything you read or press inside the headset.
import { THREE } from './gl.js';
import { PLACES, GROUPS } from './destinations.js';
import { ROOM } from './sizes.js';
import { LOCKED_TRIPS } from './edition.js';
import { progress } from './progress.js';
import { voiceState } from './audio.js';
import { Panel, box, text, wrap, lock, font, INK, SOFT, FAINT, GLASS } from './panel.js';

const thumbs = {};
export function loadThumbs(onLoad) {
  for (const d of PLACES) { const i = new Image(); i.onload = () => { thumbs[d.id] = i; onLoad?.(); }; i.src = `assets/thumbs/${d.id}.jpg`; }
}

export function createVRUI(app, deck) {
  const group = new THREE.Group();
  const aim = (p, deg, dist, y) => { const t = THREE.MathUtils.degToRad(deg); p.mesh.position.set(Math.sin(t) * dist, y, -Math.cos(t) * dist); p.mesh.rotation.set(0, -t, 0, 'YXZ'); };
  const face = (p, deg, dist, y) => { aim(p, deg, dist, y); group.add(p.mesh); return p; };
  const info = face(new Panel(0.82, 0.98), -54, 1.95, 1.50), finds = face(new Panel(0.82, 0.98), 54, 1.95, 1.50);
  const caption = face(new Panel(1.7, 0.30, { ppm: 900 }), 0, 1.95, 1.03); caption.mesh.rotation.x = -0.2;
  const map = face(new Panel(2.6, 1.36, { bend: 2.1 }), 0, 1.95, 1.62), toast = face(new Panel(1.3, 0.17, { ppm: 900 }), 0, 1.95, 2.18);
  const pills = [0, 1, 2].map(() => { const p = face(new Panel(0.74, 0.15, { ppm: 900 }), 31, 1.95, 1.03); p.mesh.rotation.x = -0.12; return p; }); // go down, or back up
  const note = face(new Panel(1.3, 0.25, { ppm: 900 }), 0, 1.95, 2.04); // what a thrown rock or a falling probe is doing
  const bar = new Panel(1.16, 0.21, { ppm: 1300 }); bar.mesh.position.z = 0.016; deck.console.add(bar.mesh); bar.show();
  const all = [map, bar, info, finds, ...pills, caption, note, toast];
  let toastTime = 0, noteTime = 0, noted = '', key = {};

  /** The largest size, up to `px`, at which this fits the width. */
  const fitFont = (g, s, px, wide, w = 400) => { g.font = font(px, w); return font(Math.min(px, (px * wide) / Math.max(1, g.measureText(s).width)), w); };
  const flag = (g, x, y, k, col) => { g.fillStyle = col; g.fillRect(x, y - 14 * k, 3.5 * k, 26 * k); g.beginPath(); g.moveTo(x + 3 * k, y - 14 * k); g.lineTo(x + 22 * k, y - 7 * k); g.lineTo(x + 3 * k, y); g.fill(); };
  const glass = (g, p, r = 34) => box(g, 3, 3, p.w - 6, p.h - 6, r, GLASS, FAINT, 2);

  function drawInfo() {
    const d = app.dest; if (d.pairs) wing(info, -1); else aim(info, !d.landing ? -54 : d.scene.ship[0] > 0 ? -62 : 62, 1.95, 1.50); // after a landing the facts hang on the side where your ship is not
    info.draw((g, p) => {
      glass(g, p); let y = 98;
      text(g, d.name, 48, y, fitFont(g, d.name, d.name.length > 15 ? 58 : 70, p.w - 96, 500)); y += 54; text(g, d.kind, 48, y, fitFont(g, d.kind, 36, p.w - 96), d.color); y += 34;
      for (const [label, value] of d.stats) {
        g.fillStyle = FAINT; g.fillRect(48, y, p.w - 96, 2); y += 50; text(g, label, 48, y, font(29), SOFT); y += 44; text(g, value, 48, y, fitFont(g, value, 38, p.w - 96, 500)); y += 30;
      }
    });
  }
  /** In the size room the two panels lie to the left and right of the lectern, tilted like a desk, clear of the planets. */
  function wing(p, side) { aim(p, side * 55, 1.04, 0.80); p.mesh.rotation.x = -0.95; p.mesh.scale.setScalar(0.60); }
  function drawPairs(d) {
    wing(finds, 1);
    finds.draw((g, p) => {
      glass(g, p); text(g, 'Side by side', 48, 88, font(52, 500)); text(g, `${progress.pairs} of ${d.pairs.length}`, p.w - 48, 88, font(36), SOFT, 'right');
      d.pairs.forEach((s, i) => {
        const y = 122 + i * 118, on = app.active === s.id, done = progress.compared(s); box(g, 32, y, p.w - 64, 106, 22, on ? 'rgba(244,241,234,.14)' : 'rgba(244,241,234,.055)', on ? d.color : FAINT, on ? 3 : 2);
        g.beginPath(); g.arc(88, y + 53, 24, 0, 7); g.strokeStyle = done ? d.color : INK; g.lineWidth = 5; g.stroke(); if (done) { g.beginPath(); g.moveTo(77, y + 54); g.lineTo(86, y + 64); g.lineTo(101, y + 43); g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); }
        text(g, s.name, 138, y + 67, fitFont(g, s.name, 44, p.w - 230, 500)); p.region(32, y, p.w - 64, 106, () => app.built?.things.show(s.id), s.name);
      });
    });
  }
  function drawFinds() {
    const d = app.dest, n = progress.countFor(d); if (d.pairs) return drawPairs(d); aim(finds, 54, 1.95, 1.50); finds.mesh.scale.setScalar(1); info.mesh.scale.setScalar(1);
    finds.draw((g, p) => {
      glass(g, p);
      text(g, 'Discoveries', 48, 92, font(52, 500)); text(g, `${n} of ${d.scans.length}`, p.w - 48, 92, font(36), SOFT, 'right');
      d.scans.forEach((s, i) => {
        const y = 134 + i * 186, on = app.active === s.id, done = progress.has(d, s);
        box(g, 32, y, p.w - 64, 166, 24, on ? 'rgba(244,241,234,.14)' : 'rgba(244,241,234,.055)', on ? d.color : FAINT, on ? 3 : 2);
        g.beginPath(); g.arc(96, y + 83, 30, 0, 7); g.strokeStyle = done ? d.color : INK; g.lineWidth = 5; g.stroke();
        if (done) { g.beginPath(); g.moveTo(82, y + 84); g.lineTo(93, y + 96); g.lineTo(112, y + 70); g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); }
        else { g.beginPath(); g.arc(96, y + 83, 7, 0, 7); g.fillStyle = INK; g.fill(); }
        text(g, s.name, 154, y + 74, font(42, 500)); text(g, on ? (app.scanning ? 'Scanning' : 'Playing now') : done ? 'Hear it again' : 'Not scanned yet', 154, y + 122, font(31), on ? d.color : SOFT);
        p.region(32, y, p.w - 64, 166, () => app.scan(s.id), s.name);
      });
      const f = progress.found / progress.total, y = 726;
      text(g, progress.rank, 48, y + 54, font(44, 500)); text(g, `${progress.found} of ${progress.total} found`, 48, y + 102, font(33), SOFT);
      box(g, 48, y + 136, p.w - 96, 16, 8, FAINT); if (f > 0) box(g, 48, y + 136, Math.max(16, (p.w - 96) * f), 16, 8, d.color);
    });
  }
  function drawCaption() {
    const line = app.line ?? app.hint; const on = !!line && (app.line ? progress.captions : true) && !app.mapOpen && !app.busy;
    caption.show(on); if (!line) return;
    caption.draw((g, p) => {
      let px = 46; g.font = font(px); let rows = wrap(g, line, p.w - 110); if (rows.length > 3) { px = 40; g.font = font(px); rows = wrap(g, line, p.w - 90); }
      // Even out the lines, so that no word is left on its own.
      for (let w = p.w - 130; rows.length > 1 && w > 300; w -= 20) { const r = wrap(g, line, w); if (r.length > rows.length) break; rows = r; }
      const lh = px * 1.26, w = Math.max(...rows.map((r) => g.measureText(r).width)) + 76, h = rows.length * lh + 44, y0 = (p.h - h) / 2;
      box(g, (p.w - w) / 2, y0, w, h, 26, 'rgba(12,13,15,.80)'); rows.forEach((r, i) => text(g, r, p.w / 2, y0 + 22 + lh * i + px * 0.98, font(px), app.line ? INK : SOFT, 'center'));
    });
  }
  /** What each pill offers here: the way back, or the trips you can make. */
  const offers = () => (app.landed ? [[app.dest.back, () => app.land()]] : [...(app.dest?.trips ?? []).map((t) => [t.button, () => app.land(t)]), ...(LOCKED_TRIPS[app.dest?.id] ?? []).map((s) => [s, () => app.locked(`${s} in the full game`), true])]);
  function drawPills() { offers().forEach(([s, act, shut], i, all) => { pills[i].mesh.position.y = 1.03 + ((all.length - 1) / 2 - i) * 0.155; drawPill(pills[i], s, act, shut); }); }
  function drawPill(pill, s, act, shut) {
    const d = app.dest;
    pill.draw((g, p) => { const f = fitFont(g, s, 48, p.w - 150, 500); g.font = f; const w = g.measureText(s).width + 124, x = (p.w - w) / 2; const ink = shut ? INK : '#111215'; if (shut) box(g, x, 12, w, p.h - 24, (p.h - 24) / 2, GLASS, FAINT, 3); else box(g, x, 12, w, p.h - 24, (p.h - 24) / 2, d.color); g.save(); g.translate(x + 50, p.h / 2); g.fillStyle = ink; if (shut) lock(g, 0, -3, 1, ink); else icons[app.landed ? 'up' : 'down'](g); g.restore(); text(g, s, x + 84, p.h / 2 + 16, f, ink); p.region(x, 6, w, p.h - 12, act, s); });
  }
  function drawMap() {
    map.draw((g, p) => {
      glass(g, p, 44);
      text(g, app.asked ?? 'Where to next?', 64, 98, fitFont(g, app.asked ?? 'Where to next?', 62, 1400, 500)); text(g, `${progress.rank}, ${progress.found} of ${progress.total} discoveries`, p.w - 336, 96, font(36), SOFT, 'right');
      box(g, p.w - 140, 40, 84, 84, 42, 'rgba(244,241,234,.08)', FAINT); g.strokeStyle = INK; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.w - 112, 68); g.lineTo(p.w - 84, 96); g.moveTo(p.w - 84, 68); g.lineTo(p.w - 112, 96); g.stroke();
      p.region(p.w - 140, 40, 84, 84, () => app.toggleMap(false), 'Close'); box(g, p.w - 304, 40, 144, 84, 42, 'rgba(244,241,234,.08)', FAINT); text(g, 'Exit', p.w - 232, 95, font(38, 500), INK, 'center'); p.region(p.w - 304, 40, 144, 84, () => app.leave(), 'Exit');
      const rows = [[['planets', 0]], [['neighbors', 0], ['stars', 4]], [['holes', 0], ['deep', 4]]], tw = 294, gap = 16, th = 214;
      rows.forEach((row, r) => { const y = 146 + r * 402; for (const [id, col] of row) {
        const x0 = 64 + col * (tw + gap); text(g, GROUPS.find((q) => q.id === id).title, x0, y + 38, font(34), SOFT);
        PLACES.filter((d) => d.group === id).forEach((d, i) => {
          const x = x0 + i * (tw + gap), yy = y + 60, here = d === app.base, n = progress.countFor(d);
          g.save(); g.beginPath(); g.roundRect(x, yy, tw, th, 20); g.clip(); g.fillStyle = '#0a0a0c'; g.fillRect(x, yy, tw, th); if (thumbs[d.id]) g.drawImage(thumbs[d.id], x, yy, tw, th); if (d.locked) { g.fillStyle = 'rgba(8,8,10,.62)'; g.fillRect(x, yy, tw, th); } g.restore(); if (d.locked) { lock(g, x + tw / 2, yy + th / 2 - 8, 1.9); text(g, 'In the full game', x + 6, yy + th + 81, font(27), SOFT); }
          box(g, x, yy, tw, th, 20, null, here ? d.color : FAINT, here ? 6 : 2);
          text(g, d.name, x + 6, yy + th + 44, font(d.name.length > 16 ? 31 : 36, 500), d.locked ? SOFT : INK);
          for (let k = 0; k < d.scans.length; k++) { g.beginPath(); g.arc(x + 14 + k * 26, yy + th + 72, 7.5, 0, 7); if (k < n) { g.fillStyle = d.color; g.fill(); } else { g.strokeStyle = SOFT; g.lineWidth = 2.5; g.stroke(); } }
          d.trips.filter(progress.been).forEach((_, k) => flag(g, x + 14 + d.scans.length * 26 + k * 27, yy + th + 72, 0.95, d.color));
          if (here) text(g, d.trips.length > 1 ? 'Here' : 'You are here', x + tw - 6, yy + th + 81, font(27), SOFT, 'right');
          p.region(x, yy, tw, th + 88, () => app.go(d.id), d.name);
        });
      } });
    });
  }
  const icons = {
    down: (g) => { g.beginPath(); g.moveTo(-15, -4); g.lineTo(0, 14); g.lineTo(15, -4); g.closePath(); g.fill(); g.fillRect(-4, -20, 8, 18); g.fillRect(-18, 19, 36, 5); },
    up: (g) => { g.beginPath(); g.moveTo(-15, 0); g.lineTo(0, -18); g.lineTo(15, 0); g.closePath(); g.fill(); g.fillRect(-4, -2, 8, 22); },
    ship: (g) => { g.beginPath(); g.moveTo(0, -25); g.quadraticCurveTo(12, -10, 11, 8); g.lineTo(24, 20); g.lineTo(9, 17); g.lineTo(0, 23); g.lineTo(-9, 17); g.lineTo(-24, 20); g.lineTo(-11, 8); g.quadraticCurveTo(-12, -10, 0, -25); g.fill(); },
    sizes: (g) => { g.beginPath(); g.arc(-7, -2, 19, 0, 7); g.fill(); g.beginPath(); g.arc(20, 13, 6, 0, 7); g.fill(); },
    star: (g) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 11 : 25; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); },
    lock: (g) => lock(g, 0, -3, 1.05, INK),
    tidy: (g) => { g.lineWidth = 6; g.strokeStyle = g.fillStyle; g.lineCap = 'round'; g.beginPath(); g.arc(1, 2, 16, -2.5, 2.1); g.stroke(); g.beginPath(); g.moveTo(-23, -8); g.lineTo(-3, -11); g.lineTo(-14, -24); g.closePath(); g.fill(); },
    map: (g) => { for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.roundRect(x * 13 - 10, y * 13 - 10, 20, 20, 5); g.fill(); } },
    prev: (g) => { g.beginPath(); g.moveTo(14, -20); g.lineTo(-12, 0); g.lineTo(14, 20); g.closePath(); g.fill(); g.fillRect(-20, -20, 6, 40); },
    next: (g) => { g.beginPath(); g.moveTo(-14, -20); g.lineTo(12, 0); g.lineTo(-14, 20); g.closePath(); g.fill(); g.fillRect(14, -20, 6, 40); },
    play: (g) => { g.beginPath(); g.moveTo(-13, -21); g.lineTo(20, 0); g.lineTo(-13, 21); g.closePath(); g.fill(); },
    pause: (g) => { g.fillRect(-15, -20, 10, 40); g.fillRect(5, -20, 10, 40); },
    captions: (g) => { g.strokeStyle = g.fillStyle; g.lineWidth = 4.5; g.beginPath(); g.roundRect(-27, -20, 54, 40, 8); g.stroke(); g.fillRect(-17, 4, 14, 5); g.fillRect(3, 4, 14, 5); g.fillRect(-17, -7, 34, 5); },
    music: (g) => { g.beginPath(); g.ellipse(-12, 15, 8, 6.5, -0.3, 0, 7); g.ellipse(13, 10, 8, 6.5, -0.3, 0, 7); g.fill(); g.fillRect(-7, -18, 4.5, 33); g.fillRect(17, -22, 4.5, 32); g.beginPath(); g.moveTo(-7, -18); g.lineTo(21.5, -23); g.lineTo(21.5, -13); g.lineTo(-7, -8); g.fill(); },
  };
  function drawBar() {
    const v = voiceState(), c = app.dest?.color ?? INK;
    const move = !app.inside, next = move && app.dest?.trips?.length ? progress.next(app.dest) : null, turn = app.landed ? [['up', !app.dest.landing ? 'Back' : app.dest.of ? app.dest.base.name : 'Orbit', () => app.land(), true]] : next ? [['down', next.short, () => app.land(next), true]] : [];
    const keys = [['map', 'Star map', () => app.toggleMap(), app.mapOpen], ...(move ? [['prev', 'Previous', () => app.step(-1)]] : []), [v === 'playing' ? 'pause' : 'play', v === 'playing' ? 'Pause' : v === 'paused' ? 'Resume' : 'Replay', () => app.playPause()],
      ...(move ? [['next', 'Next', () => app.step(1)], ...turn] : []), ...(app.aboard ? [[ROOM.locked ? 'lock' : 'sizes', 'Size room', () => app.sizes()], ...(app.dest.trips?.length ? [['star', app.dest.trips[0].short, () => app.land()]] : [])] : app.landed ? [] : [['ship', 'Ship', () => app.board()]]), ...(app.dest?.pairs ? [['tidy', 'Put back', () => app.built?.things.tidy(), app.built?.things?.away]] : []), ['captions', 'Captions', () => app.toggleCaptions(), progress.captions], ['music', 'Music', () => app.toggleMusic(), progress.music]];
    bar.draw((g, p) => {
      const w = p.w / 8, x0 = (p.w - w * keys.length) / 2;
      keys.forEach(([icon, label, act, on], i) => {
        const x = x0 + i * w; box(g, x + 7, 7, w - 14, p.h - 14, 22, i === 0 ? 'rgba(244,241,234,.18)' : 'rgba(244,241,234,.08)', on ? c : FAINT, on ? 4 : 2);
        g.save(); g.translate(x + w / 2, p.h * 0.40); g.scale(1.75, 1.75); g.fillStyle = on === false ? SOFT : INK; icons[icon](g); g.restore();
        text(g, label, x + w / 2, p.h - 38, fitFont(g, label, 34, w - 24, 500), on === false ? SOFT : INK, 'center'); p.region(x + 4, 4, w - 8, p.h - 8, act, label);
      });
    });
  }

  return {
    group, panels: all,
    /** Redraw whatever changed. Cheap to call often. */
    refresh(force) {
      if (!app.dest) return;
      const now = { info: app.dest.id, finds: [app.dest.id, app.active, app.scanning, progress.found, progress.pairs].join(), cap: [app.line, app.hint, progress.captions, app.mapOpen, app.busy].join('|'), map: [app.dest.id, progress.found, Object.keys(thumbs).length, app.mapOpen, app.asked].join(), pill: app.dest.id, bar: [app.dest.id, app.dest.trips?.length, app.built?.things?.away, voiceState(), app.mapOpen, progress.captions, progress.music].join() };
      if (force || now.info !== key.info) drawInfo(); if (force || now.finds !== key.finds) drawFinds(); if (force || now.cap !== key.cap) drawCaption(); if (force || now.pill !== key.pill) drawPills();
      if (app.mapOpen && (force || now.map !== key.map)) drawMap(); if (force || now.bar !== key.bar) drawBar();
      const m = app.mapOpen ? now.map : key.map; key = now; key.map = m;
      const side = !app.mapOpen && !app.busy && !app.aboard; info.show(side && app.dest.stats.length > 0); finds.show(side && !app.landed); pills.forEach((p, i) => p.show(side && i < offers().length)); map.show(app.mapOpen);
    },
    /** Aboard the ship, captions sit below the hologram instead of across it. */
    settle() {
      const k = app.inside ? 0.74 : 1, set = (p, y, tilt) => { p.mesh.position.set(0, 1.6 + (y - 1.6) * k, -1.95 * k); p.mesh.scale.setScalar(k); p.mesh.rotation.x = tilt; }; // the same size to the eye, but nearer than the window frames
      set(map, 1.62, 0); set(caption, app.inside ? 0.72 : 1.03, app.inside ? -0.3 : -0.2); set(toast, app.dest.pairs ? 2.62 : app.inside ? 2.26 : 2.18, 0); noteTime = 0; toast.mesh.position.y += app.inside ? 0 : 0.09;
    },
    toast(line) { toastTime = 4.5; toast.draw((g, p) => { g.font = font(48, 500); const w = g.measureText(line).width + 90; box(g, (p.w - w) / 2, 20, w, p.h - 40, 40, 'rgba(12,13,15,.86)', app.dest.color, 3); text(g, line, p.w / 2, p.h / 2 + 17, font(48, 500), INK, 'center'); }); },
    /** Two lines about what a rock, a probe or the ship is doing. Safe to call every frame. */
    note(title, sub, seconds = 6, low = false) {
      const near = app.inside; // in front of the hologram, and solid, so that its orbits do not run through the words
      noteTime = seconds; if (near) face(note, 0, 1.0, 1.80); else face(note, low ? 31 : 0, 1.95, low ? 1.23 : 2.04); note.mesh.scale.setScalar(near ? 0.64 : 1); const k = `${title}|${sub}|${near}`; if (k === noted) return; noted = k;
      note.draw((g, p) => { const f1 = fitFont(g, title, 56, p.w - 90, 500); g.font = f1; let w = g.measureText(title).width; const f2 = fitFont(g, sub, 38, p.w - 90); g.font = f2; w = Math.max(w, g.measureText(sub).width) + 84; box(g, (p.w - w) / 2, 10, w, p.h - 20, 34, near ? '#0f1013' : 'rgba(12,13,15,.82)', near ? FAINT : null); text(g, title, p.w / 2, sub ? 100 : 130, f1, INK, 'center'); if (sub) text(g, sub, p.w / 2, 168, f2, SOFT, 'center'); });
    },
    hush() { noteTime = 0; },
    update(dt) { toastTime -= dt; toast.show(toastTime > 0 && !app.mapOpen); noteTime -= dt; note.show(noteTime > 0 && !app.mapOpen && !app.busy); for (const p of all) p.update(dt); },
    /** Bring the panels to the eye level of whoever is wearing the headset. */
    setEye(y) { const off = THREE.MathUtils.clamp(y - 1.6, -0.62, 0.2); group.position.y = off; deck.setHeight(off); },
    /** First panel under a ray: { panel, region, point } or null. */
    hit(ray) {
      let best = null;
      for (const p of all) {
        if (!p.shown || !p.mesh.visible || p === toast || p === caption || p === note) continue;
        const h = ray.intersectObject(p.mesh, false)[0]; if (h && (!best || h.distance < best.distance)) best = { panel: p, region: p.at(h.uv), point: h.point, distance: h.distance };
      }
      return best;
    },
  };
}
