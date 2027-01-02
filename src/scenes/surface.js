// Standing on another world. The landscape is ray traced ahead of time
// (tools/make_surfaces.py) into one all-round picture plus the distance to
// everything in it. Here the picture is stretched over a mesh with those true
// distances, so rocks have real depth and move correctly as you do.
import { THREE, shader, loadBytes, loadTexture } from '../gl.js';
import { sunGlare, skyWorld } from './planet.js';
import { loadHull } from '../ship.js';
import { createRocks, createProbe, groundOf } from '../rocks.js';
import { fx, ready } from '../audio.js';
import { createLava, loadCrust, LAVA, BOX } from '../lava.js';

const FEET = 1.25, EYE = 1.6, FAR = 1500; // the first two match tools/surface/render.cpp

async function loadLand(name) {
  const buf = await loadBytes(`land_${name}`), [rows, cols, sky] = new Uint32Array(buf, 0, 4), head = new Float32Array(buf, 16, 8); let at = 48;
  const el = new Float32Array(buf, at, rows); at += rows * 4; const near = new Uint16Array(buf, at, rows ? rows * cols : 0); at += rows * cols * 2; const line = new Uint16Array(buf, at, sky); at += sky * 2; const wet = new Uint8Array(buf, at, rows ? rows * cols : 0);
  return { rows, cols, el, near, line, wet, sun: new THREE.Vector3(head[0], head[1], head[2]).normalize(), shipY: head[4], top: head[5] };
}

