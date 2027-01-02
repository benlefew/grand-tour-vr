// Things to throw. On solid worlds there are loose rocks to pick up; where
// there is only cloud, a small probe to drop. They move under the real gravity
// and air of each world, and you get to compare the throw with one on Earth.
import { THREE, shader, shared } from './gl.js';
import { fx } from './audio.js';

export const EARTH = { g: 9.81, air: 1.2 };
const THROW = { speed: 10, up: 35 };                         // a throw from the screen: always the same, so that worlds can be compared
const REACH = 0.17, TRAIL = 90, GRAINS = 70, PUFFS = 4, UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4();

// ── the physics, free of any graphics so that it can be tested ───────────

/** How strongly air slows a ball: the k in a = -k v², in 1/m. Drag coefficient one half. */
export const dragOf = (air, density, radius) => (0.1875 * air) / (radius * density);
/** One small step of flight. Air slows the rock, and also carries a little of its weight. */
export function fly(p, v, dt, g, k, float) {
  const s = Math.hypot(v.x, v.y, v.z), f = 1 / (1 + k * s * dt); v.y -= g * (1 - float) * dt; v.x *= f; v.y *= f; v.z *= f;
  p.x += v.x * dt; p.y += v.y * dt + 0.5 * g * (1 - float) * dt * dt; p.z += v.z * dt;
}
/** The same throw over level ground `drop` metres below the hand: seconds in the air, and how far. */
export function throwOn({ g, air = 0 }, v0, drop, density, radius) {
  const p = { x: 0, y: drop, z: 0 }, v = { ...v0 }, k = dragOf(air, density, radius), dt = Math.min(0.01, 0.02 / g); let t = 0;
  while (p.y > 0 && t < 900) { fly(p, v, dt, g, k, air / density); t += dt; }
  return { time: t, far: Math.hypot(p.x, p.z) };
}
/** Going down through a giant planet. `p` is the pressure, in Earth atmospheres. The deeper, the hotter. */
export function descent({ warm, cp }, g, p) { const kelvin = warm * p ** 0.3; return { celsius: kelvin - 273.15, km: (cp * (kelvin - warm)) / g / 1000 }; }

/** Height of the ground anywhere around you, worked out from the landscape's distances. */
export function groundOf(l, eye = 1.6) {
  const n = l.rows, made = new Map();
  const column = (j) => { j = ((j % l.cols) + l.cols) % l.cols; if (!made.has(j)) { const r = new Float32Array(n), y = new Float32Array(n); for (let i = 0; i < n; i++) { const e = (l.el[i] * Math.PI) / 180, d = 0.5 * 4000 ** (l.near[i * l.cols + j] / 65535); r[i] = Math.cos(e) * d; y[i] = eye + Math.sin(e) * d; } made.set(j, { r, y, j }); } return made.get(j); };
  const along = (col, far) => { for (let i = 1; i < n; i++) if (col.r[i] >= far) { const r0 = col.r[i - 1], r1 = col.r[i], gap = r1 - r0; if (gap > Math.max(1.5, r0 * 0.3)) return [col.y[i], i]; const t = gap > 1e-6 ? (far - r0) / gap : 1; return [col.y[i - 1] + (col.y[i] - col.y[i - 1]) * Math.min(1, Math.max(0, t)), i]; } return [col.y[n - 1] > eye ? col.y[0] : col.y[n - 1], n - 1]; }; // past a hidden dip, use the far side of it
  const at = (x, z) => { const f = (Math.atan2(x, -z) / (2 * Math.PI) + 0.5) * l.cols, j = Math.floor(f), t = f - j, far = Math.hypot(x, z); return [column(j), column(j + 1), t, far]; };
  return {
    height(x, z) { const [u, w, t, far] = at(x, z), h = along(u, far)[0], k = along(w, far)[0]; return Math.abs(h - k) > 1.5 ? Math.min(h, k) : h + (k - h) * t; },
    /** Is there liquid here? */
    wet(x, z) { const [u, , , far] = at(x, z), i = along(u, far)[1]; return l.wet[i * l.cols + u.j] > 120; },
  };
}

// ── looks ────────────────────────────────────────────────────────────────

