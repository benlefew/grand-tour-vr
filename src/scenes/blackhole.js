// Black holes, ray traced per pixel with general relativity.
//
// tools/make_blackhole_table.py integrates the path of light around a
// non-rotating black hole once and stores it. Here every pixel looks up its own
// path, which gives the real bent image for the exact position of each eye at a
// fixed cost: no ray marching, so it holds frame rate on the headset.
import { THREE, shader, loadBytes } from '../gl.js';

const UNIT = 5;                 // metres per event horizon radius
const W = 512, H = 384, PHI_MAX = 3.4 * Math.PI, BC = 1.5 * Math.sqrt(3);
const PSI_N = 128;

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform highp sampler2D paths, totals, psiTable;
uniform sampler2D sky; uniform mat3 skyRot; uniform vec3 center, normal, axisX; uniform float skyDim, unit;
uniform float inner, outer, temp, bright, wispy;
uniform vec3 compDir, compColor; uniform float compSize;
#ifdef STARS
uniform vec4 orbiters[5];
#endif

float seen = 1.0; // extra shift from the motion of whoever is watching
float lutX(float b){
  float half_ = ${(W / 2).toFixed(1)};
  if (b < ${BC.toFixed(6)}) { float q = sqrt(1.0 - b / ${BC.toFixed(6)}); return ((1.0 - q) * (half_ - 1.0) + 0.5) / ${W.toFixed(1)}; }
  float q = sqrt(1.0 - ${BC.toFixed(6)} / b); return (half_ + q * (half_ - 1.0) + 0.5) / ${W.toFixed(1)};
}
float pathU(float x, float phi){ return texture2D(paths, vec2(x, (phi / ${PHI_MAX.toFixed(5)} * ${(H - 1).toFixed(1)} + 0.5) / ${H.toFixed(1)})).r; }

// Colour of a glowing body, normalised to its brightest channel.
vec3 blackbody(float t){
  t = clamp(t, 900.0, 40000.0) / 100.0;
  float r = t <= 66.0 ? 1.0 : clamp(1.293 * pow(t - 60.0, -0.1332), 0.0, 1.0);
  float g = t <= 66.0 ? clamp(0.390 * log(t) - 0.632, 0.0, 1.0) : clamp(1.130 * pow(t - 60.0, -0.0755), 0.0, 1.0);
  float b = t >= 66.0 ? 1.0 : (t <= 19.0 ? 0.0 : clamp(0.543 * log(t - 10.0) - 1.196, 0.0, 1.0));
  return pow(vec3(r, g, b), vec3(2.2));
}

float gas(float r, float ang, float order){
  float omega = 1.9 / pow(r, 1.5);
  float T = 34.0, p = fract(time / T), q = fract(p + 0.5), w = abs(1.0 - 2.0 * p);
  float lr = log(r) * 1.25;
  // Streaks shear with the orbit. Two cross-faded copies stop them winding up for ever.
  float a1 = ang - omega * (p - 0.5) * T, a2 = ang - omega * (q - 0.5) * T;
  vec3 c1 = vec3(cos(a1), sin(a1), 0.0) * 0.36 + vec3(0.0, 0.0, lr * 1.1), c2 = vec3(cos(a2), sin(a2), 0.0) * 0.36 + vec3(0.0, 0.0, lr * 1.1 + 0.43);
  float n = mix(fbm(c1), fbm(c2), w);
  float s = mix(texture(noise, vec3(c1.xy * 0.7, lr * 3.2)).b, texture(noise, vec3(c2.xy * 0.7, lr * 3.2 + 0.3)).b, w) - 0.5;
  float fineS = texture(noise, vec3(cos(ang) * 0.12, sin(ang) * 0.12, lr * 5.5)).b - 0.5;
  return clamp(0.62 + n * 1.0 + s * 0.9 + fineS * 0.7, 0.0, 1.8);
}