/** A sheet of points at the true distance of whatever is seen there. */
function landMesh(l) {
  const { rows, cols } = l, w = cols + 1, pos = new Float32Array(rows * w * 3), uv = new Float32Array(rows * w * 2), wet = new Uint8Array(rows * w), idx = new Uint32Array((rows - 1) * cols * 6);
  for (let i = 0, k = 0; i < rows; i++) {
    const e = THREE.MathUtils.degToRad(l.el[i]), c = Math.cos(e), s = Math.sin(e), v = (l.el[i] + 90) / (l.top + 90);
    for (let j = 0; j < w; j++, k++) { const q = i * cols + (j % cols), a = (j / cols - 0.5) * 2 * Math.PI, d = Math.min(FAR, 0.5 * Math.pow(4000, l.near[q] / 65535)); pos[k * 3] = Math.sin(a) * c * d; pos[k * 3 + 1] = EYE + s * d; pos[k * 3 + 2] = -Math.cos(a) * c * d; uv[k * 2] = j / cols; uv[k * 2 + 1] = v; wet[k] = l.wet[q]; }
  }
  for (let i = 0, k = 0; i < rows - 1; i++) for (let j = 0; j < cols; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; idx.set([a, c, b, b, c, d], k); k += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('wet', new THREE.BufferAttribute(wet, 1, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}

export async function buildSurface(place, ctx) {
  const s = place.scene, name = place.key, more = s.air?.bolts ? 'flash' : s.air?.race ? 'wind' : s.lava ? 'lake' : null, [l, map, envPic, extra, crust] = await Promise.all([loadLand(name), loadTexture(`land_${name}`, { ext: 'webp' }), loadTexture(`land_${name}_env`), more ? loadTexture(`land_${name}_${more}`, { ext: 'webp', srgb: !s.lava, wrap: !s.lava }) : null, s.lava ? loadCrust() : null]);
  const group = new THREE.Group(), clouds = !l.rows, airless = l.line.length > 0, [shipX, shipZ, shipTurn, shipUp = 0.4] = s.ship; let bob = null, sky = null, lava = null;
  if (clouds) {
    sky = cloudSky(map, s.air, l.sun, extra); group.add(sky.mesh); if (s.air.needles) group.add(needles(s.air)); if (s.air.glitter) group.add(glitter(s.air.glitter, l.sun));
  } else {
    const u = { map: { value: map }, sea: { value: s.waves ?? 0 }, top: { value: l.top } }, defines = {};
    if (airless) { // Leave out everything above the skyline, so that the real stars show.
      const f = new Float32Array(l.line.length); l.line.forEach((v, i) => { f[i] = (v / 65535) * 180 / (l.top + 90); }); const t = new THREE.DataTexture(f, f.length, 1, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; u.skyline = { value: t }; defines.AIRLESS = 1;
    }
    if (s.lava) { lava = createLava(extra, crust); const tall = l.top + 90; lava.uniforms.box.value = new THREE.Vector4(BOX[0] / 360 + 0.5, (BOX[1] + 90) / tall, BOX[2] / 360, BOX[3] / tall); Object.assign(u, lava.uniforms); defines.LAVA = 1; group.add(lava.drops); }
    const m = new THREE.Mesh(landMesh(l), shader({
      defines, uniforms: u, transparent: airless, side: THREE.DoubleSide,
      vertexShader: 'attribute float wet; centroid varying vec3 vP; varying vec3 vEye; varying vec4 vRay; varying float vWet; void main(){ vP = position; vWet = wet; vEye = -(transpose(mat3(modelViewMatrix)) * modelViewMatrix[3].xyz); vec4 p = modelViewMatrix * vec4(position, 1.0); vRay = vec4(position - vEye, -p.z); gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform sampler2D map; uniform float sea, top; centroid varying vec3 vP; varying vec3 vEye; varying vec4 vRay; varying float vWet;
        #ifdef AIRLESS
          uniform sampler2D skyline;
        #endif
        #ifdef LAVA
          ${LAVA}
        #endif
        /** Where in the picture a direction is. Worked out here and not at the corners of the mesh, so that an edge in the picture stays sharp where the mesh jumps from near to far. */
        vec2 spot(vec3 v){ vec3 d = normalize(v); return vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, (degrees(asin(clamp(d.y, -1.0, 1.0))) + 90.0) / (top + 90.0)); }
        void main(){ float a = 1.0; vec3 v = vRay.xyz * sign(vRay.w); vec2 uv = spot(vP - vec3(0.0, ${EYE.toFixed(1)}, 0.0)), q = spot(v), gx = dFdx(q), gy = dFdy(q); // how fine to draw: from the way you look, which is smooth even at an edge
          gx.x -= floor(gx.x + 0.5); gy.x -= floor(gy.x + 0.5); // straight behind you the picture starts again
          #ifdef AIRLESS
            float x = uv.x * 4096.0 - 0.5, i = floor(x), h = mix(texelFetch(skyline, ivec2(int(i + 4096.0) % 4096, 0), 0).r, texelFetch(skyline, ivec2(int(i + 4097.0) % 4096, 0), 0).r, x - i), w = abs(gx.y) + abs(gy.y); a = smoothstep(h + w * 0.6, h - w * 0.6, uv.y); if (a < 0.004) discard;
          #endif
          // Water: nudge the picture up and down in slow, flattened ripples.
          float k = vWet * sea; if (k > 0.0) { float far = 1.0 / max(0.02, 0.53 - uv.y); vec2 q = vec2(uv.x * 220.0, far * 3.0); uv.y += k * 0.0011 * (fbm(vec3(q * 0.21, time * 0.06)) + 0.6 * fbm(vec3(q * 0.6 + 3.1, time * 0.10))); uv.x += k * 0.0005 * fbm(vec3(q * 0.3 + 7.7, time * 0.07)); }
          vec3 c = textureGrad(map, uv, gx, gy).rgb;
          #ifdef LAVA
            c = lake(c, uv, gx, gy, vEye, v);
          #endif
          gl_FragColor = vec4(dither(c), a);
          #include <colorspace_fragment>
        }` }));
    m.frustumCulled = false; group.add(m);
  }

  // The real sky over worlds without air, and whatever hangs in it.
  const live = { sunDir: { value: l.sun }, sunColor: { value: new THREE.Color(1, 0.985, 0.96) } }, au = s.sunAU ?? place.base.scene.sunAU ?? 1;
  if (airless) ctx.backdrop.add(sunGlare(l.sun.clone(), [1, 0.94, 0.84], Math.max(0.16, 0.44 / Math.sqrt(au)), Math.max(0.006, (0.0106 / Math.sqrt(au)))));
  if (s.earth) ctx.backdrop.add(await skyWorld('earth_day', 'earth_aux', new THREE.Vector3(...s.earth), 0.0166, live));
  if (s.world) ctx.backdrop.add(await parent(s.world, l.sun));
  if (s.plume) ctx.backdrop.add(plume(s.plume, l.sun));
  if (s.jets) group.add(jets(l.sun));
  if (s.haze) { // Pluto's thin blue layers
    const h = new THREE.Mesh(new THREE.SphereGeometry(1400, 64, 32), shader({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sun: { value: l.sun } }, vertexShader: 'varying vec3 d; void main(){ d = position / 1400.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 sun; varying vec3 d; void main(){ vec3 v = normalize(d); float e = max(v.y, 0.0), c = max(dot(v, sun), 0.0); float k = exp(-e * 5.5) * (0.62 + 0.38 * sin(e * 95.0 + 1.2 * fbm(vec3(v.xz * 0.6, 0.3))) * exp(-e * 7.0)); gl_FragColor = vec4(dither(vec3(0.16, 0.30, 0.62) * k * (0.16 + 0.75 * pow(c, 6.0) + 0.9 * pow(c, 60.0))), 1.0);
        #include <colorspace_fragment>
      }` })); h.position.y = EYE; h.renderOrder = -4; ctx.backdrop.add(h);
  }

  if (s.dust) { // fine grains on the wind, close by
    const n = 260, at = new Float32Array(n * 3).map(() => Math.random()), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    const p = new THREE.Points(g, shader({ transparent: true, depthWrite: false, uniforms: { col: { value: new THREE.Color(...s.dust) }, speed: { value: s.gust ?? 0.5 } },
      vertexShader: 'uniform float speed, time; varying float vA; void main(){ vec3 q = fract(position + vec3(time * speed / 16.0, 0.02 * sin(time * 0.4 + position.z * 40.0), time * speed * 0.35 / 16.0)); vec3 w = vec3(q.x * 16.0 - 8.0, 0.05 + q.y * q.y * 3.2, q.z * 16.0 - 8.0); vec4 v = viewMatrix * vec4(w, 1.0); float d = -v.z; vA = smoothstep(0.5, 1.4, d) * smoothstep(8.0, 5.0, length(w.xz)); gl_PointSize = clamp(projectionMatrix[1][1] * 2.4 / max(d, 0.1), 1.0, 5.0); gl_Position = projectionMatrix * v; }',
      fragmentShader: `uniform vec3 col; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(col, vA * 0.30 * smoothstep(1.0, 0.2, r));
        #include <colorspace_fragment>
      }` })); p.frustumCulled = false; p.renderOrder = 5; group.add(p);
  }

  // The ship that brought you, lit by this world's own light.
  const pm = new THREE.PMREMGenerator(ctx.app.renderer); envPic.mapping = THREE.EquirectangularReflectionMapping; envPic.repeat.x = -1; const envRT = pm.fromEquirectangular(envPic); envPic.dispose(); pm.dispose();
  const look = { envMap: envRT.texture, fill: s.fill ?? 1, sun: s.sun ? l.sun : null, light: s.sun?.map((v) => v * s.power) };
  const hull = await loadHull(ctx.app.renderer, { ...look, legs: !clouds, position: [shipX, clouds ? shipUp : l.shipY + FEET, shipZ], turn: shipTurn }); group.add(hull.group); if (clouds) bob = hull.group;
  const { app } = ctx, things = clouds ? createProbe({ app, place, look }) : createRocks({ app, place, look, sun: look.sun, airless, splash: lava?.splash, ground: groundOf(l, EYE), ship: { position: hull.group.position.toArray(), turn: shipTurn } }); group.add(things.group);

  return {
    group, spin: group, fixed: true, solid: false, radius: 1, distance: 1, near: 1, far: 1, clouds, airless, things, lava, sunDir: l.sun, anchor: () => null, anchorParent: () => group, dispose() { envRT.dispose(); hull.dispose(); },
    update(dt, camera) { things.update(dt, camera); sky?.update(dt); lava?.update(dt); if (bob) { const t = performance.now() / 1000, [up, roll, fast] = s.air.sway; bob.position.y = shipUp + up * (Math.sin(t * fast) + 0.4 * Math.sin(t * fast * 2.3 + 1)); bob.rotation.z = roll * (Math.sin(t * fast * 0.74) + 0.5 * Math.sin(t * fast * 1.9 + 2)); } },
  };
}

/**
 * All round you, cloud to the horizon. Nothing is near enough to need depth, but it does move: each
 * bit of the picture slides as if it lay on a flat sheet below or above you, so that what is near
 * goes by faster. Two sliding copies take turns, so it can go on for ever.
 *   toward  which way the wind blows, in degrees to the right of straight ahead
 *   below, above  how far a sheet moves in one turn, in parts of its distance from you
 *   turn    seconds for one turn          still  things in the sky that must not move: [azimuth, height, size]
 *   race    a thin sheet of ice threads on a faster wind: [height in m, m/s, how bright]
 *   bolts   lightning inside the storms, drawn in a picture of its own, one in each colour channel
 */
function cloudSky(map, { toward: to = 90, below = 0, above = 0, turn = 24, still = [], race, bolts }, sun, extra) {
  const a = deg(to), hold = [0, 1, 2].map((i) => (still[i] ? new THREE.Vector4(...toward(still[i][0], still[i][1]).toArray(), deg(still[i][2])) : new THREE.Vector4(0, -1, 0, 0.001))), bolt = { value: new THREE.Vector3() }, defines = {}; if (race) defines.RACE = 1; if (bolts) defines.BOLTS = 1;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(FAR, 96, 64), shader({
    side: THREE.BackSide, depthWrite: false, defines, uniforms: { map: { value: map }, extra: { value: extra }, wind: { value: new THREE.Vector2(Math.sin(a), -Math.cos(a)) }, go: { value: new THREE.Vector3(below, above, 1 / turn) }, hold: { value: hold }, race: { value: new THREE.Vector3(...(race ?? [1, 0, 0])) }, sun: { value: sun }, bolt },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map, extra; uniform vec2 wind; uniform vec3 go, race, sun, bolt; uniform vec4 hold[3]; varying vec3 vP;
      vec2 at(vec3 d){ return vec2(atan(d.x, -d.z) / (2.0 * PI) + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5); }
      void main(){ vec3 d = normalize(vP); vec2 uv = at(d), gx = dFdx(uv), gy = dFdy(uv); if (abs(gx.x) > 0.5) gx.x -= sign(gx.x); if (abs(gy.x) > 0.5) gy.x -= sign(gy.x);
        float h = abs(d.y), far = (d.y < 0.0 ? go.x : go.y) * smoothstep(0.0, 0.10, h); if (d.y > 0.0) for (int i = 0; i < 3; i++) far *= smoothstep(1.0, 3.0, acos(clamp(dot(d, hold[i].xyz), -1.0, 1.0)) / hold[i].w);
        float t = time * go.z, p = fract(t), q = fract(t + 0.5), w = abs(1.0 - 2.0 * p); vec3 s = d / max(h, 0.02), m = vec3(wind.x, 0.0, wind.y) * far;
        vec3 c = mix(textureGrad(map, at(normalize(s - m * (p - 0.5))), gx, gy).rgb, textureGrad(map, at(normalize(s - m * (q - 0.5))), gx, gy).rgb, w);
        #ifdef BOLTS
          vec3 f = texture(extra, uv).rgb; f = f / (1.02 - f); c += vec3(0.72, 0.84, 1.0) * dot(f, bolt); c = knee(c);
        #endif
        #ifdef RACE
          if (h > 0.02) { vec2 g = d.xz / h * race.x * (d.y > 0.0 ? 1.0 : 0.7); vec2 k = vec2(dot(g, wind) - time * race.y, dot(g, vec2(-wind.y, wind.x))) / vec2(15000.0, 5200.0), kx = dFdx(k), ky = dFdy(k); if (d.y < 0.0) k.y += 0.37; float a = textureGrad(extra, k, kx, ky).r * smoothstep(0.03, 0.20, h) * (1.0 - 0.45 * smoothstep(0.6, 1.0, h)) * race.z, lit = 0.62 + 0.55 * pow(max(dot(d, sun), 0.0), 6.0); c = mix(c, vec3(0.80, 0.90, 1.0) * lit, clamp(a, 0.0, 1.0)); }
        #endif
        gl_FragColor = vec4(dither(c), 1.0);
        #include <colorspace_fragment>
      }` }));
  mesh.position.y = EYE; mesh.renderOrder = -4; const live = [0, 1, 2].map(() => ({ next: 2 + Math.random() * 5, hits: [], v: 0 })); let clock = 0, roll = 7, flashed = -1;
  if (bolts) ready('thunder1', 'thunder2', 'thunder3');
  return { mesh, update(dt) { // A strike lights up once, twice or three times. Real ones flicker faster, but more than three flashes a second can harm people, so that is the limit for all the storms together.
    if (!bolts) return; clock += dt; if (clock > roll) { roll = clock + 9 + Math.random() * 12; fx.thunder(0.45 + 0.5 * Math.random(), Math.random() * 1.4 - 0.7); } // sound needs most of a minute from that far off, so no roll belongs to the flash you see
    live.forEach((b, i) => { if (clock > b.next) { const n = 1 + Math.floor(Math.random() * 3); let t = clock; b.hits = Array.from({ length: n }, (_, k) => (k ? (t += 0.40 + Math.random() * 0.35) : t)); b.next = clock + bolts[i] * (0.45 + 1.1 * Math.random()); } if (b.hits.length && clock >= b.hits[0] && clock - flashed >= 0.4) { b.hits.shift(); flashed = clock; b.v = Math.max(b.v, 0.9 + 1.5 * Math.random()); } b.v *= Math.exp(-dt * 7); bolt.value.setComponent(i, b.v); });
  } };
}

/** Splinters of ice that the wind drives past you. */
function needles({ toward: to, needles: [n, speed] }) {
  const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1), a = deg(to), at = new Float32Array(n * 4).map(() => Math.random()); g.index = p.index; g.setAttribute('position', p.attributes.position); g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
  const m = new THREE.Mesh(g, shader({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { wind: { value: new THREE.Vector2(Math.sin(a), -Math.cos(a)) }, speed: { value: speed } }, vertexShader: `attribute vec4 at; uniform vec2 wind; uniform float speed, time; varying vec2 q; varying float vA;
    void main(){ q = position.xy * 2.0; vec3 along = vec3(wind.x, 0.0, wind.y), side = vec3(-wind.y, 0.0, wind.x); float x = fract(at.x + time * speed * (0.75 + 0.5 * at.w) / 90.0) * 90.0 - 45.0, z = (at.y - 0.5) * 44.0; z += sign(z) * 2.6; vec3 c = along * x + side * z + vec3(0.0, 1.6 + (at.z - 0.5) * 20.0 + 0.5 * sin(time * 0.9 + at.w * 40.0), 0.0);
      vec3 to = normalize(cameraPosition - c), up = normalize(cross(along, to)); float d = length(cameraPosition - c); c += along * position.x * (1.3 + 2.2 * at.w) + up * position.y * max(0.012, d * 0.0016); vA = smoothstep(45.0, 20.0, abs(x)) * smoothstep(40.0, 12.0, d) * (0.25 + 0.5 * at.w); gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.0); }`,
    fragmentShader: 'varying vec2 q; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.86, 0.94, 1.0), vA * (1.0 - q.x * q.x) * (1.0 - q.y * q.y));\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.renderOrder = 5; return m;
}

/** Flat crystals that sink through still air and flash when they catch the Sun. */
function glitter(n, sun) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).map(() => Math.random()), 3));
  const m = new THREE.Points(g, shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sun: { value: sun } }, vertexShader: `uniform float time; uniform vec3 sun; varying float vA; void main(){ vec3 p = position; float k = fract(p.x * 91.7 + p.z * 37.3); vec3 c = vec3((p.x - 0.5) * 26.0 + 0.25 * sin(time * 0.21 + k * 40.0), 1.6 + (fract(p.y - time * 0.008 * (0.6 + 0.8 * k)) - 0.5) * 14.0, (p.z - 0.5) * 26.0 + 0.25 * cos(time * 0.17 + k * 60.0));
    vec4 v = viewMatrix * vec4(c, 1.0); float d = length(c - cameraPosition), face = max(dot(normalize(c - cameraPosition), sun), 0.0), spin = sin(time * (0.5 + 1.4 * k) + k * 200.0); vA = pow(max(spin, 0.0), 14.0) * (0.25 + 1.1 * pow(face, 5.0)) * smoothstep(1.8, 3.2, d) * smoothstep(14.0, 8.0, d); gl_PointSize = clamp(projectionMatrix[1][1] * 15.0 / max(d, 0.5), 1.5, 9.0); gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'varying float vA; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q), star = exp(-r * r * 9.0) + 0.5 * exp(-abs(q.x) * 14.0 - abs(q.y) * 3.0) + 0.5 * exp(-abs(q.y) * 14.0 - abs(q.x) * 3.0); gl_FragColor = vec4(vec3(0.85, 1.0, 0.98) * star * vA * smoothstep(1.0, 0.7, r), 1.0);\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.renderOrder = 5; return m;
}

const deg = THREE.MathUtils.degToRad, toward = (az, el) => new THREE.Vector3(Math.sin(deg(az)) * Math.cos(deg(el)), Math.sin(deg(el)), -Math.cos(deg(az)) * Math.cos(deg(el)));

/**
 * The giant planet that a moon circles, at its true size in the sky. The moon,
 * its planet and the Sun lie in nearly one plane, and the planet spins about the
 * line at right angles to it. That fixes how its belts are tipped, seen from here.
 */
async function parent({ map, at, wide, pole, rings }, sun) {
  const [tex, ringTex] = await Promise.all([loadTexture(`${map}_small`), rings ? loadTexture(`rings_${map}`, { ext: 'png', wrap: false }) : null]), dir = toward(...at), group = new THREE.Group(), radius = 1500 * Math.sin(deg(wide / 2)), up = new THREE.Vector3(0, 1, 0);
  const axis = pole ? up.clone().addScaledVector(dir, -dir.y).normalize() : new THREE.Vector3().crossVectors(sun, dir).normalize(); // near a pole of the moon, the planet's own pole points almost straight up
  group.position.copy(dir).multiplyScalar(1500); if (rings) group.position.addScaledVector(axis, -1500 * (248 / 238000)); // you stand a little to one side of the plane of the rings
  group.quaternion.setFromUnitVectors(up, axis); const light = sun.clone().applyQuaternion(group.quaternion.clone().invert()), flat = map === 'saturn' ? 0.902 : 0.935;
  const u = { map: { value: tex }, ringMap: { value: ringTex }, sun: { value: light } }, common = 'varying vec3 vP; varying vec2 vUv; void main(){ vP = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), shader({ uniforms: u, defines: rings ? { RINGS: 1 } : {}, transparent: true, depthWrite: false, /* after the stars, so that it hides them */ vertexShader: common.replace('void main', 'varying vec3 vV; void main').replace('vP = position;', 'vP = position; vV = inverse(mat3(modelMatrix)) * (cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz);'), fragmentShader: `uniform sampler2D map, ringMap; uniform vec3 sun; varying vec3 vP, vV; varying vec2 vUv;
    void main(){ vec3 n = normalize(vP), v = normalize(vV); float l = dot(n, sun), mu = max(dot(n, v), 0.0), day = pow(max(l, 0.0), 0.85) * smoothstep(-0.02, 0.06, l) * mix(1.0, pow(mu, 0.30), 0.75); vec3 c = texture2D(map, vUv).rgb;
      #ifdef RINGS // the rings throw their shadow on the globe
        float t = -vP.y / sun.y; if (t > 0.0) { float r = length((vP + sun * t).xz); day *= 1.0 - 0.85 * texture2D(ringMap, vec2((r - 1.236) / 1.091, 0.5)).a * step(1.236, r) * step(r, 2.327); }
      #endif
      gl_FragColor = vec4(dither(knee(c * day * 1.15 + c * 0.0015)), 1.0);
      #include <colorspace_fragment>
    }` })); ball.scale.set(radius, radius * flat, radius); ball.rotation.y = 1.1; light.applyAxisAngle(up, -1.1); ball.renderOrder = -6; group.add(ball);
  // Seen from so close to their plane, the rings are a line a tenth of a degree thick. Drawn as a flat ring it would break up into dots.
  if (rings) { const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader({ side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: 'varying vec2 q; void main(){ q = vec2(position.x * 2.4, position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 q; void main(){ float x = abs(q.x), y = q.y * 0.9, px = max(fwidth(y), 1e-4), h = 0.05 * smoothstep(2.30, 1.95, x) + 0.004, a = clamp((h - abs(y)) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * h / px + 0.15); a *= smoothstep(2.30, 2.24, x); gl_FragColor = vec4(vec3(0.86, 0.76, 0.60) * mix(1.0, 0.72, smoothstep(1.4, 2.2, x)), a);\n#include <colorspace_fragment>\n}' }));
    const across = new THREE.Vector3().crossVectors(axis, dir).normalize(), toMe = dir.clone().negate(), high = new THREE.Vector3().crossVectors(toMe, across).normalize(); ring.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, high, toMe)).premultiply(group.quaternion.clone().invert()); ring.scale.set(radius * 2.4, 1500 * deg(0.9), 1); ring.renderOrder = -5; group.add(ring); }
  return group;
}

/** A volcanic plume standing over the horizon: gas and frost thrown up from a vent, falling back as an umbrella. */
function plume({ at, width, height }, sun) {
  const far = 1450, w = far * Math.tan(deg(width / 2)), h = far * Math.tan(deg(height)), d = toward(at, 0), m = new THREE.Mesh(new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0), shader({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 q; void main(){ q = vec2(position.x, position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 q; void main(){ float x = q.x * 1.02, y = q.y * 1.06 + 0.03, top = 1.0 - x * x; float in_ = smoothstep(0.0, 0.16, top - y); // the outermost arc of anything thrown from one point is a parabola
      float edge = exp(-max(top - y, 0.0) * 5.5), a = atan(x, y * 0.9 + 0.12); float threads = 0.72 + 0.55 * fbm(vec3(a * 1.6, 0.2, length(vec2(x, y)) * 0.5 - time * 0.012)) + 0.35 * fbm(vec3(a * 5.0, 1.7, y * 0.3 - time * 0.015));
      float stalk = exp(-pow(x / (0.05 + 0.16 * y), 2.0)) * smoothstep(1.0, 0.2, y) * 0.55; float k = in_ * (0.09 + 0.70 * edge * smoothstep(-0.1, 0.55, y) + 0.16 * edge + stalk) * max(threads, 0.0) * smoothstep(1.0, 0.86, abs(q.x));
      gl_FragColor = vec4(dither(vec3(0.60, 0.66, 0.78) * k * 0.58), 1.0);
      #include <colorspace_fragment>
    }` })); m.scale.set(w, h, 1); m.position.copy(d).multiplyScalar(far); m.position.y = EYE - 4; m.rotation.y = -deg(at); m.renderOrder = -4; m.frustumCulled = false; return m;
}

/** Geysers along the floor of the canyon ahead. They leave the vents at hundreds of metres per second, so they hardly spread. */
function jets(sun) {
  const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 1, 1, 12).translate(0, 0.5, 0), at = [], kind = []; let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); g.index = p.index; g.setAttribute('position', p.attributes.position);
  // The canyon runs at right angles to this direction, 515 m away; see Enceladus in tools/surface/render.cpp.
  for (const [s, size] of [[-2300, 1], [-1500, 0.8], [-980, 1.2], [-560, 0.7], [-240, 1.0], [30, 1.25], [260, 0.75], [520, 1.0], [900, 0.85], [1400, 1.1], [2100, 0.9], [3000, 1.1]]) { const j = 515 + (rnd() - 0.5) * 60; at.push(0.297 * j + 0.955 * s, -262, -0.955 * j + 0.297 * s); kind.push(size, rnd(), (rnd() - 0.5) * 0.16); }
  // The width is passed on to the fragments too: a strip that widens would bend its picture otherwise.
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 3)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 3));
  const m = new THREE.Mesh(g, shader({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, vertexShader: `attribute vec3 at, kind; varying vec3 q; varying float vS, vK; void main(){ float y = position.y * 2600.0 * kind.x, w = (4.0 + 0.085 * y) * kind.x; q = vec3(position.x * w, position.y, w); vS = kind.y; vK = kind.x; vec3 c = at; c.y += y; c.x += kind.z * y; vec3 out_ = normalize(vec3(cameraPosition.x - at.x, 0.0, cameraPosition.z - at.z)), side = vec3(out_.z, 0.0, -out_.x); gl_Position = projectionMatrix * viewMatrix * vec4(c + side * position.x * w * 2.2, 1.0); }`,
    fragmentShader: `varying vec3 q; varying float vS, vK; void main(){ float x = q.x / q.z, r = abs(x) * 2.2, y = q.y; float flow = 0.70 + 0.65 * fbm(vec3(x * 0.5 + vS * 7.0, y * 1.3 - time * 0.11, vS)) + 0.35 * fbm(vec3(x * 1.7 + vS * 3.0, y * 5.0 - time * 0.42, vS * 2.0)); float core = exp(-r * r * 1.9) + 0.9 * exp(-r * r * 26.0) * exp(-y * 5.0);
      float k = core * max(flow, 0.0) * (0.10 + 1.0 * exp(-y * 6.5)) * smoothstep(1.0, 0.35, y) * smoothstep(1.0, 0.75, abs(x)); gl_FragColor = vec4(dither(min(vec3(0.78, 0.89, 1.0) * k * 0.34, 0.8)), 1.0);
      #include <colorspace_fragment>
    }` })); m.frustumCulled = false; m.renderOrder = 2; return m;
}
