// The music: six slow pieces, one for each kind of place, played live by the
// browser on a soft piano, warm strings and a low bass. Nothing here is a recording.
//
// Notes are steps of the piece's scale: 1 is the home note, 8 the same note an octave
// up, 0 the step below home. A bar is eight beats with one chord, written as the step
// it is built on. A tune is a list of bars, each a list of [beat, step].

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], DARK = [0, 1, 3, 5, 7, 8, 10], BEATS = 8;

export const PIECES = {
  // Home. The main tune, warm and unhurried.
  ship: { home: 74, scale: MAJOR, bpm: 66, chords: [1, 6, 4, 5, 1, 6, 4, 5], bright: 1, tune: [
    [[0, -2], [1, 1], [2, 2], [3, 3], [6, 2], [7, 1]], [[0, 3], [3, 2], [4, 1], [7, -2]], [[0, -1], [2, 1], [3, 4], [6, 3], [7, 2]], [[0, 2], [4, 1], [6, 0]],
    [[0, -2], [1, 1], [2, 2], [3, 3], [6, 5]], [[0, 6], [3, 5], [4, 3]], [[0, 4], [2, 3], [3, 2], [4, 1], [7, 2]], [[0, 2], [4, 1], [6, 0]]] },
  // Arriving somewhere new: a little faster, reaching up.
  planets: { home: 67, scale: MAJOR, bpm: 72, chords: [1, 3, 4, 1, 6, 4, 2, 5], bright: 1.15, tune: [
    [[0, 5], [2, 8], [3, 7], [4, 5], [6, 3]], [[0, 7], [3, 5], [4, 3]], [[0, 6], [2, 8], [3, 10], [6, 8]], [[0, 9], [1, 8], [4, 5]],
    [[0, 10], [2, 9], [3, 8], [6, 6]], [[0, 8], [3, 6], [4, 4], [6, 6]], [[0, 6], [2, 4], [3, 6], [4, 9], [7, 8]], [[0, 9], [4, 8], [6, 7]]] },
  // The Sun, the Moon and Pluto: calm, with room between the notes.
  neighbors: { home: 72, scale: MAJOR, bpm: 58, chords: [6, 4, 1, 5, 6, 4, 1, 5], bright: 0.9, tune: [
    [[0, 3], [3, 2], [4, 1], [6, -1]], [[0, 1], [2, 3], [4, -1]], [[0, -2], [2, 1], [3, 2], [4, 3]], [[0, 2], [4, -2]],
    [[0, 5], [3, 3], [4, 1]], [[0, 6], [3, 5], [4, 3], [6, 1]], [[0, 3], [2, 2], [4, 1]], [[0, 2], [3, 1], [4, 0]]] },
  // Other suns: far away, in a minor key.
  stars: { home: 76, scale: MINOR, bpm: 62, chords: [1, 6, 3, 7, 1, 6, 3, 4], bright: 1, tune: [
    [[0, 1], [2, 3], [3, 2], [4, 1], [6, -2]], [[0, 1], [3, 3], [6, 5]], [[0, 5], [3, 3], [4, 2]], [[0, 2], [4, 0]],
    [[0, 3], [2, 5], [3, 4], [4, 3]], [[0, 6], [3, 5], [4, 3]], [[0, 5], [2, 3], [3, 2], [4, 0]], [[0, 1], [4, -1]]] },
  // Black holes: low, slow and uneasy.
  holes: { home: 60, scale: DARK, bpm: 48, chords: [1, 2, 7, 1, 1, 2, 4, 1], bright: 0.62, low: true, tune: [
    [[0, 5], [4, 3]], [[0, 6], [4, 4]], [[0, 4], [4, 2]], [[0, 1]], [[0, 8], [3, 7], [4, 5]], [[0, 6], [4, 8]], [[0, 8], [4, 6]], [[0, 5]]] },
  // Nebulae and the galaxy: high and glassy.
  deep: { home: 81, scale: MAJOR, bpm: 54, chords: [4, 1, 5, 6, 4, 1, 2, 5], bright: 1.1, tune: [
    [[0, 1], [3, 3]], [[0, 3], [2, 2], [4, 1], [6, -2]], [[0, 2], [3, 0], [4, -2]], [[0, -1], [2, 1], [4, 3]],
    [[0, 4], [2, 3], [4, 1]], [[0, 5], [3, 3]], [[0, 4], [2, 2], [4, 1]], [[0, 0], [4, -2]]] },
};