vec4 disk(float u, vec3 p, vec3 h, float b, float order){
  float r = 1.0 / u;
  float fade = smoothstep(inner, inner * 1.09, r) * smoothstep(outer, outer * 0.62, r);
  if (fade <= 0.0) return vec4(0.0);
  float ang = atan(dot(p, cross(normal, axisX)), dot(p, axisX));
  float d = gas(r, ang, order);
  // Gravity and motion shift the light. g > 1 is bluer and brighter.
  float omega = sqrt(0.5 / (r * r * r));
  float g = seen * sqrt(max(1.0 - 1.5 / r, 0.02)) / (1.0 + omega * b * dot(h, normal));
  float prof = pow(inner / r, 0.75) * pow(max(1.0 - sqrt(inner / r) * 0.985, 0.0), 0.25) * 1.9;
  float t = temp * prof * g;
  float power = pow(prof, 2.6) * pow(g, 3.2) * bright * 2.2;
  float dens = mix(clamp(d * 1.05, 0.0, 1.0), pow(clamp(d - 0.35, 0.0, 1.2), 1.7) * 0.8, wispy);
  vec3 c = blackbody(t) * power * (0.30 + 0.95 * d * d);
  float a = clamp(dens * fade * mix(1.05, 0.65, smoothstep(inner, outer, r)), 0.0, 0.985);
  return vec4(c * a, a);
}

vec3 background(vec3 d, float lod){
  vec3 g = skyRot * d;
  vec2 uv = vec2(0.5 + atan(g.x, -g.z) / (2.0 * PI), 0.5 + asin(clamp(g.y, -1.0, 1.0)) / PI);
  vec3 c = deepen(textureLod(sky, uv, lod).rgb) * skyDim;
  if (compSize > 0.0) {
    float a = acos(clamp(dot(d, compDir), -1.0, 1.0)) / compSize;
    float mu = sqrt(max(1.0 - a * a, 0.0));
    float n = fbm(d * 9.0 + time * 0.004);
    c = mix(c, compColor * (0.75 + 0.75 * mu + 0.25 * n) * 1.25, smoothstep(1.02, 0.98, a));
    float x = max(a - 1.0, 0.0);
    c += compColor * (0.55 * exp(-x * 7.0) + 0.16 * exp(-x * 1.4)) * step(1.0, a);
  }
  #ifdef STARS
  for (int i = 0; i < 5; i++) {
    float a = distance(d, orbiters[i].xyz);
    vec3 k = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.78, 0.55), orbiters[i].w);
    c += k * (1.6 * exp(-a * a * 26000.0) + 0.16 * exp(-a * 95.0));
  }
  #endif
  return c;
}

