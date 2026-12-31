// Voiceover playback with captions, plus sound made on the fly: ambient pads,
// interface clicks and the jump. Nothing here needs an audio file but the voice.
import { progress } from './progress.js';

let ctx, master, voiceBus, padBus, fxBus, captions = {}, pad = null, current = null, token = 0;
const cache = new Map();

export async function loadCaptions() { captions = await (await fetch('assets/audio/captions.json')).json(); }

/** Browsers only allow sound after a tap or click, so call this from one. */
export function unlock() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const limiter = ctx.createDynamicsCompressor(); limiter.connect(ctx.destination);
    master = gain(1, limiter); voiceBus = gain(1, master); padBus = gain(progress.music ? 0.5 : 0, master); fxBus = gain(0.5, master);
  }
  if (ctx.state === 'suspended') ctx.resume();
}
function gain(v, to) { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }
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
    src.start(); if (pad) ramp(padBus.gain, progress.music ? 0.2 : 0, 0.4);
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
  if (ctx) ramp(padBus.gain, progress.music ? 0.5 : 0, 0.8);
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
  const c = current; if (!c || c.held) return; if (c.silent) { c.silent = performance.now() / 1000 - t; return; } if (!c.src) return;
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

export function setMusic(on) { progress.music = on; if (ctx) ramp(padBus.gain, on ? (current ? 0.2 : 0.5) : 0, 0.3); }

// ── ambience ─────────────────────────────────────────────────────────────
const CHORDS = { // Hz; low, open intervals so the voice has room above them
  planets: [55, 82.4, 110, 164.8, 246.9], neighbors: [49, 73.4, 110, 146.8, 220], stars: [41.2, 82.4, 123.5, 185, 246.9],
  holes: [32.7, 49, 65.4, 77.8, 98], deep: [58.3, 87.3, 130.8, 174.6, 261.6], ship: [55, 82.4, 123.5, 164.8, 220],
};
/** `air` is the sound of a place with weather, or of the ship: [loudness, pitch, swells per second]. */
export function ambience(group, pulse = 0, air = null) {
  if (!ctx) return;
  if (pad) { const old = pad; ramp(old.out.gain, 0, 0.7); if (old.air) ramp(old.air.gain, 0, 0.5); setTimeout(() => old.nodes.forEach((n) => { try { n.stop(); } catch { /* done */ } }), 4000); }
  const out = gain(0, padBus), nodes = [], filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = group === 'holes' ? 260 : 620; filter.connect(out);
  CHORDS[group].forEach((f, i) => [-1, 1].forEach((side) => {
    const o = ctx.createOscillator(), g = gain(0, filter), l = ctx.createOscillator(), d = gain(0.022, g.gain), p = ctx.createStereoPanner();
    o.type = i < 2 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = side * (4 + i * 1.7); g.gain.value = 0.05 / (1 + i * 0.35);
    p.pan.value = side * 0.6; o.connect(p); p.connect(g); l.frequency.value = 0.03 + i * 0.017 + (side > 0 ? 0.011 : 0); l.connect(d); o.start(); l.start(); nodes.push(o, l);
  }));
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
export const fx = {
  /** A rock hitting the ground, heard through the local air: `delay` is how long the sound takes to arrive. */
  thud(loud, delay, pan) { knock(190, 0.16, 2.6 * loud, delay, pan); knock(900, 0.05, 1.1 * loud, delay, pan); },
  splash(loud, delay, pan) { knock(620, 0.55, 1.5 * loud, delay, pan); knock(1500, 0.30, 0.8 * loud, delay + 0.05, pan); },
  clang(loud, delay, pan) { knock(1700, 0.08, 1.3 * loud, delay, pan); for (const f of [410, 1130, 1870]) tone(f, f * 0.99, 0.5, 0.05 * loud, 'sine', delay); },
  chute: () => knock(300, 0.5, 1.6), lost: () => { tone(620, 610, 0.12, 0.10); tone(420, 400, 0.35, 0.10, 'sine', 0.16); },

  door: () => { knock(240, 0.45, 1.4); tone(90, 130, 0.5, 0.10); knock(420, 0.12, 0.9, 0.42); },
  hover: () => tone(740, 780, 0.05, 0.05), press: () => tone(520, 660, 0.09, 0.16),
  scan: () => tone(260, 1040, 0.85, 0.10, 'triangle'),
  found: () => { tone(660, 660, 0.5, 0.15); tone(880, 880, 0.6, 0.13, 'sine', 0.11); tone(1320, 1320, 0.9, 0.10, 'sine', 0.22); },
  rank: () => [440, 554, 659, 880, 1109].forEach((f, i) => tone(f, f, 1.0, 0.13, 'triangle', i * 0.12)),
  jump() {
    if (!ctx) return; const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = gain(0, fxBus);
    s.buffer = noiseBuffer(); s.loop = true; f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(120, t); f.frequency.exponentialRampToValueAtTime(1500, t + 1.1); f.frequency.exponentialRampToValueAtTime(140, t + 3);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.5, t + 0.9); g.gain.exponentialRampToValueAtTime(0.001, t + 3.1); s.connect(f); f.connect(g); s.start(t); s.stop(t + 3.2); tone(48, 150, 1.3, 0.32); tone(150, 42, 1.8, 0.22, 'sine', 1.1);
  },
};
