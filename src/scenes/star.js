// Stars: boiling surface, corona, prominences and flares.
import { THREE, shader, loadTexture } from '../gl.js';
import { R } from './planet.js';

const VERT = /* glsl */ `
uniform float lumpy; varying vec3 vO, vN, vW;
void main(){
  vec3 o = normalize(position); vO = o;
  float k = lumpy > 0.0 ? dot(texture(noise, o * 0.16 + time * 0.0012).rg - 0.5, vec2(1.6, 0.7)) * lumpy * 2.0 : 0.0;
  vec4 w = modelMatrix * vec4(position * (1.0 + k), 1.0);
  vW = w.xyz; vN = mat3(modelMatrix) * o;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SURFACE = /* glsl */ `
varying vec3 vO, vN, vW;
uniform vec3 tint, spotDir, flareDir; uniform float cells, spots, bright, flare;
vec3 ramp(float i){ // dark areas glow deep, hot areas wash toward white
  vec3 c = pow(tint, vec3(mix(2.1, 0.62, clamp(i, 0.0, 1.0)))) * i * 1.25;
  return mix(c, vec3(1.0, 0.97, 0.9) * i, smoothstep(0.85, 1.5, i) * 0.8);
}
void main(){
  vec3 o = normalize(vO);
  float t = time * 0.012, f = cells / 26.0;
  vec3 warp = (texture(noise, o * 0.7 * f + t * 0.4).rgb - 0.5) * 0.16 / f;
  vec3 p = (o + warp) * 2.2 * f;
  // Two layers drifting in opposite directions read as boiling, not sliding.
  vec4 a = texture(noise, p + vec3(t, -t, t * 0.6)), b = texture(noise, p * 1.13 + vec3(-t, t * 0.7, -t) + 0.37);
  vec4 g = 1.0 - abs((a + b) - 1.0) * 1.7;
  float gran = dot(g, vec4(0.34, 0.30, 0.22, 0.14));
  float large = fbm(o * 0.55 + vec3(0.0, t * 0.3, 0.0));
  float fine = fbm(p * 2.3 - t * 2.0);
  // Active regions: dark spots ringed by bright, magnetically stirred gas.
  float field = fbm(o * vec3(0.42, 0.62, 0.42) + 2.3 + t * 0.05);
  float belt = smoothstep(0.75, 0.35, abs(o.y)) * smoothstep(0.02, 0.12, abs(o.y));
  float activity = field * belt;
  float umbra = smoothstep(0.30, 0.42, activity) * spots * 1.5;
  float d = distance(o, normalize(spotDir)) * (1.0 + fine * 0.35);
  float d2 = distance(o, normalize(spotDir + vec3(0.13, -0.03, 0.02))) * (1.0 + fine * 0.5);
  if (dot(spotDir, spotDir) > 0.01) {
    float pen = smoothstep(0.105, 0.06, d) + smoothstep(0.055, 0.03, d2);
    float um = smoothstep(0.055, 0.032, d) + smoothstep(0.026, 0.012, d2);
    umbra = max(umbra, clamp(pen * (0.42 + 0.25 * g.b) + um * 0.5, 0.0, 0.93));
    activity = max(activity, smoothstep(0.34, 0.08, d) * 0.33);
  }
  float faculae = smoothstep(0.12, 0.34, activity) * ridged(p * 1.7 + t) * 0.42 * min(spots * 1.6, 1.0);
  float mu = max(dot(normalize(vN), normalize(cameraPosition - vW)), 0.0);
  float i = 0.70 + (gran - 0.62) * mix(0.75, 1.5, 1.0 - smoothstep(4.0, 20.0, cells)) + large * 0.24 + fine * 0.10;
  i = i * (1.0 - umbra) + faculae * (1.0 - umbra);
  i *= 0.36 + 0.64 * pow(mu, 0.55);
  float fl = exp(-pow(distance(o, normalize(flareDir)) * 5.0, 2.0)) * flare;
  i = i * bright + fl * (1.0 + g.r);
  gl_FragColor = vec4(knee(ramp(max(i, 0.0)) * 1.12), 1.0);
  #include <colorspace_fragment>
}`;

// Corona. Works from how closely each view ray passes the star, so it wraps the
// limb exactly for both eyes, and the streamers stay put when you tilt your head.
const CORONA = /* glsl */ `
varying vec3 vW; uniform vec3 center, tint; uniform float radius, amount, flare; uniform vec3 flareW; uniform mat3 inv;
void main(){
  vec3 rd = normalize(vW - cameraPosition), oc = center - cameraPosition;
  float along = dot(oc, rd); vec3 near = cameraPosition + rd * along - center;
  float d = length(near) / radius; if (along < 0.0) discard;
  vec3 dir = inv * (near / max(length(near), 1e-3));
  float x = max(d - 0.985, 0.0);
  float ray = fbm(dir * 0.75 + vec3(0.0, time * 0.003, 0.0)) * 0.9 + fbm(dir * 2.1 - time * 0.004) * 0.5;
  float stream = max(0.0, 1.0 + ray * 1.5);
  float wisps = 0.7 + 0.6 * fbm(dir * 1.4 + vec3(x * 0.6 - time * 0.02));
  float rim = exp(-x * 30.0) * 0.60;
  float glow = exp(-x * 5.0) * 0.16 * stream * wisps + 0.012 * exp(-x * 1.8) * stream;
  float g = (rim + glow) * smoothstep(2.6, 1.3, d) * amount;
  float fd = length(cameraPosition + rd * dot(flareW - cameraPosition, rd) - flareW) / radius;
  vec3 hot = mix(tint, vec3(1.0, 0.95, 0.9), clamp(rim + 0.12, 0.0, 1.0));
  vec3 c = hot * g + mix(tint, vec3(1.0), 0.75) * flare * (0.9 * exp(-fd * fd * 60.0) + 0.35 * exp(-fd * 5.0)) * smoothstep(2.6, 1.6, d);
  gl_FragColor = vec4(dither(knee(c)), 1.0);
  #include <colorspace_fragment>
}`;

const LOOP_VERT = /* glsl */ `
attribute float seed; varying vec3 vN, vW; varying float vS, vT;
uniform float grow;
void main(){ vS = seed; vT = uv.x;
  vec3 p = position + normal * 0.0;
  p += normalize(position) * (texture(noise, position * 0.012 + time * 0.01).r - 0.5) * 0.9 * sin(uv.x * PI);
  p = mix(normalize(p) * ${R.toFixed(1)}, p, grow);
  vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w; }`;
const LOOP_FRAG = /* glsl */ `
varying vec3 vN, vW; varying float vS, vT; uniform vec3 tint; uniform float gain;
void main(){
  float mu = abs(dot(normalize(vN), normalize(cameraPosition - vW)));
  float flow = 0.45 + 0.9 * texture(noise, vec3(vT * 1.3 - time * 0.02 * (0.6 + vS), vS * 3.7, time * 0.01)).g;
  float a = pow(mu, 1.8) * flow * (0.35 + 0.65 * vS) * smoothstep(0.0, 0.06, vT) * smoothstep(1.0, 0.94, vT);
  gl_FragColor = vec4(mix(tint * vec3(1.0, 0.8, 0.7), vec3(1.0, 0.85, 0.7), a * 0.5) * a * 0.5 * gain, 1.0);
  #include <colorspace_fragment>
}`;

const withNoise = (v) => `precision highp sampler3D;\n#define PI 3.14159265\nuniform float time; uniform sampler3D noise;\n${v}`;