void main(){
  vec3 rd = normalize(vDir), oc = (cameraPosition - center) / unit;
  float rc = length(oc); vec3 e1 = oc / rc;
  float cosIn = clamp(-dot(rd, e1), -1.0, 1.0);
  float sinPsi = sqrt(max(1.0 - cosIn * cosIn, 1e-9));
  vec3 e2 = (rd + e1 * cosIn) / sinPsi, h = cross(e1, e2);
  float psi = acos(clamp(abs(cosIn), 0.0, 1.0));                 // angle from straight in (or out)
  float b = rc * sinPsi / sqrt(1.0 - 1.0 / rc);
  float x = lutX(b);
  bool captured = b < ${BC.toFixed(6)};
  float total = texture2D(totals, vec2(x, 0.5)).r;
  float phiC = psi + texture2D(psiTable, vec2(psi / (PI * 0.5) * ${((PSI_N - 1) / PSI_N).toFixed(6)} + ${(0.5 / PSI_N).toFixed(6)}, 0.5)).r;
  bool inward = cosIn > 0.0;
  if (!inward) phiC = total - phiC;
  float leave = total - phiC;                                       // angle still to sweep before escaping

  vec3 col = vec3(0.0); float trans = 1.0;
  // The ray's orbital plane cuts the disk plane every half turn.
  float a0 = atan(-dot(e1, normal), dot(e2, normal)); if (a0 < 0.0) a0 += PI;
  for (int k = 0; k < 3; k++) {
    float a = a0 + float(k) * PI, phi = phiC + a;
    if (phi > ${PHI_MAX.toFixed(5)} || (!captured && a >= leave) || (!inward && captured)) break;
    float u = pathU(x, phi);
    if (captured && u > 0.98) break;
    if (u > 1.0 / outer && u < 1.0 / inner) {
      vec3 p = cos(a) * e1 + sin(a) * e2;
      vec4 s = disk(u, p, h, b, float(k));
      col += s.rgb * trans; trans *= 1.0 - s.a;
      if (trans < 0.02) break;
    }
  }
  if (!captured || !inward) {
    vec3 d = !captured ? cos(leave) * e1 + sin(leave) * e2 : rd;
    // The bent sky is magnified or squeezed, so choose the mip level by hand.
    float s = max(length(dFdx(d)), length(dFdy(d)));
    col += trans * background(d, clamp(log2(s * SKYW / (2.0 * PI)), 0.0, 7.0)) * smoothstep(0.0, 0.004, b / ${BC.toFixed(6)} - 1.0 + (inward ? 0.0 : 1.0));
  }
  col = 1.0 - exp(-col * 1.35);
  gl_FragColor = vec4(dither(col), 1.0);
  #include <colorspace_fragment>
}`;

/** The shader up to `main`, for src/scenes/fall.js, and how sharply a photon must miss the hole to escape. */
export const TRACE = FRAG.slice(0, FRAG.indexOf('void main(){')), CRITICAL = BC, PHI_LIMIT = PHI_MAX;

/** The stored paths of light, ready for the shader. */
export async function loadPaths() {
  const raw = new Float32Array(await loadBytes('geodesics'));
  const half = (from, len, w, h) => {
    const d = new Uint16Array(len);
    for (let i = 0; i < len; i++) d[i] = THREE.DataUtils.toHalfFloat(Math.min(raw[from + i], 60000));
    const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  };
  return { paths: half(0, W * H, W, H), totals: half(W * H, W, W, 1) };
}

export async function buildBlackHole(dest, ctx) {
  const s = dest.scene, { paths, totals } = await loadPaths();
  const psiData = new Uint16Array(PSI_N);
  const psiTable = new THREE.DataTexture(psiData, PSI_N, 1, THREE.RedFormat, THREE.HalfFloatType);
  psiTable.minFilter = psiTable.magFilter = THREE.LinearFilter;

  const sky = await ctx.starrySky();
  const group = new THREE.Group(), spin = new THREE.Group();
  group.add(spin);
  const holder = new THREE.Group(); holder.rotation.set(s.tilt, 0, s.roll); spin.add(holder);

  const center = new THREE.Vector3(), normal = new THREE.Vector3(0, 1, 0), axisX = new THREE.Vector3(1, 0, 0);
  const comp = s.companion;
  const defines = { SKYW: sky.userData.width.toFixed(1) };
  const orbiters = Array.from({ length: 5 }, () => new THREE.Vector4());
  if (s.stars) defines.STARS = 1;
  const u = {
    paths: { value: paths }, totals: { value: totals }, psiTable: { value: psiTable }, sky: { value: sky }, skyRot: { value: new THREE.Matrix3() }, skyDim: { value: s.sky ?? (s.stars ? 1.5 : 0.85) },
    center: { value: center }, normal: { value: normal }, axisX: { value: axisX }, unit: { value: UNIT },
    inner: { value: s.inner }, outer: { value: s.outer }, temp: { value: s.temp }, bright: { value: s.bright }, wispy: { value: s.wispy ?? 0 },
    compDir: { value: new THREE.Vector3(...(comp?.dir ?? [0, 0, -1])).normalize() }, compSize: { value: comp?.size ?? 0 }, compColor: { value: new THREE.Vector3(...(comp?.color ?? [1, 1, 1])) },
    orbiters: { value: orbiters },
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), shader({
    defines, uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: `varying vec3 vDir; void main(){ vec4 w = vec4(position + cameraPosition, 1.0); vDir = position; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: FRAG,
  }));
  dome.frustumCulled = false; dome.renderOrder = -8;
  group.add(dome);
  if (s.jet) holder.add(jet(1, center, normal, s.outer), jet(-1, center, normal, s.outer));

  const local = new THREE.Vector3();
  let t = 0;
  return {
    group, spin, moons: {}, radius: UNIT, distance: s.distance, near: 11, far: 40, ownSky: true, limitTilt: true,
    anchor: (scan) => new THREE.Vector3(...scan.at),
    // Markers name parts of the bent image, so they stay fixed in front of the viewer.
    anchorParent: () => group,
    update(dt, camera) {
      t += dt;
      group.getWorldPosition(center);
      normal.set(0, 1, 0).transformDirection(holder.matrixWorld);
      axisX.set(1, 0, 0).transformDirection(holder.matrixWorld);
      u.skyRot.value.setFromMatrix4(ctx.skyMatrix).transpose();
      camera.getWorldPosition(local).sub(center);
      fillPsi(psiData, Math.max(6, local.length() / UNIT)); psiTable.needsUpdate = true;
      orbiters.forEach((o, i) => {
        // Stars like S2 on tilted, stretched orbits behind the hole.
        const a = t * (0.16 - i * 0.021) + i * 1.9, e = 0.14 + i * 0.035;
        local.set(Math.cos(a) * e * 1.5, Math.sin(a) * e * (0.35 + 0.12 * i), -1).applyAxisAngle(Z, i * 0.75);
        local.normalize(); o.set(local.x, local.y, local.z, (i % 3) / 2.2);
      });
    },
  };
}
const Z = new THREE.Vector3(0, 0, 1);

