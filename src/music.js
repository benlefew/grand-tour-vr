// The music: six recorded pieces, one for each kind of place, and the finale. tools/music writes them,
// with assets/music/pieces.json, which says where each piece ends and where its parts begin.
// A recording goes on for some seconds after the end, while the hall rings out.

export const KINDS = ['ship', 'planets', 'neighbors', 'stars', 'holes', 'deep', 'finale'];

/** Where to take up a piece again that was left at `at`: where its next part begins, or from the top. */
export const resume = (piece, at) => piece.parts.find((p) => p > at) ?? 0;

/** Plays the pieces into `out`. */
export function createPlayer(ctx, out) {
  const left = {}; let playing = null, list = null, kept = null; // one piece is kept unpacked at a time: it takes some 65 MB
  const get = (file) => fetch(`assets/music/${file}`).then((r) => { if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r; });
  const pieces = () => (list ??= get('pieces.json').then((r) => r.json()).catch((e) => { list = null; throw e; }));
  function unpack(kind) {
    if (kept?.kind !== kind) { const job = get(`${kind}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)); kept = { kind, job }; job.catch(() => { if (kept?.job === job) kept = null; }); }
    return kept.job;
  }
  /** One time through, from `from` seconds in. The next time is set to begin as this one's last echoes fade. */
  function pass(mine, buffer, zero, from = 0) {
    const s = ctx.createBufferSource(); s.buffer = buffer; s.connect(mine.out); s.start(Math.max(0, zero + from), from); mine.sources.push(s); return s;
  }
  return {
    /** The kind of piece that can be heard now. */
    get kind() { return playing?.sources.length ? playing.kind : null; },
    /** Where the piece is, in seconds. The tests ask. */
    get at() { return playing?.sources.length ? (ctx.currentTime - playing.zero) % playing.piece.end : null; },
    /** Fetch a piece that will be wanted soon. */
    prepare(kind) { if (playing?.kind !== kind) { pieces().catch(() => {}); unpack(kind).catch(() => {}); } },
    /** Change to the piece of this kind of place. A piece heard before goes on with its next part. */
    change(kind) {
      if (playing?.kind === kind) return; this.stop(); const all = ctx.createGain(), mine = playing = { kind, out: all, sources: [] }; all.gain.value = 0; all.connect(out);
      Promise.all([pieces(), unpack(kind)]).then(([l, buffer]) => {
        if (playing !== mine) return; const piece = mine.piece = l[kind], from = left[kind] ?? 0, now = ctx.currentTime + 0.05; mine.zero = now - from; all.gain.setTargetAtTime(1, now, from ? 1.1 : 0.12);
        const queue = (s, next) => { s.onended = () => { if (playing === mine) { mine.sources.shift(); queue(mine.sources[0], next + piece.end); } }; pass(mine, buffer, next); };
        queue(pass(mine, buffer, mine.zero, from), mine.zero + piece.end);
      }).catch((e) => { console.warn('No music:', e.message); if (playing === mine) playing = null; });
    },
    /** Fade out. */
    stop() {
      const old = playing; if (!old) return; if (old.sources.length) left[old.kind] = resume(old.piece, this.at); playing = null; const t = ctx.currentTime;
      old.out.gain.cancelScheduledValues(t); old.out.gain.setTargetAtTime(0, t, 0.8); for (const s of old.sources) { try { s.stop(t + 6); } catch { /* not begun */ } } setTimeout(() => old.out.disconnect(), 9000);
    },
  };
}