/** A bundle of magnetic arches rooted at `dir`. */
function loops(dir, height, count, rnd) {
  const pos = [], nor = [], uv = [], seed = [], idx = [];
  const n = dir.clone().normalize();
  const side = new THREE.Vector3(0.3, 1, 0.2).cross(n).normalize().applyAxisAngle(n, rnd() * 6.28);
  const across = n.clone().cross(side);
  for (let k = 0; k < count; k++) {
    const spread = (rnd() - 0.5) * 0.34, w = height * (0.62 + rnd() * 0.38), h = height * (0.45 + rnd() * 0.45) * (1 - Math.abs(spread) * 1.6), lean = (rnd() - 0.5) * 0.12;
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI;
      const base = n.clone().addScaledVector(side, Math.cos(a) * w * 0.62).addScaledVector(across, spread + lean * h * Math.sin(a) * 0.6).normalize();
      pts.push(base.multiplyScalar(R * (0.995 + h * Math.sin(a))));
    }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, R * (0.0014 + 0.005 * rnd() ** 2), 5);
    const at = pos.length / 3, s = rnd();
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    for (let i = 0; i < g.attributes.position.count; i++) seed.push(s);
    for (const i of g.index.array) idx.push(i + at);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
  g.setIndex(idx);
  return g;
}