/** The MIDI number of a step of a piece's scale. */
export function pitch(piece, step) { const i = step - 1, n = piece.scale.length; return piece.home + 12 * Math.floor(i / n) + piece.scale[((i % n) + n) % n]; }
const near = (m, low) => { while (m < low) m += 12; while (m >= low + 12) m -= 12; return m; };
/** The notes of the chord built on a step: root, third, fifth and seventh. */
export const chordOf = (piece, step) => [0, 2, 4, 6].map((k) => pitch(piece, step + k));

/** A chance that is always the same for the same bar and note, so that a piece is the same everywhere. */
const chance = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

/**
 * One bar of a piece: notes with a start in seconds from the bar's own start. The tune
 * is played, then come four bars of broken chords, then the tune again with fewer
 * notes, then broken chords, and around again.
 */
export function bar(kind, n) {
  const p = PIECES[kind], beat = 60 / p.bpm, N = p.chords.length, round = 2 * (N + 4), k = ((n % round) + round) % round, half = k % (N + 4), again = k >= N + 4, rest = half >= N, root = p.chords[rest ? half - N : half], chord = chordOf(p, root), notes = [], len = BEATS * beat;
  const strings = chord.map((m) => near(m, p.low ? 48 : 55)); for (const [i, m] of [...new Set(strings)].entries()) notes.push({ part: 'strings', at: 0, midi: m, len, loud: i ? 0.8 : 1, pan: [-0.5, 0.5, -0.2, 0.25][i] });
  notes.push({ part: 'bass', at: 0, midi: near(chord[0], p.low ? 31 : 36), len, loud: 1, pan: 0 });
  const key = (b, midi, loud) => { const i = notes.length; notes.push({ part: 'piano', at: Math.max(0, b * beat + (chance(n, i) - 0.5) * 0.03), midi, len: 0, loud: loud * (0.9 + 0.2 * chance(i, n)), pan: (midi - 72) / 40 }); };
  if (rest) [0, 1.5, 3, 4.5].forEach((b, i) => key(b, near(chord[0], p.low ? 48 : 60) + [0, chord[2] - chord[0], 12, 12 + chord[1] - chord[0]][i], 0.5));
  else for (const [i, [b, step]] of p.tune[half].entries()) if (!again || i === 0 || b >= 3) key(b, pitch(p, step), b === 0 ? 1 : 0.8);
  return { notes, len, rest };
}

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const LOUD = { piano: 0.30, strings: 0.028, bass: 0.13 };

