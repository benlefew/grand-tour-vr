// Voiceover playback with captions, the music (music.js), recorded effects (made by
// tools/music/effects.py), and sound made on the fly: wind, rocks and interface clicks.
import { progress } from './progress.js';
import { createPlayer } from './music.js';

let ctx, master, voiceBus, padBus, fxBus, bigBus, music, captions = {}, pad = null, current = null, token = 0, nap = 0;
const cache = new Map();

export async function loadCaptions() { captions = await (await fetch('assets/audio/captions.json')).json(); }

/** Browsers only allow sound after a tap or click, so call this from one. */
export function unlock() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const limiter = ctx.createDynamicsCompressor(); limiter.connect(ctx.destination);
    master = gain(1, limiter); voiceBus = gain(1, master); padBus = gain(level(), master); fxBus = gain(0.5, master); bigBus = gain(1, master); ready('door', 'scan', 'jump', 'arrive', 'found1', 'found2', 'descend', 'liftoff', 'touchdown'); music = createPlayer(ctx, padBus);
  }
  clearTimeout(nap); ramp(master.gain, 1, 0.1); if (ctx.state === 'suspended') ctx.resume();
}
/** Fade out and stop, until the next `unlock`. */
export function sleep() { if (!ctx) return; ramp(master.gain, 0, 0.15); clearTimeout(nap); nap = setTimeout(() => ctx.suspend(), 5000); }
function gain(v, to) { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }
/** How loud the music is now: full, or well under the narrator's voice. */
const level = () => (!progress.music ? 0 : current && !current.held ? 0.17 : 0.62);
const ramp = (p, v, t) => { p.cancelScheduledValues(ctx.currentTime); p.setTargetAtTime(v, ctx.currentTime, t); };

async function clip(id) {
  if (!cache.has(id)) {
    const job = fetch(`assets/audio/${id}.mp3`).then((r) => { if (!r.ok) throw new Error(`${id}.mp3: HTTP ${r.status}`); return r.arrayBuffer(); }).then((b) => ctx.decodeAudioData(b));
    cache.set(id, job); job.catch(() => cache.delete(id));
    if (cache.size > 6) cache.delete(cache.keys().next().value);
  }
  return cache.get(id);
}
export const preload = (id) => { if (ctx) clip(id).catch(() => {}); };

/** Speak a clip. `onLine(text)` follows along; it gets null when speech ends. */
export async function speak(id, lines, onLine, onEnd) {
  stopVoice();
  const mine = ++token, marks = captions[id]?.lines ?? [];
  const started = { onLine, id, lines, marks, line: -1, t0: 0, paused: 0, src: null, onEnd };
  current = started;
  try {
    if (!ctx) throw new Error('sound is locked');
    const buf = await clip(id);
    if (mine !== token) return;
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(voiceBus);
    started.src = src; started.t0 = ctx.currentTime; started.length = buf.duration; started.buf = buf;
    src.start(); ramp(bigBus.gain, 0.6, 0.3); if (pad) ramp(padBus.gain, level(), 0.4);
  } catch (e) {
    // No sound? Still show the words, at reading speed.
    if (mine !== token) return;
    console.warn('Voiceover unavailable, showing captions only:', e.message);
    started.silent = performance.now() / 1000; started.length = captions[id]?.length ?? 8;
  }
}
export function stopVoice() {
  token++;
  if (!current) return;
  try { current.src?.stop(); } catch { /* already finished */ }
  current.onLine?.(null); current = null;
  if (ctx) { ramp(padBus.gain, level(), 1.1); ramp(bigBus.gain, 1, 0.5); }
}
export function togglePause() {
  if (!current) return false;
  const c = current;
  if (c.silent) { c.held = !c.held; if (c.held) c.at = performance.now() / 1000 - c.silent; else c.silent = performance.now() / 1000 - c.at; return true; }
  if (!c.src) return true;
  if (!c.held) { c.at = ctx.currentTime - c.t0; c.held = true; try { c.src.stop(); } catch { /* finished */ } }
  else { const s = ctx.createBufferSource(); s.buffer = c.buf; s.connect(voiceBus); s.start(0, c.at); c.src = s; c.t0 = ctx.currentTime - c.at; c.held = false; }
  return true;
}
/** How far into its clip the voice is: { id, t, held }, or null when nobody is speaking. */
export function voiceClock() { const c = current; if (!c || (!c.src && !c.silent)) return null; return { id: c.id, held: !!c.held, t: c.held ? c.at : c.silent ? performance.now() / 1000 - c.silent : ctx.currentTime - c.t0 }; }
/** Jump to another moment of the clip that is playing. The tests use it to look at the long trips. */
export function seek(t) {
  const c = current; if (!c) return; if (c.held) { c.at = t; return; } if (c.silent) { c.silent = performance.now() / 1000 - t; return; } if (!c.src) return;
  try { c.src.stop(); } catch { /* finished */ } const s = ctx.createBufferSource(); s.buffer = c.buf; s.connect(voiceBus); s.start(0, Math.min(t, c.length)); c.src = s; c.t0 = ctx.currentTime - t;
}
/** When each caption of a clip starts, in seconds. */
export const lineTimes = (id) => (captions[id]?.lines ?? []).map(([a]) => a);
export const voiceState = () => (!current ? 'idle' : current.held ? 'paused' : 'playing');