export async function buildStar(dest, ctx) {
  const s = dest.scene;
  const group = new THREE.Group(), spin = new THREE.Group();
  group.add(spin);
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const vec = (a) => new THREE.Vector3(...(a ?? [0, 0, 0]));
  const tint = { value: vec(s.tint) }, flare = { value: 0 }, center = { value: new THREE.Vector3() }, inv = { value: new THREE.Matrix3() };
  const flareW = { value: new THREE.Vector3(0, 1e5, 0) };

  const body = new THREE.Mesh(new THREE.SphereGeometry(R, 160, 96), shader({
    uniforms: { tint, flare, spotDir: { value: vec(s.spotDir) }, flareDir: { value: s.flare ? vec(s.flare) : new THREE.Vector3(0, 1, 0) },
      cells: { value: s.cells }, spots: { value: s.spots }, bright: { value: s.bright }, lumpy: { value: s.lumpy ?? 0 } },
    vertexShader: withNoise(VERT), fragmentShader: SURFACE,
  }));
  spin.add(body);

  const corona = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { center, tint, radius: { value: R }, amount: { value: s.corona }, flare, flareW, inv },
    vertexShader: `varying vec3 vW; void main(){ vec3 c = modelMatrix[3].xyz, z = normalize(cameraPosition - c);
      vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), z)), y = cross(z, x);
      vW = c + (x * position.x + y * position.y) * ${(R * 3).toFixed(1)}; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: CORONA,
  }));
  corona.frustumCulled = false; corona.renderOrder = 3;
  group.add(corona);

  const arches = [];
  const addArch = (dir, h, n, gain) => {
    const m = new THREE.Mesh(loops(dir, h, n, rnd), shader({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { tint, gain: { value: gain }, grow: { value: 1 } }, vertexShader: withNoise(LOOP_VERT), fragmentShader: LOOP_FRAG,
    }));
    m.renderOrder = 4; m.frustumCulled = false; spin.add(m); arches.push(m); return m;
  };
  for (let i = 0; i < (s.prominences ?? 0); i++) {
    const a = 0.35 + (i / s.prominences) * Math.PI * 2 + rnd() * 0.5;
    addArch(new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.62, 0.12 + rnd() * 0.3), 0.11 + rnd() * 0.13, 34, 0.20);
  }
  const flareArch = s.flare ? addArch(vec(s.flare), 0.30, 40, 0) : null;

  if (s.dust) group.add(dustCloud(vec(s.dust), rnd, center));

  const moons = {};
  for (const m of s.moons ?? []) {
    // A small world lit only by this star.
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(m.r * R, 64, 32), shader({
      uniforms: { map: { value: await loadTexture(m.map) }, center, tint },
      vertexShader: `varying vec3 vN, vW; varying vec2 vUv; void main(){ vUv = uv; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vN, vW; varying vec2 vUv; uniform sampler2D map; uniform vec3 center, tint;
        void main(){ vec3 l = normalize(center - vW), n = normalize(vN); float d = smoothstep(-0.12, 0.9, dot(n, l));
        vec3 v = normalize(cameraPosition - vW); float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        vec3 c = texture2D(map, vUv).rgb * d * mix(tint, vec3(1.0), 0.45) * 1.7 + rim * d * tint * 0.5 + texture2D(map, vUv).rgb * 0.006;
        gl_FragColor = vec4(knee(c), 1.0);
        #include <colorspace_fragment>
        }`,
    }));
    mesh.position.set(...m.at).multiplyScalar(R);
    group.add(mesh); moons[m.id] = mesh;
  }

  let clock = 5;
  return {
    group, spin, moons, radius: R, solid: true, distance: 2.45, near: 1.4, far: 5, flatFit: 1.12,
    anchor: (scan) => (scan.moon ? null : vec(scan.at)),
    anchorParent: (scan) => (scan.moon ? moons[scan.moon] : spin),
    onScan(scan) { if (scan.id === 'flare') clock = 0; },
    update(dt) {
      spin.rotation.y += 0.004 * dt;
      group.getWorldPosition(center.value);
      inv.value.setFromMatrix4(spin.matrixWorld).transpose();
      if (flareArch) {
        // One flare every 16 seconds: rises over a second or so, then fades. No strobing.
        clock = (clock + dt) % 16;
        const up = Math.min(1, clock / 1.3), down = Math.exp(-Math.max(0, clock - 1.3) * 0.55);
        flare.value = up * up * down * 1.25;
        flareArch.material.uniforms.gain.value = up * Math.exp(-Math.max(0, clock - 2) * 0.3) * 0.7;
        flareArch.material.uniforms.grow.value = 0.25 + 0.75 * (1 - Math.exp(-clock * 0.8));
        flareW.value.copy(vec(s.flare)).normalize().multiplyScalar(R * 1.03).applyMatrix4(spin.matrixWorld);
      }
      for (const m of Object.values(moons)) m.rotation.y += dt * 0.012;
    },
  };
}

/** Sooty puffs that dim part of the star behind them. */
function dustCloud(dir, rnd, center) {
  const n = 26, pos = [], size = [], sd = [];
  dir.normalize();
  for (let i = 0; i < n; i++) {
    const p = dir.clone().multiplyScalar(1.12 + rnd() * 0.45).add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.75));
    if (p.length() < 1.08) p.setLength(1.08 + rnd() * 0.1);
    pos.push(...p.multiplyScalar(R)); size.push(R * (0.35 + rnd() * 0.55)); sd.push(rnd());
  }
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(2, 2);
  g.index = q.index; g.setAttribute('position', q.attributes.position);
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('size', new THREE.InstancedBufferAttribute(new Float32Array(size), 1));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(sd), 1));
  const m = new THREE.Mesh(g, shader({
    transparent: true, depthWrite: false, depthTest: false, uniforms: { center },
    vertexShader: `attribute vec3 at; attribute float size, seed; varying vec2 q; varying float vS; varying vec3 vO, vW;
      void main(){ q = position.xy; vS = seed; vec4 w = modelMatrix * vec4(at, 1.0); vec3 z = normalize(cameraPosition - w.xyz), x = normalize(cross(vec3(0.0, 1.0, 0.0), z)), y = cross(z, x);
      vO = at * 0.01 + (x * position.x + y * position.y) * size * 0.01;
      vW = w.xyz + (x * position.x + y * position.y) * size; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: `varying vec2 q; varying float vS; varying vec3 vO, vW; uniform vec3 center;
      void main(){ float r = length(q); float n = fbm(vO * 1.1 + vec3(0.0, time * 0.002, vS)); float a = smoothstep(1.0, 0.15, r + n * 0.55) * 0.34;
      // Fade out where the puff sinks into the star, instead of being cut by it.
      vec3 rd = normalize(vW - cameraPosition), oc = center - cameraPosition; float along = dot(oc, rd), h = ${R.toFixed(1)} * ${R.toFixed(1)} - dot(oc, oc) + along * along;
      if (h > 0.0) a *= smoothstep(-2.0, 14.0, along - sqrt(h) - length(vW - cameraPosition)); if (a < 0.004) discard;
      gl_FragColor = vec4(vec3(0.085, 0.034, 0.018) * (0.7 + n), a);
      #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = 5;
  return m;
}