/** A material lit by the landscape itself and by its one sun, like the ship outside. */
export function placeMaterial({ envMap, fill, sun, light }, { rock, ...rest } = {}) {
  const mat = new THREE.MeshStandardMaterial({ envMap, envMapIntensity: fill, roughness: 0.95, metalness: 0, ...rest }), u = { sunDir: { value: sun ?? UP }, sunCol: { value: new THREE.Color(...(sun ? light : [0, 0, 0])) }, noise: shared.noise, dark: { value: new THREE.Color(rock?.colors[0] ?? '#888') }, pale: { value: new THREE.Color(rock?.colors[1] ?? '#ccc') } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); const swap = (from, to, k = 'fragmentShader') => { s[k] = s[k].replace(`#include <${from}>`, to); };
    swap('common', '#include <common>\nvarying vec3 vRock;', 'vertexShader'); swap('begin_vertex', '#include <begin_vertex>\nvRock = position;', 'vertexShader');
    swap('common', `#include <common>\nprecision highp sampler3D; uniform sampler3D noise; uniform vec3 sunDir, sunCol, dark, pale; varying vec3 vRock;
      vec3 filmic(vec3 x){ x = max(x, 0.0); return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }`);
    if (rock) {
      swap('color_fragment', 'vec4 big = texture(noise, vRock * 0.33 + 0.2), tiny = texture(noise, vRock * 1.7); float mark = dot(big - 0.5, vec4(1.5, 1.0, 0.8, 0.5)) + dot(tiny - 0.5, vec4(0.5, 0.5, 0.6, 0.6)); diffuseColor.rgb = mix(dark, pale, smoothstep(-0.55, 0.55, mark)) * (0.90 + 0.35 * (tiny.a - 0.5));');
      swap('normal_fragment_maps', 'normal = normalize(normal + mat3(viewMatrix) * ((texture(noise, vRock * 0.9).gba - 0.5) * 0.55 + (texture(noise, vRock * 2.6 + 0.4).gba - 0.5) * 0.45));');
    }
    swap('lights_fragment_begin', `vec3 geometryPosition = -vViewPosition, geometryNormal = normal, geometryViewDir = normalize(vViewPosition), geometryClearcoatNormal = vec3(0.0);
      material.dfg = textureLod(dfgLUT, vec2(material.roughness, saturate(dot(normal, geometryViewDir))), 0.0).rg; material.multiScatteringCompensation = 1.0 + material.specularColorBlended * (1.0 / (material.dfg.x + material.dfg.y) - 1.0);
      IncidentLight sunLight; sunLight.direction = normalize((viewMatrix * vec4(sunDir, 0.0)).xyz); sunLight.color = sunCol; sunLight.visible = true;
      RE_Direct(sunLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight); vec3 iblIrradiance = vec3(0.0), irradiance = vec3(0.0), radiance = vec3(0.0), clearcoatRadiance = vec3(0.0);`);
    swap('opaque_fragment', '#include <opaque_fragment>\ngl_FragColor.rgb = filmic(gl_FragColor.rgb);');
  };
  mat.customProgramCacheKey = () => (rock ? 'thing-rock' : 'thing'); return mat;
}

/** A broken lump, or a worn pebble. About one unit in radius. */
export function rockShape(seed, { round = 0, flat = 0 } = {}, detail = 4) {
  let s = seed * 7919 + 13; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), g = new THREE.IcosahedronGeometry(1, detail * 2 + 3), p = g.attributes.position, cuts = [];
  for (let i = 0; i < 13; i++) { const z = rnd() * 2 - 1, t = rnd() * 6.283, h = Math.sqrt(1 - z * z); cuts.push([new THREE.Vector3(h * Math.cos(t), z, h * Math.sin(t)), 0.66 + rnd() * 0.30]); }
  const wob = [0, 1, 2, 3, 4].map(() => [new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(5), rnd() * 6.283]), size = [1, (0.80 - 0.1 * rnd()) * (1 - flat), 0.86 + rnd() * 0.2];
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i).normalize(); let r = 1; for (const [n, d] of cuts) { const k = a.dot(n); if (k > 0.05) r = Math.min(r, d / k); }
    r = r + (0.95 - r) * round; for (const [n, o] of wob) r += 0.025 * Math.sin(a.dot(n) + o); a.multiplyScalar(r); p.setXYZ(i, a.x * size[0], a.y * size[1], a.z * size[2]);
  }
  // Average normals where points meet, so that broken faces stay flat but have worn edges.
  g.computeVertexNormals(); const sum = new Map(), key = (i) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const k = key(i); if (!sum.has(k)) sum.set(k, new THREE.Vector3()); sum.get(k).add(b.fromBufferAttribute(n, i)); } for (let i = 0; i < p.count; i++) { b.copy(sum.get(key(i))).normalize(); n.setXYZ(i, b.x, b.y, b.z); }
  g.deleteAttribute('uv'); return g;
}

