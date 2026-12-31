// The star map aboard the ship: a small glowing model of everywhere you can go.
// Planets circle the Sun in a disc tipped toward you, held clear above the dashboard; far-off places float in an arc over it.
import { THREE, shader, loadTexture } from './gl.js';
import { PLACES } from './destinations.js';
import { progress } from './progress.js';
import { font, lock } from './panel.js';

const LW = 512, LH = 176, LETTER = 50;
// Everything below is measured in the map's own units. It hangs near enough to fit under the canopy, and SIZE makes up for that.
const SIZE = 0.76, AWAY = 1.26, TABLE = [0.842, -1.66];
// Radius of the orbit, size of the globe, cell in assets/tex/orrery.jpg, and where on its orbit it
// sits: once for wide views and once for narrow ones, chosen so that no two names overlap and,
// in the headset, so that no two places line up when you point from the hip.
const ORBITS = { mercury: [0.17, 0.016, 0, 6.11, 3.08], venus: [0.235, 0.024, 1, 3.88, 0.55], earth: [0.31, 0.026, 2, 2.90, 5.54], mars: [0.385, 0.020, 3, 5.85, 3.91], jupiter: [0.475, 0.056, 4, 2.67, 2.10], saturn: [0.57, 0.046, 5, 0.70, 0.00], uranus: [0.655, 0.036, 6, 2.86, 5.65], neptune: [0.735, 0.035, 7, 5.75, 3.50], pluto: [0.81, 0.015, 9, 0.70, 1.40] };
const FAR = ['trappist', 'proxima', 'betelgeuse', 'pulsar', 'crab', 'pillars', 'cygnus', 'sgra', 'm87', 'milkyway'];
const a = new THREE.Vector3(), eye = new THREE.Vector3(), GLOW = new THREE.Color(0.45, 0.85, 1.0);