/** Call every frame: moves captions along and notices when speech ends. */
export function tickVoice() {
  const c = current; if (!c || c.held || (!c.src && !c.silent)) return;
  const t = c.silent ? performance.now() / 1000 - c.silent : ctx.currentTime - c.t0;
  let i = -1; c.marks.forEach(([a], k) => { if (t >= a - 0.1) i = k; });
  if (i !== c.line) { c.line = i; if (i >= 0) c.onLine?.(c.lines[i], i); }
  if (t > c.length + 0.4) { const end = c.onEnd; stopVoice(); end?.(); }
}

export function setMusic(on) { progress.music = on; if (ctx) ramp(padBus.gain, level(), 0.3); }

/** Which piece is playing, and where it is. The tests ask. */
export const musicKind = () => music?.kind ?? null, musicAt = () => music?.at ?? null;
/** Fetch the music of a kind of place before you get there. */
export const prepareMusic = (kind) => music?.prepare(kind);

// ── ambience ─────────────────────────────────────────────────────────────
/** `air` is the sound of a place with weather, or of the ship: [loudness, pitch, swells per second]. */
export function ambience(group, pulse = 0, air = null) {
  if (!ctx) return;
  if (pad) { const old = pad; ramp(old.out.gain, 0, 0.7); if (old.air) ramp(old.air.gain, 0, 0.5); setTimeout(() => old.nodes.forEach((n) => { try { n.stop(); } catch { /* done */ } }), 4000); }
  const out = gain(0, padBus), nodes = []; music.change(group);
  const wind = ctx.createBufferSource(), wf = ctx.createBiquadFilter(), wg = gain(group === 'holes' ? 0.05 : 0.018, out);
  wind.buffer = noiseBuffer(); wind.loop = true; wf.type = 'bandpass'; wf.frequency.value = group === 'holes' ? 110 : 340; wf.Q.value = 0.6; wind.connect(wf); wf.connect(wg); wind.start(); nodes.push(wind);
  if (pulse) { // the pulsar's true rate, as one tick per turn
    const n = Math.round(ctx.sampleRate / pulse), b = ctx.createBuffer(1, n, ctx.sampleRate), ch = b.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = Math.sin(i * 0.05) * Math.exp(-i / 260) + 0.4 * Math.sin((i - n * 0.45) * 0.07) * (i > n * 0.45 ? Math.exp(-(i - n * 0.45) / 180) : 0);
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(gain(0.16, out)); s.start(); nodes.push(s);
  }
  let breeze = null;
  if (air) { // wind, surf or air vents: it keeps going when the music is off
    const [loud, pitch, swell = 0.07] = air, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = gain(0, master), l = ctx.createOscillator(), d = gain(loud * 0.45, g.gain), l2 = ctx.createOscillator(), d2 = gain(pitch * 0.3, f.frequency);
    s.buffer = noiseBuffer(); s.loop = true; f.type = 'lowpass'; f.frequency.value = pitch; f.Q.value = 0.8; s.connect(f); f.connect(g); l.frequency.value = swell; l.connect(d); l2.frequency.value = swell * 0.43; l2.connect(d2); [s, l, l2].forEach((n) => { n.start(); nodes.push(n); }); ramp(g.gain, loud, 1.2); breeze = g;
  }
  ramp(out.gain, 1, 1.6); pad = { out, nodes, air: breeze };
}
let _noise;
function noiseBuffer() {
  if (_noise) return _noise;
  _noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = _noise.getChannelData(0); let b = 0;
  for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.2; d[i] = b; }
  return _noise;
}

// ── effects ──────────────────────────────────────────────────────────────
function tone(f0, f1, len, vol, type = 'sine', when = 0) {
  if (!ctx) return; const t = ctx.currentTime + when, o = ctx.createOscillator(), g = gain(0, fxBus);
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(g); o.start(t); o.stop(t + len + 0.05);
}
/** A knock of filtered noise. `when` is in seconds from now, `pan` from -1 to 1. */
function knock(pitch, len, vol, when = 0, pan = 0) {
  if (!ctx) return; const t = ctx.currentTime + when, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = gain(0, fxBus), p = ctx.createStereoPanner();
  s.buffer = noiseBuffer(); f.type = 'bandpass'; f.frequency.value = pitch; f.Q.value = 0.9; p.pan.value = pan; s.connect(f); f.connect(p); p.connect(g);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + len); s.start(t, Math.random() * 2); s.stop(t + len + 0.05);
}
// The big ones are recordings. The last dozen or so that were wanted stay unpacked.
const sounds = new Map(), SEAM = 0.1, ROUND = 16; // `fall` goes round: 16 seconds, with a little of the other end on each side
function sound(name) {
  let job = sounds.get(name); sounds.delete(name);
  if (!job) { job = fetch(`assets/fx/${name}.mp3`).then((r) => { if (!r.ok) throw new Error(`${name}.mp3: HTTP ${r.status}`); return r.arrayBuffer(); }).then((b) => ctx.decodeAudioData(b)); job.catch(() => sounds.delete(name)); }
  sounds.set(name, job); if (sounds.size > 16) sounds.delete(sounds.keys().next().value); return job;
}
/** Fetch effects that will be wanted soon. */
export function ready(...names) { if (ctx) for (const n of names) sound(n).catch((e) => console.warn('No sound:', e.message)); }
/**
 * Play a recorded effect. `low` takes away what is higher than that many hertz, as the hull of the ship or a space suit does.
 * One that arrives late begins where it would have been by now. Gives back what can change it or fade it out.
 */
