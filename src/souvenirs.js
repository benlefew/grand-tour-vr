// The shelf in the ship. Every trip leaves something on it: a rock, a jar of
// dust, a flask of cloud. Pick one up to see what it is.
import { THREE, shader } from './gl.js';
import { ALL_TRIPS } from './destinations.js';
import { FINALE } from './finale.js';
import { progress } from './progress.js';
import { rockShape, pickThing, createRings } from './rocks.js';
import { font, INK, SOFT } from './panel.js';
import { fx } from './audio.js';

// Places on the shelf: rows from the top, and what stands where. Each world stays with its own family.
export const SHELF = [['mercury', 'venus', 'earth', 'moon', 'mars', 'trappist'], ['jupiter', 'io', 'europa', 'saturn', 'titan', 'enceladus'], ['uranus', 'neptune', 'pluto', 'betelgeuse-nova', 'sgra-fall', 'finale']];
const WALL = 1.715, TOP = 0.685, STEP = 0.168, FROM = -0.80, PITCH = 0.142, DEEP = 0.145, SIZE = 0.047;

const VERT = 'attribute vec3 color; varying vec3 vN, vW, vC, vO; void main(){ vO = position; vC = color; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
/** Paint a whole shape one color, and give it a finish: rough or shiny, metal or not. */
const paint = (g, color) => { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const lathe = (pts, n = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);

/** `env` is the shader text for the cabin's reflections, and `u` its uniforms. */
export function createShelf(app, env, u) {
  const group = new THREE.Group(), items = [], rings = createRings(1), light = { value: new THREE.Vector3(1.05, 1.15, -0.45) }; group.add(rings.mesh);
  const solid = (rough = 0.8, metal = 0, grain = 0, glowing = 0) => shader({ uniforms: { ...u, rough: { value: rough }, metal: { value: metal }, grain: { value: grain }, own: { value: glowing }, lampAt: light }, vertexShader: VERT, fragmentShader: `${env} varying vec3 vN, vW, vC, vO; uniform float rough, metal, grain, own, lamp; uniform vec3 lampAt, outside;
    vec3 film(vec3 x){ x = max(x, 0.0); return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n; vec3 c = vC; if (grain > 0.0) { vec4 a = texture(noise, vO * 7.0), b = texture(noise, vO * 26.0 + 0.3); c *= 1.0 + grain * (dot(a - 0.5, vec4(0.9, 0.9, 0.7, 0.6)) + dot(b - 0.5, vec4(0.4, 0.5, 0.7, 0.8))); n = normalize(n + grain * ((a.gba - 0.5) * 0.35 + (b.gba - 0.5) * 0.55)); }
      vec3 l = lampAt - vW; float d = length(l); l /= d; vec3 warm = vec3(1.0, 0.94, 0.86) * 1.55 * lamp; float nl = max(dot(n, l), 0.0); vec3 h = normalize(l + v); float gloss = mix(260.0, 6.0, sqrt(rough));
      vec3 amb = vec3(0.30, 0.29, 0.28) * lamp * (0.65 + 0.35 * n.y) + outside * 0.16; vec3 f0 = mix(vec3(0.04), c, metal), F = f0 + (1.0 - f0) * pow(1.0 - max(dot(n, v), 0.0), 5.0) * (1.0 - rough);
      vec3 col = c * (1.0 - metal) * (amb + warm * nl * 0.75) + F * (cabinEnv(vW, reflect(-v, n), rough) * lamp + warm * pow(max(dot(n, h), 0.0), gloss) * (1.0 - rough) * 1.6) + c * own; gl_FragColor = vec4(dither(film(col * 1.4)), 1.0);
      #include <colorspace_fragment>
    }` });
  const glass = () => shader({ transparent: true, depthWrite: false, uniforms: { ...u, lampAt: light }, vertexShader: VERT, fragmentShader: `${env} varying vec3 vN, vW, vC, vO; uniform float lamp; uniform vec3 lampAt; void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n; float f = 0.045 + 0.75 * pow(1.0 - max(dot(n, v), 0.0), 3.0); vec3 l = normalize(lampAt - vW); float s = pow(max(dot(n, normalize(l + v)), 0.0), 220.0); vec3 c = (cabinEnv(vW, reflect(-v, n), 0.08) * 1.6 + 0.10) * f * lamp + s * 1.4; gl_FragColor = vec4(pow(min(c * 1.4, 1.0), vec3(0.9)), clamp(f * 0.75 + s, 0.0, 1.0) + 0.03);\n#include <colorspace_fragment>\n}` });
  /** Slowly swirling cloud, sealed in glass. */
  const cloud = (a, b) => shader({ uniforms: { ...u, lo: { value: new THREE.Color(a) }, hi: { value: new THREE.Color(b) } }, vertexShader: VERT, fragmentShader: 'varying vec3 vN, vW, vC, vO; uniform vec3 lo, hi; uniform float lamp; void main(){ vec3 n = normalize(vN); vec3 p = vO * 7.0; p.y *= 2.2; vec3 w = (texture(noise, p * 0.6 + vec3(time * 0.02, 0.0, 0.0)).rgb - 0.5) * 0.6; float k = 0.5 + 0.75 * fbm(p + w + vec3(time * 0.03, 0.0, 0.0)); vec3 c = mix(lo, hi, clamp(k, 0.0, 1.0)) * (0.62 + 0.38 * n.y + 0.15) * lamp; gl_FragColor = vec4(dither(c), 1.0);\n#include <colorspace_fragment>\n}' });

  // The shelf itself: three boards with a strip of light under each, on a dark back plate.
  const W = PITCH * 6 + 0.02, midZ = FROM + PITCH * 2.5, dark = solid(0.55, 0.35), pale = solid(0.7), box = (w, h, d, x, y, z, m, color) => { const o = new THREE.Mesh(paint(new THREE.BoxGeometry(w, h, d), color), m); o.position.set(x, y, z); group.add(o); return o; };
  box(0.040, STEP * 3 + 0.03, W, WALL - 0.008, TOP + 0.075 - STEP, midZ, dark, '#22252a');
  SHELF.forEach((_, i) => { const y = TOP - i * STEP; box(DEEP, 0.009, W, WALL - DEEP / 2, y - 0.0045, midZ, pale, '#8a4d2b'); box(0.006, 0.022, W, WALL - DEEP - 0.003, y + 0.002, midZ, dark, '#15171a'); const strip = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.005, W - 0.03), new THREE.MeshBasicMaterial({ color: 0xfff1dc })); strip.position.set(WALL - DEEP + 0.012, y + STEP - 0.015, midZ); if (i) group.add(strip); });
  for (const s of [-1, 1]) box(DEEP + 0.004, STEP * 3 + 0.03, 0.008, WALL - DEEP / 2, TOP + 0.075 - STEP, midZ + s * (W / 2 + 0.004), dark, '#22252a');

  // ── the souvenirs, each about 9 cm tall ──
  const S = SIZE, mesh = (g, m, order) => { const o = new THREE.Mesh(g, m); if (order) o.renderOrder = order; return o; }, set = (...kids) => { const g = new THREE.Group(); g.add(...kids); return g; };
  const lump = (seed, colors, shape = {}, k = 1, rough = 0.95, grain = 1) => { const g = rockShape(seed, shape, 2), p = g.attributes.position, a = new Float32Array(p.count * 3), A = new THREE.Color(colors[0]), B = new THREE.Color(colors[1]), c = new THREE.Color(); for (let i = 0; i < p.count; i++) { const f = 0.5 + 0.28 * Math.sin(p.getX(i) * 4.1 + seed) + 0.28 * Math.sin(p.getY(i) * 5.3 + p.getZ(i) * 3.7 + seed * 2); c.copy(A).lerp(B, THREE.MathUtils.clamp(f, 0, 1)); a.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.scale(S * k, S * k, S * k); const o = mesh(g, solid(rough, 0, grain)); o.position.y = S * k * (shape.flat ? 0.38 : 0.68); return o; };
  const foot = () => mesh(paint(new THREE.CylinderGeometry(S * 0.86, S * 0.92, 0.010, 40).translate(0, 0.005, 0), '#2a2d32'), solid(0.4, 0.6));
  const onStand = (o) => { o.position.y += 0.011; return set(foot(), o); };
  const jar = (fill, level, lid = '#b7bcc2') => set(mesh(paint(lathe([[0, 0.004], [S * 0.72, 0.004], [S * 0.76, 0.012], [S * 0.76, level], [S * 0.5, level + 0.004], [0, level + 0.007]]), fill), solid(1, 0, 1)), mesh(paint(lathe([[0, 0], [S * 0.80, 0], [S * 0.84, 0.010], [S * 0.84, 0.066], [S * 0.62, 0.078]]), '#fff'), glass(), 226), mesh(paint(new THREE.CylinderGeometry(S * 0.64, S * 0.64, 0.014, 40).translate(0, 0.084, 0), lid), solid(0.35, 0.85)));
  const flask = (lo, hi) => set(mesh(paint(new THREE.SphereGeometry(S * 0.80, 40, 28).translate(0, S * 0.98, 0), '#fff'), cloud(lo, hi)), mesh(paint(lathe([[S * 0.30, 0.003], [S * 0.72, 0.012], [S * 0.93, 0.034], [S * 0.93, 0.055], [S * 0.70, 0.078], [S * 0.26, 0.091], [S * 0.24, 0.104]]), '#fff'), glass(), 226), mesh(paint(new THREE.CylinderGeometry(S * 0.27, S * 0.23, 0.016, 28).translate(0, 0.109, 0), '#8a5a3a'), solid(0.9, 0, 0.6)));
  const block = (color, k = 1) => { const g = rockShape(5, { round: 0 }, 2); g.scale(S * 0.80 * k, S * 0.95 * k, S * 0.80 * k); return mesh(paint(g, color), solid(0.12, 0, 0.35)); };
  const make = {
    mercury: () => onStand(lump(3, ['#3e3a36', '#6a635a'])), venus: () => onStand(lump(6, ['#3b2d20', '#6b4f33'], { flat: 0.45 }, 1.12)), earth: () => jar('#f4f2ec', 0.048), moon: () => onStand(lump(9, ['#6d6b67', '#a09d96'])), mars: () => jar('#a4532c', 0.050, '#8d949c'),
    trappist: () => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#23262b'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#e5674a'; g.lineWidth = 5; g.strokeRect(9, 9, 110, 110); g.fillStyle = '#f4b59e'; g.font = font(92, 600); g.textAlign = 'center'; g.fillText('?', 64, 97); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const o = new THREE.Mesh(new THREE.BoxGeometry(S * 1.35, S * 1.35, S * 1.35).translate(0, S * 0.675, 0), new THREE.MeshBasicMaterial({ map: t, color: 0xb9b9b9 })); o.rotation.y = 0.5; return o; },
    jupiter: () => flask('#b98457', '#f3e7d4'), saturn: () => flask('#c9a25f', '#f6e6bd'), uranus: () => flask('#6fc3cc', '#cdf3f2'), neptune: () => flask('#2f62c4', '#9cc3f5'),
    io: () => onStand(lump(12, ['#d8a916', '#f6e05e'], {}, 1, 0.75)), europa: () => { const o = block('#bcd9ea'), v = lump(15, ['#7a3d24', '#8f4a2c'], {}, 0.34); o.position.y = S * 0.66; v.position.set(-S * 0.42, S * 0.92, 0); return onStand(set(o, v)); },
    pluto: () => { const o = block('#e9dfcf', 0.8), frost = mesh(paint(new THREE.BoxGeometry(S * 1.7, S * 1.75, S * 1.7).translate(0, S * 0.9, 0), '#fff'), glass(), 226); o.position.y = S * 0.62; return set(foot(), o, frost); },
    titan: () => set(mesh(paint(lathe([[0, 0.004], [S * 0.56, 0.004], [S * 0.60, 0.010], [S * 0.60, 0.056], [0, 0.0565]]), '#c07a2a'), solid(0.06, 0, 0, 0.10)), mesh(paint(lathe([[0, 0], [S * 0.62, 0], [S * 0.68, 0.007], [S * 0.68, 0.066], [S * 0.30, 0.084], [S * 0.28, 0.100]]), '#fff'), glass(), 226), mesh(paint(new THREE.CylinderGeometry(S * 0.33, S * 0.33, 0.014, 28).translate(0, 0.106, 0), '#c9ccd1'), solid(0.3, 0.9))),
    enceladus: () => { // a snow globe: grains that take their time
      const n = 90, at = new Float32Array(n * 3).map(() => Math.random()), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); const snow = new THREE.Points(g, shader({ transparent: true, depthWrite: false, vertexShader: `uniform float time; varying float vA; void main(){ float y = fract(position.y - time * 0.012 * (0.6 + position.x)), r = sqrt(position.x) * 0.9, a = position.z * 6.283 + time * 0.05 + y; float h = y * 1.7 - 0.75, w = sqrt(max(1.0 - h * h, 0.0)); vec3 p = vec3(cos(a) * r * w, h, sin(a) * r * w) * ${(S * 0.86).toFixed(4)} + vec3(0.0, ${(S * 1.12).toFixed(4)}, 0.0); vA = smoothstep(0.0, 0.08, y) * smoothstep(1.0, 0.92, y); vec4 q = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(projectionMatrix[1][1] * 1.5 / -q.z, 1.2, 5.0); gl_Position = projectionMatrix * q; }`, fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(1.0, 0.3, r) * vA);\n#include <colorspace_fragment>\n}' })); snow.frustumCulled = false; snow.renderOrder = 225;
      const ground = mesh(paint(new THREE.SphereGeometry(S * 0.88, 32, 12, 0, 6.2832, 2.05, 1.0).translate(0, S * 1.12, 0), '#eef4f8'), solid(1, 0, 0.4)); ground.material.side = THREE.DoubleSide; const hill = lump(4, ['#dfe9f0', '#ffffff'], {}, 0.42); hill.position.set(S * 0.1, S * 0.72, 0); return set(mesh(paint(lathe([[0, 0], [S * 0.86, 0], [S * 0.86, 0.008], [S * 0.70, 0.020], [0, 0.020]]), '#3a5a72'), solid(0.4, 0.3)), ground, hill, snow, mesh(paint(new THREE.SphereGeometry(S * 0.93, 40, 28).translate(0, S * 1.12, 0), '#fff'), glass(), 226)); },
    'betelgeuse-nova': () => { const g = new THREE.BufferGeometry(), n = 240, p = [], c = []; for (let i = 0; i < n; i++) { const z = Math.random() * 2 - 1, t = Math.random() * 6.283, r = Math.cbrt(Math.random()) * S * 0.62, h = Math.sqrt(1 - z * z), k = Math.random(); p.push(h * Math.cos(t) * r, z * r + S, h * Math.sin(t) * r); c.push(1, 0.55 + 0.4 * k, 0.25 + 0.7 * k * k); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); const dust = new THREE.Points(g, shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `uniform float time; attribute vec3 color; varying vec3 vC; void main(){ float a = time * 0.15; mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a)); vec3 q = position; q.xz = m * q.xz; vC = color * (0.55 + 0.45 * sin(time * 0.9 + position.x * 900.0)); vec4 v = modelViewMatrix * vec4(q, 1.0); gl_PointSize = clamp(projectionMatrix[1][1] * 1.9 / -v.z, 1.3, 7.0); gl_Position = projectionMatrix * v; }`, fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * smoothstep(1.0, 0.1, r), 1.0);\n#include <colorspace_fragment>\n}' })); dust.frustumCulled = false; dust.renderOrder = 225; return set(foot(), dust, mesh(paint(new THREE.SphereGeometry(S * 0.86, 40, 28).translate(0, S, 0), '#fff'), glass(), 226)); },
    finale: () => { // a golden globe with a ring, on a black foot
      const gold = solid(0.30, 0.55, 0, 0.10), part = (g, order) => mesh(paint(g, '#eaa93f'), gold, order), globe = part(new THREE.SphereGeometry(S * 0.44, 40, 28)), halo = part(new THREE.TorusGeometry(S * 0.70, S * 0.045, 14, 72).rotateX(Math.PI / 2)); halo.scale.y = 0.6; const top = new THREE.Group(); top.add(globe, halo); top.rotation.set(0.35, 0, 0.42); top.position.y = S * 1.62; return set(mesh(paint(lathe([[0, 0], [S * 0.66, 0], [S * 0.66, 0.016], [S * 0.56, 0.021], [0, 0.021]]), '#17181b'), solid(0.25, 0.4)), part(lathe([[S * 0.44, 0.021], [S * 0.42, 0.027], [S * 0.16, 0.034], [S * 0.10, 0.046], [S * 0.17, 0.053], [0, 0.056]])), top); },
    'sgra-fall': () => set(foot(), mesh(paint(lathe([[S * 0.80, 0.010], [S * 0.80, 0.050], [S * 0.72, 0.070], [S * 0.50, 0.086], [S * 0.22, 0.094], [0, 0.096]]), '#fff'), glass(), 226)),
  };

  // Where something is still missing there is a faint outline, so that you can see how much is left to bring home.
  const outline = new THREE.InstancedMesh(new THREE.RingGeometry(0.030, 0.0335, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fd8e8, transparent: true, opacity: 0.55, depthWrite: false }), ALL_TRIPS.length + 1); outline.frustumCulled = false; outline.renderOrder = 220; group.add(outline);
  // A card that names what you point at.
  const card = document.createElement('canvas'); card.width = 1024; card.height = 256; const tex = new THREE.CanvasTexture(card); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.18), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0 })); sign.renderOrder = 330; sign.visible = false; group.add(sign); let written = null;
  function write(it) {
    if (written === it) return; written = it; const g = card.getContext('2d'); g.clearRect(0, 0, 1024, 256); g.font = font(40); const note = it.trip.souvenir.note, long = g.measureText(note).width, most = long > 900 ? (long / Math.ceil(long / 900)) * 1.12 : 900, lines = []; let line = ''; for (const w of note.split(' ')) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > most && line) { lines.push(line); line = w; } else line = t; } lines.push(line); // lines of about the same length
    g.font = font(58, 500); const wide = Math.max(g.measureText(it.trip.souvenir.name).width, ...lines.map((l) => { g.font = font(40); return g.measureText(l).width; })) + 90, tall = 104 + lines.length * 50; g.fillStyle = 'rgba(12,13,15,.88)'; g.beginPath(); g.roundRect((1024 - wide) / 2, 4, wide, tall, 30); g.fill(); g.textAlign = 'center'; g.fillStyle = INK; g.font = font(58, 500); g.fillText(it.trip.souvenir.name, 512, 72); g.fillStyle = SOFT; g.font = font(40); lines.forEach((l, i) => g.fillText(l, 512, 128 + i * 50)); tex.needsUpdate = true;
  }

  let hover = null, clock = 0, shown = null; const v = new THREE.Vector3(), eye = new THREE.Vector3(), m4 = new THREE.Matrix4();
  SHELF.forEach((row, r) => row.forEach((key, i) => {
    const trip = key === FINALE?.key ? FINALE : ALL_TRIPS.find((t) => t.key === key); if (!trip) return; const home = new THREE.Vector3(WALL - DEEP * 0.52, TOP - r * STEP, FROM + (i + (6 - row.length) / 2) * PITCH);
    const it = { trip, home, body: null, pos: home.clone(), radius: 0.052, mode: 'shelf', by: null, pull: 0, from: new THREE.Vector3(), born: -9, base: home.clone(),
      grab(s) { if (shown && shown !== it) put(shown); it.mode = 'held'; it.by = s; it.pull = 0; it.from.copy(it.base); shown = it; }, release() { if (it.mode === 'held') put(it); }, tap() { fx.press(); if (shown === it) put(it); else { if (shown) put(shown); it.mode = 'show'; it.pull = 0; it.from.copy(it.base); shown = it; } } };
    items.push(it);
  }));
  function put(it) { it.mode = 'back'; it.pull = 0; it.from.copy(it.base); if (shown === it) shown = null; }
  function stock() { items.forEach((it, i) => { const have = progress.been(it.trip); if (have && !it.body) { it.body = make[it.trip.key](); it.body.rotation.y = -Math.PI / 2 + 0.3; group.add(it.body); } m4.makeTranslation(it.home.x, it.home.y + 0.002, it.home.z); if (have) m4.scale(v.setScalar(0)); outline.setMatrixAt(i, m4); }); outline.instanceMatrix.needsUpdate = true; } stock();

  return {
    group, items, refresh: stock, arrive(trips) { stock(); trips.forEach((t, i) => { const it = items.find((x) => x.trip === t); if (it) it.born = clock + 1 + i * 0.12; }); },
    things: {
      pick: (o, d, tol, hand) => pickThing(items.filter((i) => i.body && i.mode !== 'held'), o, d, tol * 0.6, hand),
      setHover(t) { if (t === hover) return false; hover = t; return !!t; },
    },
    update(dt, camera) {
      clock += dt; camera.getWorldPosition(eye);
      for (const it of items) if (it.body) {
        it.pull = Math.min(1, it.pull + dt * (it.mode === 'held' ? 5 : 2.2)); const e = it.pull * it.pull * (3 - 2 * it.pull);
        if (it.mode === 'held') { v.copy(it.by.at); v.y -= 0.045; it.base.lerpVectors(it.from, v, e); it.body.rotation.y += dt * 0.15; } else if (it.mode === 'show') { camera.getWorldDirection(v); v.multiplyScalar(0.62).add(eye); v.y -= 0.075; it.base.lerpVectors(it.from, v, e); it.body.rotation.y += dt * 0.6; } else if (it.mode === 'back') { it.base.lerpVectors(it.from, it.home, e); if (it.pull >= 1) it.mode = 'shelf'; }
        it.body.position.copy(it.base); it.pos.copy(it.base); it.pos.y += 0.045; const t = clock - it.born; it.body.scale.setScalar(it.born > 0 && t < 0.7 ? Math.max(0.001, t < 0 ? 0 : 1 - (1 - t / 0.7) ** 3) : 1); it.body.visible = !(it.born > 0 && t < 0);
      }
      const about = shown ?? hover; if (about) { write(about); const d = about.pos.distanceTo(eye), k = Math.min(1.25, 0.55 + d * 0.42); sign.scale.setScalar(k); sign.position.copy(about.pos); sign.position.y += 0.075 + 0.09 * k; sign.position.addScaledVector(v.copy(eye).sub(about.pos).normalize(), 0.09); sign.quaternion.copy(camera.quaternion); if (app.inXR) sign.lookAt(eye); }
      const o = sign.material; o.opacity += ((about ? 1 : 0) - o.opacity) * Math.min(1, dt * 10); sign.visible = o.opacity > 0.01; rings.set(0, hover?.pos ?? eye, 0.075, hover && hover !== shown ? 0.55 : 0, 0.002);
    },
  };
}