export function createHolomap(app) {
  const group = new THREE.Group(), disc = new THREE.Group(); group.position.set(0, 1.77, -AWAY); group.scale.setScalar(SIZE); group.add(disc);
  const items = [], show = { value: 0 }, narrow = () => !app.inXR && app.camera.aspect < 0.8, square = () => !app.inXR && !narrow() && app.camera.aspect < 1.25, atlas = { value: null }; let hover = null, wasNarrow = null, wasSquare = null, last = '';
  loadTexture('orrery').then((t) => { atlas.value = t; });
  const VERT = 'varying vec3 vN, vP; varying vec2 vUv; void main(){ vUv = uv; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  const see = { transparent: true, depthWrite: false }, additive = { ...see, blending: THREE.AdditiveBlending };

  // Light rising from the table, and the orbits.
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.15, 0.34, 64, 1, true).translate(0, 0.17, 0), shader({ ...additive, side: THREE.DoubleSide, uniforms: { show, col: { value: GLOW } }, vertexShader: 'varying float h; varying vec3 vP; void main(){ h = position.y; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float show; uniform vec3 col; varying float h; varying vec3 vP; void main(){ float k = smoothstep(0.34, 0.0, h); float s = 0.75 + 0.25 * fbm(vec3(atan(vP.x, vP.z) * 0.8, 0.0, time * 0.05)); gl_FragColor = vec4(col * k * s * 0.10 * show, 1.0);\n#include <colorspace_fragment>\n}' })); cone.renderOrder = 210; cone.position.set(0, ...TABLE);
  const plate = new THREE.Mesh(new THREE.CircleGeometry(0.90, 96).rotateX(-Math.PI / 2), shader({ ...see, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: { show, col: { value: GLOW }, orbits: { value: Object.values(ORBITS).map((o) => o[0]) } }, vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float show, orbits[9]; uniform vec3 col; varying vec2 p; void main(){ float r = length(p), w = fwidth(r), ink = 0.0; for (int i = 0; i < 9; i++) ink += smoothstep(w * 1.2 + 0.0012, 0.0, abs(r - orbits[i])) * 0.42;
      ink += 0.05 * (1.0 - smoothstep(0.0, 0.9, r)); float edge = 1.0 - smoothstep(0.80, 0.90, r); gl_FragColor = vec4(col * ink * edge * show, 0.55 * edge * show); // on dark glass, so that nothing behind it competes
      #include <colorspace_fragment>
      }` })); plate.renderOrder = 211; disc.add(plate);

  const ball = new THREE.SphereGeometry(1, 40, 24), card = new THREE.PlaneGeometry(2, 2), tag = new THREE.PlaneGeometry(LW / LETTER, LH / LETTER);
  function make(d) {
    const o = ORBITS[d.id] ?? (d.id === 'moon' ? [0, 0.011, 8] : null), u = { show, hot: { value: 0 }, lit: { value: d.locked ? 0.42 : 1 }, col: { value: new THREE.Color(d.color) } }; let body;
    if (o) {
      body = new THREE.Mesh(ball, shader({ uniforms: { ...u, atlas, cell: { value: new THREE.Vector2(o[2] % 5, 1 - Math.floor(o[2] / 5)) }, sun: { value: new THREE.Vector3() } }, transparent: true, vertexShader: VERT,
        fragmentShader: `uniform sampler2D atlas; uniform vec2 cell; uniform vec3 sun; uniform float show, hot, lit; varying vec3 vN, vP; varying vec2 vUv; void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vP); vec2 q = vec2(clamp(vUv.x, 0.004, 0.996), clamp(vUv.y, 0.01, 0.99)); vec3 c = texture2D(atlas, (cell + q) / vec2(5.0, 2.0)).rgb;
          float l = 0.42 + 0.75 * max(dot(n, normalize(sun - vP)), 0.0), f = pow(1.0 - max(dot(n, v), 0.0), 2.5); gl_FragColor = vec4(knee((c * l * (1.15 + 0.5 * hot) + vec3(0.45, 0.85, 1.0) * f * (0.45 + 0.6 * hot)) * lit), show);
          #include <colorspace_fragment>
          }` })); body.renderOrder = 212;
    } else {
      const map = new THREE.TextureLoader().load(`assets/thumbs/${d.id}.jpg`); map.colorSpace = THREE.SRGBColorSpace;
      body = new THREE.Mesh(card, shader({ ...see, depthTest: false, uniforms: { ...u, map: { value: map } }, vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D map; uniform float show, hot, lit; varying vec2 q; void main(){ float r = length(q); vec3 c = texture2D(map, 0.5 + q * vec2(0.40, 0.55)).rgb; float w = fwidth(r); c = c * smoothstep(1.0, 0.70, r) * (1.2 + 0.5 * hot) * lit + vec3(0.45, 0.85, 1.0) * (0.10 + 0.35 * smoothstep(0.80, 0.98, r)) * (0.5 + 0.8 * hot); gl_FragColor = vec4(c, show * 0.94 * smoothstep(1.0, 1.0 - 2.0 * w, r)); // a bead of dark glass, so it reads against bright Earth
          #include <colorspace_fragment>
          }` })); body.renderOrder = 212;
    }
    if (d.id === 'saturn') loadTexture('rings_saturn', { ext: 'png', wrap: false }).then((map) => { const ring = new THREE.Mesh(new THREE.RingGeometry(1.24, 2.33, 64).rotateX(-Math.PI / 2), shader({ ...see, side: THREE.DoubleSide, uniforms: { map: { value: map }, show }, vertexShader: 'varying float r; void main(){ r = length(position.xz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform sampler2D map; uniform float show; varying float r; void main(){ vec4 c = texture2D(map, vec2((r - 1.236) / 1.091, 0.5)); gl_FragColor = vec4(c.rgb, c.a * show);\n#include <colorspace_fragment>\n}' })); ring.rotation.set(0.42, 0, 0.16); ring.renderOrder = 213; body.add(ring); });
    const canvas = document.createElement('canvas'); canvas.width = LW; canvas.height = LH; const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const label = new THREE.Mesh(tag, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0 })); label.renderOrder = 214;
    const halo = new THREE.Mesh(card, shader({ ...additive, depthTest: false, uniforms: u, vertexShader: 'varying vec2 q; void main(){ q = position.xy * 1.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float show, hot; uniform vec3 col; varying vec2 q; void main(){ float r = length(q), w = fwidth(r); float k = smoothstep(0.05 + w, 0.05 - w, abs(r - 1.22)) * hot; gl_FragColor = vec4(mix(vec3(1.0), col, 0.4) * k * show, 1.0);\n#include <colorspace_fragment>\n}' })); halo.renderOrder = 213;
    (o ? disc : group).add(body); group.add(label, halo);
    const it = { dest: d, orbit: o, body, label, halo, u, canvas, tex, size: o ? o[1] : d.id === 'sun' ? 0.072 : 0.088, pos: new THREE.Vector3(), angle: 0.02, seen: true, side: d.id === 'moon', go: () => app.go(d.id) };
    items.push(it); return it;
  }
  PLACES.forEach(make);

  function paint() {
    for (const it of items) {
      const g = it.canvas.getContext('2d'), d = it.dest, n = progress.countFor(d); g.clearRect(0, 0, LW, LH); g.textAlign = it.side ? 'right' : 'center'; g.shadowColor = 'rgba(0,0,0,.95)'; g.shadowBlur = 12; g.fillStyle = d.locked ? 'rgba(255,255,255,.72)' : '#fff'; const x = it.side ? LW - 8 : LW / 2;
      const flags = d.trips.filter(progress.been).length, words = d.name.split(' '), rows = d.name.length > 12 && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [d.name];
      g.font = font(LETTER - 4, 500); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 9; g.lineJoin = 'round'; rows.forEach((r, i) => g.strokeText(r, x, 44 + i * 48)); rows.forEach((r, i) => g.fillText(r, x, 44 + i * 48)); const y = 44 + (rows.length - 1) * 48 + 32, w = 26, x0 = it.side ? x - 10 - (d.scans.length - 1) * w - flags * 30 : x - (d.scans.length - 1) * w * 0.5 - flags * 15;
      if (d.locked) lock(g, x, y - 4, 0.72, 'rgba(255,255,255,.72)');
      for (let k = 0; k < d.scans.length; k++) { g.beginPath(); g.arc(x0 + k * w, y, 7, 0, 7); g.lineWidth = 3; g.strokeStyle = g.fillStyle = k < n ? d.color : 'rgba(255,255,255,.65)'; if (k < n) g.fill(); else g.stroke(); }
      for (let k = 0; k < flags; k++) { const f = x0 + d.scans.length * w + 2 + k * 29; g.fillStyle = d.color; g.fillRect(f, y - 14, 3.5, 25); g.beginPath(); g.moveTo(f + 3, y - 14); g.lineTo(f + 22, y - 7); g.lineTo(f + 3, y); g.fill(); } // a flag for every landing
      it.tex.needsUpdate = true;
    }
  }
  function layout() {
    const n = narrow(), zigzag = square() ? 0.10 : 0; wasNarrow = n; wasSquare = !!zigzag; disc.rotation.x = n ? 0.85 : 0.68; disc.position.y = n ? 0.10 : 0; // a tall window shows it more from above
    for (const it of items) {
      const o = it.orbit, p = it.body.position;
      if (it.dest.id === 'moon') continue; if (it.dest.id === 'sun') { p.set(0, 0, 0); continue; }
      if (o) { const t = o[n ? 4 : 3]; p.set(o[0] * Math.cos(t), 0, o[0] * Math.sin(t)); continue; }
      const i = FAR.indexOf(it.dest.id); // one arc of ten, staggered where names are tight, or three short rows in a tall window
      if (!n) { const t = ((i - 4.5) / 4.5) * 0.62; p.set(Math.sin(t) * 1.92, 0.60 - Math.abs(t) * 0.09 + (i % 2) * zigzag, 1.66 - Math.cos(t) * 1.98); } else { const r = i < 3 ? 0 : i < 7 ? 1 : 2, t = r === 1 ? i - 4.5 : i - (r ? 8 : 1); p.set(t * 0.40, 0.85 + r * 0.345, -0.22); }
    }
    const e = items.find((i) => i.dest.id === 'earth').body.position, m = items.find((i) => i.dest.id === 'moon').body.position; m.copy(e); m.x -= 0.045; m.y += 0.050;
  }
  paint();

  return {
    group, items, cone,
    /** Hang the map level with whoever is looking, but never down among the dashboard's lights. */
    setEye(y) { group.position.y = 1.77 + THREE.MathUtils.clamp(y - 1.6, -0.62, 0.2) * 0.74; },
    refresh() { const now = items.map((i) => `${progress.countFor(i.dest)}${i.dest.trips.map((t) => +progress.been(t))}`).join(); if (now !== last) { last = now; paint(); } },
    setHover(i) { if (i === hover) return false; hover = i; return !!i; },
    /** The place nearest to a pointing ray, or null. Tolerance in radians. */
    pick(origin, dir, tolerance) {
      let best = null, score = 1; if (show.value < 0.5) return null;
      for (const it of items) {
        a.copy(it.pos).sub(origin).normalize(); let off = Math.acos(Math.min(1, a.dot(dir))) / Math.max(tolerance * 0.8, it.angle * 1.3);
        a.copy(it.label.position); group.localToWorld(a); a.sub(origin).normalize(); off = Math.min(off, 0.25 + Math.acos(Math.min(1, a.dot(dir))) / Math.max(tolerance * 0.8, 0.026)); // names count too
        if (off < score) { score = off; best = it; }
      }
      return best;
    },
    update(dt, camera) {
      if (wasNarrow !== narrow() || wasSquare !== square()) layout(); show.value += ((app.busy || app.mapOpen ? 0 : 1) - show.value) * Math.min(1, dt * (app.busy ? 5 : 1.8)); disc.scale.setScalar((0.55 + 0.45 * show.value) * (wasNarrow ? 0.93 : 1)); group.updateWorldMatrix(true, true); camera.getWorldPosition(eye);
      const flat = !app.inXR, letter = flat ? Math.max(wasNarrow ? 0 : 0.0185, ((wasNarrow ? 12.8 : 13.5) * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / (app.renderer.domElement.clientHeight || 700)) : 0.022, sun = items.find((i) => i.dest.id === 'sun').pos;
      for (const it of items) {
        it.body.getWorldPosition(it.pos); const dist = it.pos.distanceTo(eye) / SIZE, hot = it.u.hot.value += ((it === hover ? 1 : 0) - it.u.hot.value) * Math.min(1, dt * 12), size = it.size * (1 + 0.25 * hot); it.angle = size / dist; it.body.scale.setScalar(size);
        if (it.orbit) { it.body.rotation.y += dt * 0.25; it.body.material.uniforms.sun.value.copy(sun); } else it.body.quaternion.copy(camera.quaternion);
        const L = it.label, k = dist * letter * (1 + (flat ? 0.12 : 0.34) * hot); L.quaternion.copy(camera.quaternion); if (!flat) { a.copy(it.pos); L.position.copy(it.pos); L.lookAt(eye); it.halo.lookAt(eye); if (!it.orbit) it.body.lookAt(eye); } else it.halo.quaternion.copy(L.quaternion);
        L.position.copy(it.pos); group.worldToLocal(L.position); it.halo.position.copy(L.position); it.halo.scale.setScalar(Math.max(size, dist * 0.012) * 1.5);
        a.set(it.side ? -size - (k * LW) / LETTER / 2 - dist * 0.004 : 0, it.side ? -(k * 0.9) : -(size * (it.orbit ? 1.12 : 0.92) + (k * LH) / LETTER / 2 + dist * 0.002), 0).applyQuaternion(L.quaternion); L.position.add(a); L.scale.setScalar(k); L.material.opacity = show.value * (0.86 + 0.14 * hot);
      }
    },
  };
}