/** Rings that point out what can be picked up, and keep a far-off rock in sight. */
export function createRings(n) {
  const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2), at = new Float32Array(n * 4), look = new Float32Array(n * 2); g.index = plane.index; g.setAttribute('position', plane.attributes.position); g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('look', new THREE.InstancedBufferAttribute(look, 2));
  const mesh = new THREE.Mesh(g, shader({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec4 at; attribute vec2 look; varying vec2 vQ, vL; void main(){ vQ = position.xy * 1.35; vL = look; vec4 p = viewMatrix * vec4(at.xyz, 1.0); p.xy += vQ * max(at.w, -p.z * look.y); gl_Position = projectionMatrix * p; if (look.x < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
    fragmentShader: 'varying vec2 vQ, vL; void main(){ float r = length(vQ), w = fwidth(r) * 0.9 + 0.02; gl_FragColor = vec4(vec3(0.80, 0.93, 1.0) * smoothstep(w, 0.0, abs(r - 1.0)) * vL.x, 1.0);\n#include <colorspace_fragment>\n}' })); mesh.frustumCulled = false; mesh.renderOrder = 60;
  return { mesh, set(i, p, radius, alpha, least = 0.007) { at.set([p.x, p.y, p.z, radius], i * 4); look.set([alpha, least], i * 2); g.attributes.at.needsUpdate = g.attributes.look.needsUpdate = true; } };
}

/** Find the thing a ray or a hand means. `least` is how far off, in radians, still counts. */
export function pickThing(list, origin, dir, least, hand) {
  let best = null, score = Infinity;
  for (const t of list) {
    if (hand && t.pos.distanceTo(hand) < REACH) { const s = t.pos.distanceTo(hand) - 1; if (s < score) { score = s; best = t; } continue; }
    a.copy(t.pos).sub(origin); const d = a.length(), off = Math.acos(THREE.MathUtils.clamp(a.dot(dir) / d, -1, 1)); if (off < least + t.radius / d && off < score) { score = off; best = t; }
  }
  return best;
}

/** How fast a hand was moving when it let go: the best tenth of a second, so that a late release still counts. */
export function handSpeed(track, out) {
  out.set(0, 0, 0); for (let i = 0; i + 1 < track.length; i++) for (let j = Math.min(track.length - 1, i + 4); j > i; j--) { const dt = track[j].t - track[i].t; if (dt < 0.02 || track[track.length - 1].t - track[j].t > 0.06) continue; b.copy(track[j].p).sub(track[i].p).divideScalar(dt); if (b.lengthSq() > out.lengthSq()) out.copy(b); break; }
  return out;
}

const round = (v) => (v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString('en-US')), secs = (t) => (t < 60 ? `${t.toFixed(1)} s` : `${Math.floor(t / 60)} min ${Math.round(t % 60)} s`);

/** Rocks for a solid world. `ground` tells the height, `look` lights them, `ship` is something to hit. */
export function createRocks({ app, place, ground, look, sun, airless, ship, splash }) {
  const w = place.ground, { rock } = w, group = new THREE.Group(), name = place.name.split(',')[0], home = place.base.id === 'earth' && place.key === 'earth', soundSpeed = w.sound, buoy = (w.air ?? 0) / rock.density;
  const mat = placeMaterial(look, { rock, roughness: 1 - (rock.shine ?? 0.05) }), shapes = [1, 2, 3, 4].map((s) => rockShape(s, rock));
  // Where fresh rocks lie: an arc around your feet, and a few farther out where a screen can see them.
  const slots = [[-27, 1.5, 0.050], [24, 1.45, 0.046], [44, 1.35, 0.055], [66, 1.6, 0.060], [-62, 1.5, 0.045], [-14, 4.1, 0.085], [-3, 3.7, 0.075], [9, 4.4, 0.090]].map(([deg, r, size]) => { const t = (deg * Math.PI) / 180, x = Math.sin(t) * r, z = -Math.cos(t) * r; return { x, z, size, y: ground.height(x, z) }; });
  const rocks = [], rings = createRings(16), COUNT = 14; group.add(rings.mesh);

  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), shader({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute float dark; varying vec2 vQ; varying float vA; void main(){ vQ = position.xz; vA = dark; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec2 vQ; varying float vA; void main(){ float r = length(vQ); gl_FragColor = vec4(vec3(0.0), vA * smoothstep(1.0, ${airless ? '0.78' : '0.25'}, r)); if (gl_FragColor.a < 0.004) discard; }` }), COUNT);
  const dark = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1); shade.geometry.setAttribute('dark', dark); shade.frustumCulled = false; shade.renderOrder = 1; group.add(shade);

  const puffs = createPuffs(w, rock); group.add(puffs.mesh);
  const trail = createTrail(); group.add(trail.mesh);
  const axes = ship && { pos: new THREE.Vector3(...ship.position), inv: new THREE.Quaternion().setFromAxisAngle(UP, -ship.turn), size: new THREE.Vector3(2.0, 1.45, 4.5) }; // near enough the shape of the hull

  for (let i = 0; i < COUNT; i++) {
    const mesh = new THREE.Mesh(shapes[i % 4], mat); mesh.visible = false; group.add(mesh);
    const r = { mesh, pos: mesh.position, radius: 0.05, vel: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), spin: 0, mode: 'spare', slot: -1, age: 0, track: [], grow: 1, by: null, i,
      grab(s) { free(r); r.mode = 'held'; r.by = s; r.pull = 0; r.track.length = 0; r.from = r.pos.clone(); touched = true; },
      release() { if (r.mode !== 'held') return; handSpeed(r.track, r.vel); if (r.vel.length() < 0.35) r.vel.multiplyScalar(0.5); launch(r); },
      tap(camera) { things.throwOne(camera, r); } };
    rocks.push(r);
  }
  let clock = 0, touched = false, hover = null, tracked = null, said = 0;
  const free = (r) => { if (r.slot >= 0) { slots[r.slot].empty = clock; r.slot = -1; } };
  /** Put a rock back on the ground near you. */
  function stock(k) {
    const s = slots[k], r = rocks.find((x) => x.mode === 'spare') ?? rocks.filter((x) => x.mode === 'rest' && x.slot < 0 && x !== tracked).sort((x, y) => x.age - y.age)[0]; if (!r) return;
    r.mode = 'rest'; r.slot = k; r.radius = s.size; r.grow = clock > 1 ? 0.01 : 1; r.vel.set(0, 0, 0); r.age = clock; r.mesh.quaternion.setFromAxisAngle(a.set(0.3, 1, 0.1).normalize(), k * 1.7 + r.i); r.pos.set(s.x, s.y + sit(r), s.z); r.mesh.visible = true; s.empty = null;
  }
  const sit = (r) => r.radius * (rock.flat ? 0.38 : 0.66);
  slots.forEach((s, k) => { if (home || !ground.wet(s.x, s.z)) stock(k); else s.never = true; }); // the water on Earth's salt flat is only a film

  function launch(r) {
    r.mode = 'fly'; r.age = clock; r.air = 0; r.first = null; r.start = r.pos.clone(); r.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); r.spin = Math.min(9, 0.6 + r.vel.length() * 0.6); r.v0 = { x: r.vel.x, y: r.vel.y, z: r.vel.z }; r.drop = Math.max(0.05, r.pos.y - ground.height(r.pos.x, r.pos.z) - sit(r)); r.sank = false;
    if (r.vel.length() > 1.2) { tracked = r; said = 0; trail.begin(); r.guess = throwOn(w, r.v0, r.drop, rock.density, r.radius); }
  }
  /** Tell how the throw went, next to the same throw at home. */
  function report(r) {
    const other = home ? { g: 1.62, air: 0 } : EARTH, there = throwOn(other, r.v0, r.drop, rock.density, r.radius), t = r.first;
    const here = t.sea ? 'Splash! ' : t.lava ? 'Into the lava! ' : ''; app.note(`${here}${round(t.far)} m, in flight for ${secs(t.time)}`, `${home ? 'On the Moon' : 'On Earth'}, the same throw: ${round(there.far)} m, ${secs(there.time)}${w.imagined ? '. The air here is a guess' : ''}`, 9);
  }
  const heard = (r) => { a.copy(r.pos).sub(eye); const d = a.length(); return [Math.min(1, (r.hit ?? 1) / 9) / (1 + d * 0.10), d / soundSpeed, THREE.MathUtils.clamp(a.x / Math.max(1, d), -1, 1)]; };
  const eye = new THREE.Vector3(0, 1.6, 0), normal = new THREE.Vector3();

  function step(r, dt) {
    const k = dragOf(w.air ?? 0, rock.density, r.radius); fly(r.pos, r.vel, dt, w.g, k, buoy); r.air += dt;
    if (axes && !r.sank) { // the parked ship
      a.copy(r.pos).sub(axes.pos).applyQuaternion(axes.inv); a.y -= 1.35; b.copy(a).divide(axes.size); const d = b.length(); if (d < 1) { b.divide(axes.size).normalize(); a.addScaledVector(b, 0.02); c.copy(b).applyQuaternion(q.copy(axes.inv).invert()); const vn = r.vel.dot(c); if (vn < 0) { r.hit = -vn; r.vel.addScaledVector(c, -1.35 * vn); r.pos.addScaledVector(c, 0.03); if (soundSpeed) fx.clang(...heard(r)); if (!r.first) r.first = { time: r.air, far: Math.hypot(r.pos.x - r.start.x, r.pos.z - r.start.z) }; } } }
    const h = ground.height(r.pos.x, r.pos.z), low = h + sit(r); if (r.pos.y > low) return;
    const wet = (place.scene.waves ?? 0) > 0 && ground.wet(r.pos.x, r.pos.z), first = !r.first, e = 0.18; normal.set(ground.height(r.pos.x - e, r.pos.z) - ground.height(r.pos.x + e, r.pos.z), 2 * e, ground.height(r.pos.x, r.pos.z - e) - ground.height(r.pos.x, r.pos.z + e)).normalize(); if (normal.y < 0.5) normal.set(normal.x, 0.6, normal.z).normalize();
    const vn = r.vel.dot(normal), hit = Math.max(0, -vn), lava = place.scene.lava && h < -50; r.hit = hit; r.pos.y = low;
    if (first) { r.first = { time: r.air, far: Math.hypot(r.pos.x - r.start.x, r.pos.z - r.start.z), sea: wet && !home, lava }; if (r === tracked) report(r); }
    if (hit > 0.5) { if (lava) splash?.(r.pos.x, r.pos.z); else puffs.burst(r.pos.x, h, r.pos.z, hit, r.vel, wet); if (soundSpeed) (wet ? fx.splash : fx.thud)(...heard(r)); }
    if (lava || (wet && !home)) { r.mode = 'sink'; r.age = clock; r.vel.multiplyScalar(0.12); return; }
    r.vel.addScaledVector(normal, -vn); const slide = r.vel.length(); r.vel.multiplyScalar(Math.max(0, 1 - (0.35 + (0.9 * hit * 0.4) / Math.max(0.2, slide)))); if (hit > 0.25 + 0.03 * w.g) r.vel.addScaledVector(normal, hit * w.bounce); r.spin *= 0.55;
    if (r.vel.length() < 0.10 + 0.012 * w.g) { r.mode = 'rest'; r.age = clock; r.vel.set(0, 0, 0); }
  }

  const things = {
    group, verb: 'Throw a rock', rocks, slots, rings,
    hint: (xr) => (xr ? 'Point at a rock and hold the trigger, or pinch, to pick it up. Swing your arm and let go.' : 'Drag to look around. Select a rock, or press Throw a rock.'),
    pick: (o, d, tol, hand) => pickThing(rocks.filter((r) => r.mode === 'rest' && r.mesh.visible && r.grow > 0.8 && (r.slot >= 0 || r.pos.distanceTo(eye) < 9)), o, d, tol, hand),
    setHover(t) { if (t === hover) return false; hover = t; return !!t; },
    throwOne(camera, r) {
      if (rocks.some((x) => x.mode === 'ready')) return; r ??= rocks.filter((x) => x.mode === 'rest' && x.slot >= 0 && x.slot < 5).sort((x, y) => x.pos.distanceTo(eye) - y.pos.distanceTo(eye))[0] ?? rocks.find((x) => x.mode === 'rest'); if (!r) return;
      free(r); r.mode = 'ready'; r.age = clock; r.from = r.pos.clone(); touched = true; fx.press();
    },
    update(dt, camera) {
      clock += dt; camera.getWorldPosition(eye);
      slots.forEach((s, k) => { if (!s.never && s.empty != null && clock - s.empty > 2.2) stock(k); });
      for (const r of rocks) {
        r.grow = Math.min(1, r.grow + dt * 3);
        if (r.mode === 'held') { r.pull = Math.min(1, r.pull + dt * 5.5); const e = r.pull * r.pull * (3 - 2 * r.pull); r.pos.lerpVectors(r.from, r.by.at, e); r.mesh.quaternion.slerp(r.by.turn, Math.min(1, dt * 9)); r.track.push({ p: r.by.at.clone(), t: (r.by.when ?? performance.now()) / 1000 }); while (r.track.length > 14 || (r.track.length > 3 && r.track.at(-1).t - r.track[0].t > 0.16)) r.track.shift(); }
        else if (r.mode === 'ready') { // into an unseen hand, back, and away
          const t = (clock - r.age) / 0.75; camera.getWorldDirection(a); const yaw = Math.atan2(a.x, -a.z); b.set(Math.cos(yaw), 0, Math.sin(yaw)); c.copy(eye).addScaledVector(a, 0.62).addScaledVector(b, 0.20); c.y -= 0.16; if (t > 0.72) c.addScaledVector(a, -0.25 * Math.sin(((t - 0.72) / 0.28) * Math.PI)); const e = Math.min(1, t / 0.6); r.pos.lerpVectors(r.from, c, e * e * (3 - 2 * e));
          if (t >= 1) { const up = (THROW.up * Math.PI) / 180, flat = Math.cos(up) * THROW.speed; r.vel.set(Math.sin(yaw) * flat, Math.sin(up) * THROW.speed, -Math.cos(yaw) * flat); launch(r); }
        } else if (r.mode === 'fly') {
          const n = Math.max(1, Math.min(8, Math.ceil(dt / 0.008))); for (let i = 0; i < n && r.mode === 'fly'; i++) step(r, dt / n); r.mesh.quaternion.premultiply(q.setFromAxisAngle(r.axis, r.spin * dt));
          if (r === tracked && !r.first) { trail.add(r.pos, r.air); const far = Math.hypot(r.pos.x - r.start.x, r.pos.z - r.start.z); if (r.air - said > 0.2) { said = r.air; app.note(r.guess.time > 12 && r.air > 2.5 ? `Lands in about ${secs(Math.max(1, Math.round(r.guess.time - r.air)))}`.replace('.0 s', ' s') : `${round(far)} m away`, r.guess.time > 12 && r.air > 2.5 ? `${round(far)} m away now, and ${round(Math.max(0, r.pos.y - r.start.y + r.drop))} m up` : `${secs(r.air)} in flight`, 4); } app.watch(r.pos); }
        } else if (r.mode === 'sink') { r.vel.y -= dt * 0.9; r.pos.addScaledVector(r.vel, dt); if (clock - r.age > 2.5) { r.mode = 'spare'; r.mesh.visible = false; } }
        r.mesh.scale.setScalar(r.radius * r.grow);
        // Its shadow: thrown by the sun if there is one, and a soft dark patch where it touches.
        const s = r.radius * r.grow; let ok = r.mesh.visible && r.mode !== 'sink' ? 1 : 0; if (ok) { const h0 = ground.height(r.pos.x, r.pos.z), up = r.pos.y - h0; if (sun) { const t = Math.max(0, up) / Math.max(0.12, sun.y); a.set(r.pos.x - sun.x * t, 0, r.pos.z - sun.z * t); a.y = ground.height(a.x, a.z) + 0.004; const lie = Math.hypot(sun.x, sun.z), long = s / Math.max(0.2, sun.y); q.setFromAxisAngle(UP, Math.atan2(-sun.x / lie, -sun.z / lie)); m4.compose(a, q, b.set(s * 0.98, 1, long)); ok = rock.shade ?? (airless ? 0.86 : 0.55); } else { a.set(r.pos.x, h0 + 0.004, r.pos.z); m4.compose(a, q.identity(), b.set(s * (1.5 + up), 1, s * (1.5 + up))); ok = 0.55 / (1 + up * 5); } shade.setMatrixAt(r.i, m4); } dark.array[r.i] = ok;
        const idle = r.mode === 'rest' && r.slot >= 0 && !touched ? 0.11 + 0.07 * Math.sin(clock * 2.2 + r.i) : 0; rings.set(r.i, r.pos, r.radius * 1.9, r === hover && r.mode === 'rest' ? 0.85 : r === tracked && r.mode === 'fly' && r.pos.distanceTo(eye) > 7 ? 0.5 : idle);
      }
      dark.needsUpdate = shade.instanceMatrix.needsUpdate = true; puffs.update(dt); trail.update(dt, tracked?.mode === 'fly' && !tracked.first);
    },
  };
  return things;
}

/** Bursts of dust or spray. Every grain flies on its own arc, in this world's gravity. */
function createPuffs(w, rock) {
  const n = GRAINS * PUFFS, from = new Float32Array(n * 4), go = new Float32Array(n * 4), g = new THREE.BufferGeometry(); from.fill(-1e3); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('from', new THREE.BufferAttribute(from, 4)); g.setAttribute('go', new THREE.BufferAttribute(go, 4));
  const now = { value: 0 }, col = new THREE.Color(rock.colors[1]).lerp(new THREE.Color(rock.colors[0]), 0.35), k = w.air ? Math.min(6, 1.2 + w.air * 1.5) : 0;
  const mesh = new THREE.Points(g, shader({ transparent: true, depthWrite: false, uniforms: { now, g: { value: w.g }, k: { value: k }, col: { value: col } }, vertexShader: `attribute vec4 from, go; uniform float now, g, k; varying float vA, vW; void main(){ float t = now - from.w; vec3 v = go.xyz; vec3 p = k > 0.0 ? from.xyz + v * (1.0 - exp(-k * t)) / k + vec3(0.0, -g * min(t * t * 0.5, t / k), 0.0) : from.xyz + v * t - vec3(0.0, 0.5 * g * t * t, 0.0); float flight = 2.0 * v.y / g;
      vW = step(1.5, go.w); vA = t < 0.0 || p.y < from.y - 0.01 ? 0.0 : smoothstep(0.0, 0.03, t) * (k > 0.0 ? smoothstep(1.6, 0.2, t) : 1.0); vec4 q = viewMatrix * vec4(p, 1.0); gl_PointSize = clamp(projectionMatrix[1][1] * 9.0 * fract(go.w) / max(-q.z, 0.2), 1.0, 14.0); gl_Position = projectionMatrix * q; if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: 'uniform vec3 col; varying float vA, vW; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(col, vec3(0.75), vW), vA * 0.55 * smoothstep(1.0, 0.3, r));\n#include <colorspace_fragment>\n}' })); mesh.frustumCulled = false; mesh.renderOrder = 4; let next = 0;
  return { mesh, update(dt) { now.value += dt; }, burst(x, y, z, hit, along, wet) { const s = Math.min(1.6, 0.16 * hit) + 0.05; for (let i = 0; i < GRAINS; i++) { const o = (next * GRAINS + i) * 4, t = Math.random() * 6.283, r = Math.sqrt(Math.random()), up = s * (0.35 + 0.75 * Math.random()) * (wet ? 1.7 : 1); from.set([x + Math.cos(t) * 0.03, y + 0.005, z + Math.sin(t) * 0.03, now.value], o); go.set([Math.cos(t) * r * s * 0.8 + along.x * 0.06, up, Math.sin(t) * r * s * 0.8 + along.z * 0.06, 0.25 + 0.7 * Math.random() + (wet ? 2 : 0)], o); } next = (next + 1) % PUFFS; g.attributes.from.needsUpdate = g.attributes.go.needsUpdate = true; } };
}

/** Dots left behind at equal moments, like a strobe photograph: close together where the rock is slow. */
function createTrail() {
  const at = new Float32Array(TRAIL * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setDrawRange(0, 0); const show = { value: 0 }; let n = 0, gap = 0.12, last = -1;
  const mesh = new THREE.Points(g, shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { show }, vertexShader: 'void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(projectionMatrix[1][1] * 12.0 / max(-p.z, 0.5), 2.2, 9.0); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float show; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.62, 0.86, 1.0) * smoothstep(1.0, 0.2, r) * show * 0.75, 1.0);\n#include <colorspace_fragment>\n}' })); mesh.frustumCulled = false; mesh.renderOrder = 59;
  return { mesh, begin() { n = 0; gap = 0.12; last = -1; show.value = 1; g.setDrawRange(0, 0); }, add(p, t) { if (t - last < gap) return; last = t; if (n === TRAIL) { for (let i = 0; i < TRAIL / 2; i++) at.copyWithin(i * 3, i * 6, i * 6 + 3); n = TRAIL / 2; gap *= 2; } at.set([p.x, p.y, p.z], n * 3); n++; g.attributes.position.needsUpdate = true; g.setDrawRange(0, n); }, update(dt, live) { if (!live) show.value = Math.max(0, show.value - dt * 0.22); mesh.visible = n > 0 && show.value > 0.01; } };
}