/** Plays the pieces into `out`. The next notes are always set a moment ahead, so slow frames do not disturb them. */
export function createPlayer(ctx, out) {
  // A soft piano: a hammered string has strong low overtones that fade faster than the note.
  const wave = ctx.createPeriodicWave(new Float32Array(8), new Float32Array([0, 1, 0.42, 0.16, 0.10, 0.035, 0.02, 0.008]));
  const node = (n, to, set) => { for (const [k, v] of Object.entries(set)) if (n[k] instanceof AudioParam) n[k].value = v; else n[k] = v; n.connect(to); return n; }, gain = (v, to) => node(ctx.createGain(), to, { gain: v });
  // A large hall: a noise that dies away in under two seconds.
  const rate = ctx.sampleRate, hall = ctx.createBuffer(2, Math.round(rate * 1.8), rate);
  for (let c = 0; c < 2; c++) { const d = hall.getChannelData(c); let soft = 0; for (let i = 0; i < d.length; i++) { const t = i / rate, open = 0.5 * Math.exp(-t * 1.6) + 0.05; soft += ((Math.random() * 2 - 1) - soft) * open; d[i] = soft * Math.exp(-t * 2.6) * Math.min(1, t * 60) * Math.min(1, (1.8 - t) * 4); } }
  // Slow filters are worked out once per block rather than per sample: a headset has other work to do.
  const filter = (to) => { const f = node(ctx.createBiquadFilter(), to, { type: 'lowpass', Q: 0.4 }); f.frequency.automationRate = 'k-rate'; return f; };
  const echo = node(ctx.createConvolver(), out, { buffer: hall }), at = {}; let playing = null;

  function play(note, t, p, dry, wet) {
    const f = hz(note.midi), g = ctx.createGain(), pan = node(ctx.createStereoPanner(), dry, { pan: Math.max(-0.7, Math.min(0.7, note.pan)) }), loud = LOUD[note.part] * note.loud; pan.connect(wet); g.connect(pan);
    const voice = (set, to, end) => { const o = node(ctx.createOscillator(), to, set); o.start(t); o.stop(end); return o; };
    if (note.part === 'piano') {
      const ring = Math.min(5.5, 3.4 * (440 / f) ** 0.45), low = filter(g), end = t + ring + 0.1; low.frequency.setValueAtTime(Math.min(6500, f * 5.5) * p.bright, t); low.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.4), t + ring * 0.7);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.012); g.gain.exponentialRampToValueAtTime(loud * 0.34, t + ring * 0.25); g.gain.exponentialRampToValueAtTime(0.0002, t + ring);
      for (const cents of [-2.5, 2.5]) voice({ frequency: f, detune: cents }, low, end).setPeriodicWave(wave); return;
    }
    const strings = note.part === 'strings', rise = strings ? 2.4 : 1.2, fall = strings ? 3.2 : 2, end = t + note.len + fall; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.setValueAtTime(loud, t + note.len); g.gain.linearRampToValueAtTime(0, end);
    if (!strings) { voice({ frequency: f, type: 'triangle' }, g, end + 0.05); return; }
    const low = filter(g), top = 1050 * p.bright; low.frequency.setValueAtTime(top * 0.6, t); low.frequency.linearRampToValueAtTime(top, t + note.len * 0.5); low.frequency.linearRampToValueAtTime(top * 0.6, end);
    for (const cents of [-7, 6]) voice({ frequency: f, type: 'sawtooth', detune: cents }, low, end + 0.05);
  }

  return {
    get kind() { return playing?.kind ?? null; },
    /** Change to the piece of this kind of place. It goes on from the bar where it was left. */
    change(kind, ahead = 1.8) {
      if (playing?.kind === kind) return; this.stop(); const p = PIECES[kind], all = gain(0, out), wet = gain(0.55, echo), mine = playing = { kind, next: ctx.currentTime + 0.35, n: at[kind] ?? 0, todo: [], all, wet };
      all.gain.setTargetAtTime(1, ctx.currentTime, 0.6);
      const step = () => {
        const now = ctx.currentTime; while (mine.next < now + ahead) { const b = bar(kind, mine.n); for (const x of b.notes) mine.todo.push([mine.next + x.at, x]); mine.next += b.len; at[kind] = ++mine.n; }
        mine.todo = mine.todo.filter(([t, x]) => { if (t > now + ahead) return true; if (t > now - 0.05) play(x, Math.max(t, now), p, all, wet); return false; });
      };
      step(); mine.timer = setInterval(step, 400);
    },
    /** Fade out. */
    stop() { const old = playing; if (!old) return; playing = null; clearInterval(old.timer); for (const g of [old.all, old.wet]) { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.7); } setTimeout(() => { old.all.disconnect(); old.wet.disconnect(); }, 9000); },
  };
}