export function play(name, { vol = 1, pan = 0, low = 0, rate = 1, round = false } = {}) {
  const mine = { ended: false, set() {}, stop() { this.ended = true; } }; if (!ctx || ctx.state === 'closed') return mine;
  const from = ctx.currentTime; let v = vol, r = rate, l = low || 20000;
  mine.set = (to) => { v = to.vol ?? v; r = to.rate ?? r; l = to.low ?? l; };
  sound(name).then((buf) => {
    const late = (ctx.currentTime - from) * r; if (mine.ended || (!round && late > buf.duration * 0.6)) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), p = ctx.createStereoPanner(), g = gain(late > 0.03 || round ? 0 : v, bigBus); s.buffer = buf; s.playbackRate.value = r; f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = l; p.pan.value = pan; s.connect(f); f.connect(p); p.connect(g); ramp(g.gain, v, round ? 0.8 : 0.03);
    if (round) { s.loop = true; s.loopStart = SEAM; s.loopEnd = SEAM + ROUND; s.start(0, SEAM); } else s.start(0, late);
    mine.set = (to) => { if (mine.ended) return; if (to.vol != null) ramp(g.gain, to.vol, 0.15); if (to.rate != null) ramp(s.playbackRate, to.rate, 0.3); if (to.low != null) ramp(f.frequency, to.low, 0.3); };
    mine.stop = (secs = 0.5) => { if (mine.ended) return; mine.ended = true; ramp(g.gain, 0, secs / 4); try { s.stop(ctx.currentTime + secs * 1.5); } catch { /* finished */ } }; s.onended = () => { mine.ended = true; g.disconnect(); };
  }).catch(() => {});
  return mine;
}
let trip = null, tune = 0;
export const fx = {
  /**
   * Off to another place. `way`: 'jump' to the stars, 'down' to a world, 'up' again, 'near' for another moment at the same place.
   * `air`: that world has some. Without it you hear only what comes through the ship.
   */
  go(way, air = true, aboard = false) { trip?.stop(0.4); const low = way === 'down' || way === 'up' ? (air ? 0 : 620) : aboard ? 2600 : 0; trip = way === 'near' ? null : play({ down: 'descend', up: 'liftoff' }[way] ?? 'jump', { low }); ready(...(way === 'down' ? ['touchdown'] : ['arrive'])); },
  /** There. `ground`: something to stand on. */
  there(way, air = true, ground = true, aboard = false) { trip?.stop(way === 'up' ? 2.4 : 1.1); trip = null; if (way === 'down') play(ground ? 'touchdown' : 'gust', { low: air ? 0 : 620 }); else play('arrive', { vol: way === 'jump' ? 1 : 0.6, rate: way === 'near' ? 0.8 : 1, low: aboard ? 2600 : 0 }); },
  /** A rock hitting the ground, heard through the local air: `delay` is how long the sound takes to arrive. */
  thud(loud, delay, pan) { knock(190, 0.16, 2.6 * loud, delay, pan); knock(900, 0.05, 1.1 * loud, delay, pan); },
  splash(loud, delay, pan) { knock(620, 0.55, 1.5 * loud, delay, pan); knock(1500, 0.30, 0.8 * loud, delay + 0.05, pan); },
  clang(loud, delay, pan) { knock(1700, 0.08, 1.3 * loud, delay, pan); for (const f of [410, 1130, 1870]) tone(f, f * 0.99, 0.5, 0.05 * loud, 'sine', delay); },
  chute: () => knock(300, 0.5, 1.6), lost: () => { tone(620, 610, 0.12, 0.10); tone(420, 400, 0.35, 0.10, 'sine', 0.16); },

  door: () => play('door'),
  hover: () => tone(740, 780, 0.05, 0.05), press: () => tone(520, 660, 0.09, 0.16),
  scan: () => play('scan'), found: () => { play(`found${tune + 1}`); tune = (tune + 1) % 4; ready(`found${tune + 1}`); }, rank: () => play('rank'),
  /** One of three rolls of thunder. */
  thunder: (vol, pan) => play(`thunder${1 + Math.floor(Math.random() * 3)}`, { vol, pan, rate: 0.85 + 0.3 * Math.random() }),
};