/** For worlds without ground: a probe to drop over the rail. */
export function createProbe({ app, place, look }) {
  const w = place.ground, group = new THREE.Group(), name = place.name.split(',')[0], HOME = new THREE.Vector3(Math.sin(1.05) * 1.28, 1.04, -Math.cos(1.05) * 1.28), MASS = 1.5, CHUTE = 3.13, LIMIT = 22; // kg; drag area of the open parachute in m²; pressure where it fails
  const part = (geo, color, rest) => new THREE.Mesh(geo, placeMaterial(look, { color, side: THREE.DoubleSide, transparent: true, ...rest })), body = new THREE.Group(), chute = new THREE.Group(); group.add(body);
  const shell = part(new THREE.LatheGeometry([[0, -0.075], [0.05, -0.066], [0.088, -0.03], [0.092, -0.012], [0.07, 0.018], [0.045, 0.045], [0, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)), 40), '#c98a3c', { roughness: 0.35, metalness: 0.85 }), band = part(new THREE.TorusGeometry(0.091, 0.006, 8, 40).rotateX(Math.PI / 2).translate(0, -0.018, 0), '#e8e8ea', { roughness: 0.4, metalness: 0.6 }), mast = part(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 8).translate(0, 0.07, 0), '#d8d8dc', { roughness: 0.4, metalness: 0.8 }); body.add(shell, band, mast, chute);
  const gores = 12, dome = new THREE.SphereGeometry(0.62, gores * 3, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), cols = new Float32Array(dome.attributes.position.count * 3), A = new THREE.Color('#e4632a'), B = new THREE.Color('#f3efe6'); dome.scale(1, 0.8, 1).translate(0, 0.86, 0); { const flat = dome.toNonIndexed(), p = flat.attributes.position, cc = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i += 3) { const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, k = Math.floor(((Math.atan2(z, x) / (2 * Math.PI) + 1) % 1) * gores) % 2 ? A : B; for (let j = 0; j < 3; j++) cc.set([k.r, k.g, k.b], (i + j) * 3); } flat.setAttribute('color', new THREE.BufferAttribute(cc, 3)); flat.computeVertexNormals(); chute.add(part(flat, '#ffffff', { vertexColors: true, roughness: 0.9 })); }
  const lines = []; for (let i = 0; i < gores; i++) { const t = (i / gores) * 6.283, r = 0.62 * Math.sin(Math.PI * 0.42); lines.push(0, 0.09, 0, Math.cos(t) * r, 0.86 + 0.62 * 0.8 * Math.cos(Math.PI * 0.42), Math.sin(t) * r); } const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)); chute.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xc8c8c8, transparent: true }))); chute.visible = false;
  const stand = part(new THREE.CylinderGeometry(0.012, 0.016, 0.94, 12), '#3a3d42', { metalness: 0.35, roughness: 0.42, transparent: false }), cup = part(new THREE.TorusGeometry(0.066, 0.008, 8, 32).rotateX(Math.PI / 2), '#3a3d42', { metalness: 0.35, roughness: 0.42, transparent: false }); stand.position.set(HOME.x, 0.47, HOME.z); cup.position.set(HOME.x, HOME.y - 0.058, HOME.z); group.add(stand, cup);
  const rings = createRings(1); group.add(rings.mesh);
  const eye = new THREE.Vector3(0, 1.6, 0), fade = (v) => body.traverse((o) => { if (o.material) o.material.opacity = v; }); let clock = 0, hover = null, touched = false, said = 0;
  const probe = { pos: body.position, radius: 0.1, vel: new THREE.Vector3(), mode: 'home', track: [], open: 0, by: null, age: 0,
    grab(s) { probe.mode = 'held'; probe.by = s; probe.pull = 0; probe.from = probe.pos.clone(); probe.track.length = 0; touched = true; },
    release() { if (probe.mode !== 'held') return; handSpeed(probe.track, probe.vel); drop(); }, tap(camera) { things.throwOne(camera); } };
  function drop() { probe.mode = 'fall'; probe.age = clock; probe.open = 0; said = 0; fade(1); }
  function reset() { probe.mode = 'home'; probe.pos.copy(HOME); probe.vel.set(0, 0, 0); body.rotation.set(0, 0, 0); body.scale.setScalar(1); chute.visible = false; body.visible = true; fade(1); } reset();
  const things = {
    group, verb: 'Drop a probe', probe,
    hint: (xr) => (xr ? 'Pick up the probe on your right and drop it over the rail. Press Orbit when you are ready to leave.' : 'Drag to look around, or drop a probe into the clouds.'),
    pick: (o, d, tol, hand) => (probe.mode === 'home' ? pickThing([probe], o, d, tol, hand) : null),
    setHover(t) { if (t === hover) return false; hover = t; return !!t; },
    throwOne(camera) { if (probe.mode !== 'home') return; touched = true; fx.press(); camera.getWorldDirection(a); const yaw = Math.atan2(a.x, -a.z); probe.pos.set(Math.sin(yaw) * 2.3, 1.95, -Math.cos(yaw) * 2.3); probe.vel.set(Math.sin(yaw) * 5, 1.5, -Math.cos(yaw) * 5); drop(); },
    update(dt, camera) {
      clock += dt; camera.getWorldPosition(eye);
      if (probe.mode === 'held') { probe.pull = Math.min(1, probe.pull + dt * 5.5); probe.pos.lerpVectors(probe.from, probe.by.at, probe.pull); probe.track.push({ p: probe.by.at.clone(), t: (probe.by.when ?? performance.now()) / 1000 }); if (probe.track.length > 10) probe.track.shift(); }
      else if (probe.mode === 'fall') {
        const t = clock - probe.age, wide = Math.hypot(probe.pos.x, probe.pos.z), n = 4; if (t > 0.7 && probe.pos.y < -0.8 && !probe.open) { probe.open = 0.02; fx.chute(); chute.visible = true; } if (probe.open) probe.open = Math.min(1, probe.open + dt * 1.3);
        for (let i = 0; i < n; i++) { const area = 0.02 + CHUTE * probe.open * probe.open, k = (0.5 * w.air * area) / MASS, before = probe.pos.y; fly(probe.pos, probe.vel, dt / n, w.g, k, 0); if (wide < 1.72 && before >= 0.07 && probe.pos.y < 0.07) { probe.pos.y = 0.07; probe.vel.y *= -0.25; probe.vel.x *= 0.7; probe.vel.z *= 0.7; if (Math.abs(probe.vel.y) < 0.4) { probe.mode = 'rest'; probe.age = clock; } } }
        chute.scale.set(0.15 + 0.85 * probe.open, 0.5 + 0.5 * probe.open, 0.15 + 0.85 * probe.open); body.rotation.set(0.10 * Math.sin(clock * 1.3) * probe.open, body.rotation.y + dt * 0.3, 0.08 * Math.sin(clock * 1.7) * probe.open);
        if (t - said > 0.25 && probe.pos.y < -1) { said = t; app.note('The probe is falling', `${round(Math.abs(probe.vel.y) * 3.6)} km/h${probe.open ? ', on its parachute' : ''}`, 4); } const deep = -probe.pos.y; if (deep > 0.5) app.watch(deep < 66 ? probe.pos : null); // once it fades into the haze, look up again
        fade(THREE.MathUtils.clamp(1 - (deep - 45) / 40, 0, 1)); if (deep > 85) { probe.mode = 'deep'; probe.age = clock; body.visible = false; said = -1; }
      } else if (probe.mode === 'rest') { if (clock - probe.age > 2) reset(); }
      else if (probe.mode === 'deep') { // the rest of the way takes an hour or so; hear how it goes
        const s = Math.min(1, (clock - probe.age) / 15), p = LIMIT ** s, d = descent(w.clouds, w.g, p), at = d.km < 5 ? 'a few km down' : `about ${Math.round(d.km / 5) * 5} km down`;
        if (s < 1) { if (clock - probe.age - said > 0.35) { said = clock - probe.age; app.note(`The probe is ${at}`, `${p < 10 ? p.toFixed(1) : Math.round(p)} times the air pressure on Earth, ${Math.round(d.celsius)} °C. Sped up.`, 4); } }
        else { fx.lost(); app.note(`Signal lost, ${at}`, place.key === 'jupiter' ? 'The real Galileo probe fell silent at about this pressure and heat, in 1995.' : `The pressure crushed it. No real probe has ever gone this deep into ${name}.`, 10); probe.mode = 'gone'; probe.age = clock; }
      } else if (probe.mode === 'gone' && clock - probe.age > 3) reset();
      rings.set(0, probe.pos, 0.15, probe.mode !== 'home' ? 0 : hover ? 0.85 : touched ? 0 : 0.18 + 0.10 * Math.sin(clock * 2.2));
    },
  };
  return things;
}