/**
 * Angle a photon has swept by the time it reaches the viewer at distance rc,
 * minus the straight-line value, for each viewing angle. Refreshed every frame.
 */
function fillPsi(out, rc) {
  const uc = 1 / rc, k = rc / Math.sqrt(1 - uc);
  for (let i = 0; i < PSI_N; i++) {
    const psi = Math.max(1e-4, (i / (PSI_N - 1)) * Math.PI * 0.5);
    const ib2 = 1 / (k * Math.sin(psi)) ** 2;
    let sum = 0;
    for (let j = 0; j < 40; j++) {
      const w = (j + 0.5) / 40, u = uc * (1 - w * w);
      sum += (2 * uc * w) / Math.sqrt(Math.max(ib2 - u * u + u * u * u, 1e-12));
    }
    out[i] = THREE.DataUtils.toHalfFloat(sum / 40 - psi);
  }
}

function jet(dir, center, normal, outer) {
  const len = 34 * UNIT, g = new THREE.CylinderGeometry(1.5 * UNIT, 0.22 * UNIT, len, 40, 24, true).translate(0, len / 2 + 0.6 * UNIT, 0);
  if (dir < 0) g.rotateX(Math.PI);
  const m = new THREE.Mesh(g, shader({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { len: { value: len }, gain: { value: dir > 0 ? 1 : 0.22 }, center: { value: center }, normal: { value: normal }, outer: { value: outer * UNIT } },   // the receding jet is dimmed by its motion
    vertexShader: `varying vec3 vO, vN, vW; void main(){ vO = position; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vO, vN, vW; uniform float len, gain, outer; uniform vec3 center, normal;
      void main(){ float y = abs(vO.y) / len, a = atan(vO.z, vO.x);
      float mu = abs(dot(normalize(vN), normalize(cameraPosition - vW)));
      float flow = time * 0.05; vec3 q = vec3(cos(a + y * 9.0), sin(a + y * 9.0), 0.0) * 0.16;
      float n = ridged(q + vec3(0.0, 0.0, y * 2.6 - flow)), k = 0.55 + 0.9 * smoothstep(0.35, 0.8, texture(noise, vec3(0.2, 0.4, y * 1.6 - flow * 0.7)).r);
      float body = pow(mu, 2.2) * (0.25 + 1.1 * n * n) * k;
      float fade = smoothstep(0.0, 0.05, y) * pow(max(1.0 - y, 0.0), 1.6) * (0.5 + 0.45 * exp(-y * 7.0));
      // Hidden where the glowing disk, or the shadow itself, lies in front.
      vec3 dir = vW - cameraPosition; float far = length(dir); dir /= far;
      float t = dot(center - cameraPosition, normal) / dot(dir, normal), rr = length(cameraPosition + dir * t - center);
      float front = t > 0.0 && t < far ? smoothstep(outer * 0.55, outer * 1.05, rr) : 1.0;
      float along = dot(center - cameraPosition, dir), miss = length(cameraPosition + dir * along - center);
      if (along < far) front *= smoothstep(2.4, 2.9, miss / ${UNIT.toFixed(1)});
      vec3 c = mix(vec3(0.62, 0.74, 1.0), vec3(0.42, 0.52, 1.0), y) * body * fade * gain * front * 0.42;
      gl_FragColor = vec4(knee(c), 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  m.renderOrder = 2; m.frustumCulled = false;
  return m;
}
