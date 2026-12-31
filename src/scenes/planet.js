// Planets, moons, atmospheres and rings.
import { THREE, shader, loadTexture, latLon } from '../gl.js';

export const R = 50; // metres in the headset; far enough away that both eyes agree it is huge

const VERT = /* glsl */ `
varying vec3 vN, vW, vO; varying vec2 vUv;
void main(){
  vUv = uv; vO = position;
  vN = mat3(modelMatrix) * normal;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
varying vec3 vN, vW, vO; varying vec2 vUv;
uniform sampler2D map; uniform vec3 sunDir, sunColor; uniform mat3 toWorld;
uniform float ambient, gain;
#ifdef UNDER
  uniform sampler2D under; uniform float reveal;
#endif
#ifdef NIGHT
  uniform sampler2D night;
#endif
#ifdef AUX
  uniform sampler2D aux; uniform float cloudShift;
#endif
#ifdef RELIEF
  uniform sampler2D relief; uniform float reliefAmount;
#endif
#ifdef RINGS
  uniform sampler2D ringMap; uniform vec3 ringNormal, center; uniform vec2 ringSpan;
#endif
#ifdef GAS
  uniform float flow; uniform vec4 vortex;   // vortex: u, v, half width, half height
#endif

vec3 surface(vec2 uv){ return texture2D(map, uv).rgb; }

#ifdef GAS
// Alternating jet streams, plus a turning storm. Two copies of the drift are
// cross-faded so the clouds move forever without smearing.
vec2 drift(vec2 uv, float t){
  float lat = (uv.y - 0.5) * PI;
  float jet = sin(lat * 17.0) * 0.55 + sin(lat * 9.0 + 0.6) * 0.45;
  vec2 d = vec2(jet * 0.0065 * flow * cos(lat), 0.0);
  #ifndef VORTEX
    return uv + d * t;
  #else
  vec2 q = (uv - vortex.xy) / vortex.zw;
  float m = smoothstep(1.35, 0.35, length(q));
  float a = -0.55 * m * t; float s = sin(a), c = cos(a);
  vec2 turned = vortex.xy + vec2(c * q.x - s * q.y, s * q.x + c * q.y) * vortex.zw;
  return mix(uv + d * t, turned, m);
  #endif
}
vec3 gas(vec2 uv){
  float p = fract(time * 0.045), q = fract(p + 0.5), w = abs(1.0 - 2.0 * p);
  vec2 wob = vec2(fbm(vec3(uv * vec2(7.0, 4.0), time * 0.008)), fbm(vec3(uv * vec2(7.0, 4.0) + 3.7, time * 0.008))) * 0.0011 * flow;
  return mix(surface(drift(uv, p - 0.5) + wob), surface(drift(uv, q - 0.5) + wob), w);
}
#endif

void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW), n0 = n;
  float light = 0.0;
  #ifdef GAS
    vec3 albedo = gas(vUv) * gain;
  #else
    vec3 albedo = surface(vUv) * gain;
  #endif

  #ifdef RELIEF
    // Tangent-space slopes baked from laser altimetry, or from the photo mosaic.
    vec3 e = normalize(cross(toWorld[1], n)), m = cross(n, e);
    vec2 s = (texture2D(relief, vUv).rg * 2.0 - 1.0) * reliefAmount;
    n = normalize(n - e * s.x - m * s.y);
  #endif

  float mu0 = dot(n, sunDir), geo = dot(n0, sunDir), mu = max(dot(n0, v), 0.02);
  float lit = smoothstep(-0.06, 0.08, geo);
  #ifdef AIRLESS
    // Lommel-Seeliger: dusty ground looks flat at full phase, not shaded like a ball.
    light = max(mu0, 0.0) * mix(1.0, 1.9 / (max(mu0, 0.0) + mu), 0.55) * lit;
  #else
    light = smoothstep(-0.10, 1.0, mu0) * 1.18 * lit;
  #endif

  vec3 color;
  #ifdef AUX
    // aux: R clouds, G open water, B unused
    vec2 cu = vec2(vUv.x + cloudShift, vUv.y);
    float cloud = texture2D(aux, cu).r;
    vec3 east = normalize(cross(toWorld[1], n0)), north = cross(n0, east);
    vec2 toSun = vec2(dot(sunDir, east), dot(sunDir, north));
    vec2 off = toSun * vec2(0.0016, 0.0032);
    float shade = texture2D(aux, cu + off).r;                       // shadow cast on the ground
    float relief2 = clamp((cloud - texture2D(aux, cu + off * 0.5).r) * 1.6 + 1.0, 0.72, 1.2);
    float water = texture2D(aux, vUv).g;
    vec3 h = normalize(sunDir + v);
    float nh = max(dot(n0, h), 0.0);
    float glint = (pow(nh, 160.0) * 0.55 + pow(nh, 22.0) * 0.10) * water * lit;
    float fres = 0.02 + 0.98 * pow(1.0 - mu, 5.0);
    vec3 ground = albedo * 1.12 * (1.0 - 0.55 * shade * lit);
    color = ground * light * sunColor + glint * (1.0 + 2.0 * fres) * sunColor;
    vec3 cloudCol = vec3(0.98) * light * relief2 * sunColor;
    color = mix(color, cloudCol, cloud * 0.94);
  #else
    color = albedo * light * sunColor;
  #endif
  #ifdef UNDER
    vec3 ground2 = texture2D(under, vUv).rgb * (0.25 + 0.85 * light);
    float edge = fbm(normalize(vO) * 0.8) * 0.35;
    float open = smoothstep(-0.18, 0.18, reveal * 1.8 - 0.4 + edge - 0.35);
    color = mix(color, ground2, open);
  #endif
  #ifdef RINGS
  {
    // Shadow of the rings on the cloud tops.
    float d = dot(ringNormal, sunDir);
    float t = dot(ringNormal, center - vW) / (abs(d) < 1e-4 ? 1e-4 : d);
    if (t > 0.0) {
      float rr = length(vW + sunDir * t - center);
      float x = (rr - ringSpan.x) / (ringSpan.y - ringSpan.x);
      if (x > 0.0 && x < 1.0) color *= 1.0 - 0.85 * texture2D(ringMap, vec2(x, 0.5)).a;
    }
  }
  #endif
  color += albedo * ambient;
  #ifdef NIGHT
    vec3 city = texture2D(night, vUv).rgb;
    city = pow(city, vec3(1.35)) * 1.7;
    color += city * smoothstep(0.04, -0.14, geo) * (1.0 - 0.8 * cloud);
  #endif
  #ifdef GAS
    color *= mix(0.55, 1.0, pow(mu, 0.42));   // limb darkening through deep haze
  #endif
  gl_FragColor = vec4(dither(knee(color)), 1.0);
  #include <colorspace_fragment>
}`;

const ATMO_FRAG = /* glsl */ `
varying vec3 vN, vW, vO; varying vec2 vUv;
uniform vec3 center, sunDir, sunColor, beta; uniform float radius, top, scaleH, strength, mie;
void main(){
  vec3 ro = (cameraPosition - center) / radius, rd = normalize(vW - cameraPosition);
  float b = dot(ro, rd), c = dot(ro, ro);
  float h = b * b - c + top * top; if (h < 0.0) discard; h = sqrt(h);
  float t0 = max(-b - h, 0.0), t1 = -b + h;
  float g = b * b - c + 1.0; bool ground = g > 0.0 && -b - sqrt(g) > 0.0;
  if (ground) t1 = -b - sqrt(g);
  const int N = 9;
  float od = 0.0, last = t0; vec3 sum = vec3(0.0); float msum = 0.0;
  for (int i = 0; i < N; i++) {
    float x = (float(i) + 0.5) / float(N);
    if (ground) x = 1.0 - (1.0 - x) * (1.0 - x);            // crowd samples near the ground
    else { float y = x * 2.0 - 1.0; x = 0.5 + 0.5 * y * abs(y); }  // or near the tangent point
    float t = mix(t0, t1, x), dt = (t - last) * (i == 0 ? 2.0 : 1.0); last = t;
    vec3 p = ro + rd * t; float r = length(p), m = dot(p, sunDir) / r;
    float rho = exp(-(r - 1.0) / scaleH);
    float closest = r * sqrt(max(1.0 - m * m, 0.0));
    float day = m > 0.0 ? 1.0 : smoothstep(1.0 - scaleH * 2.6, 1.0, closest);   // soft twilight
    float airmass = 1.0 / (max(m, 0.0) + 0.09);
    od += rho * dt;
    vec3 T = exp(-beta * (od + rho * scaleH * airmass * 1.2));
    sum += T * rho * dt * day; msum += rho * dt * day;
  }
  float mu = dot(rd, sunDir);
  float ray = 0.75 * (1.0 + mu * mu);
  float hg = 0.25 / pow(1.36 - 1.2 * mu, 1.5);
  vec3 col = sum * beta * sunColor * (ray + mie * hg * 1.4) * strength * 1.15;
  float a = 1.0 - exp(-od * dot(beta, vec3(0.333)) * 0.65 * strength);
  gl_FragColor = vec4(dither(knee(col)), clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}`;

const RING_FRAG = /* glsl */ `
varying vec3 vN, vW, vO; varying vec2 vUv;
uniform sampler2D ringMap; uniform vec3 center, sunDir, ringNormal, sunColor; uniform vec2 ringSpan; uniform float radius;
void main(){
  float x = (length(vW - center) - ringSpan.x) / (ringSpan.y - ringSpan.x);
  if (x < 0.0 || x > 1.0) discard;
  vec4 s = texture2D(ringMap, vec2(x, 0.5));
  vec3 v = normalize(cameraPosition - vW), p = (vW - center) / radius;
  // Planet's shadow, softened a little.
  float along = dot(p, sunDir), miss = length(p - along * sunDir);
  float shadow = along > 0.0 ? 1.0 : smoothstep(0.955, 0.985, miss);
  float sideSun = dot(ringNormal, sunDir), sideEye = dot(ringNormal, v);
  // Lit face reflects; the far face only glows where the ice is thin enough.
  float face = sideSun * sideEye > 0.0 ? 1.0 : 0.55 * (1.0 - s.a) + 0.10;
  float forward = 1.0 + 0.7 * pow(max(dot(-v, sunDir), 0.0), 6.0);
  float alpha = clamp(1.0 - pow(1.0 - s.a, 0.35 + 0.65 / max(abs(sideEye) * 2.2, 0.35)), 0.0, 1.0);
  vec3 c = s.rgb * (0.52 + 0.62 * sqrt(abs(sideSun))) * face * forward * shadow * sunColor * 1.15;
  gl_FragColor = vec4(knee(c + s.rgb * 0.006), alpha);
  #include <colorspace_fragment>
}`;

function sphere(radius, oblate = 0, w = 160, h = 80) {
  const g = new THREE.SphereGeometry(radius, w, h);
  if (oblate) {
    const p = g.attributes.position, n = g.attributes.normal, k = 1 - oblate, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      p.setY(i, p.getY(i) * k);
      v.fromBufferAttribute(n, i); v.y /= k; v.normalize(); n.setXYZ(i, v.x, v.y, v.z);
    }
  }
  return g;
}

/** Glare for a sun seen from far away. Constant angular size, drawn in the sky. */
export function sunGlare(dir, color, size, star = 0.02) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { col: { value: new THREE.Color(...color) }, core: { value: star } },
    vertexShader: `varying vec2 q; void main(){ q = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * c; }`,
    fragmentShader: `uniform vec3 col; uniform float core; varying vec2 q;
      void main(){ float r = length(q); float disc = smoothstep(core * 1.12, core * 0.9, r);
      float g = 0.55 * exp(-r * r * 60.0) + 0.16 * exp(-r * 6.0) + core * 0.045 / (r * r + core * 0.5); g *= smoothstep(1.0, 0.55, r);
      gl_FragColor = vec4(knee(vec3(disc) * mix(col, vec3(1.0), 0.7) * 3.0 + col * g), 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  m.position.copy(dir).multiplyScalar(2600);
  m.scale.setScalar(2600 * size);
  m.renderOrder = -5;
  return m;
}

export async function buildPlanet(dest, ctx) {
  const s = dest.scene;
  const group = new THREE.Group();
  const spin = new THREE.Group(); // turned by the user and by the planet's own rotation
  const axis = new THREE.Group(); // fixed tilt
  axis.rotation.set(s.tilt ?? 0, 0, s.roll ?? 0);
  axis.add(spin);
  group.add(axis);

  const sunDir = new THREE.Vector3(...(s.sunFrom ?? [-0.80, 0.34, 0.62])).normalize();
  const sunColor = new THREE.Color(...(s.sunColor ?? [1, 0.985, 0.96]));
  const center = new THREE.Vector3();
  const live = { sunDir: { value: sunDir }, sunColor: { value: sunColor }, center: { value: center } };

  const names = [s.map, s.under, s.night];
  const [map, under, night, aux, relief] = await Promise.all([
    ...names.map((n) => (n ? loadTexture(n) : null)),
    s.clouds ? loadTexture(`${s.map.split('_')[0]}_aux`, { srgb: false }) : null,
    s.relief ? loadTexture(`${s.map}_relief`, { srgb: false }) : null,
  ]);
  let ringMap = null;
  if (s.rings) ringMap = await loadTexture(`rings_${s.rings}`, { ext: 'png', wrap: false });

  const defines = {};
  const toWorld = new THREE.Matrix3();
  const u = { ...live, map: { value: map }, toWorld: { value: toWorld }, ambient: { value: 0.0035 }, gain: { value: s.gain ?? 1 } };
  if (s.under) { defines.UNDER = 1; u.under = { value: under }; u.reveal = { value: 0 }; }
  if (s.night) { defines.NIGHT = 1; u.night = { value: night }; }
  if (s.clouds) { defines.AUX = 1; u.aux = { value: aux }; u.cloudShift = { value: 0 }; }
  if (s.relief) { defines.RELIEF = 1; u.relief = { value: relief }; u.reliefAmount = { value: s.relief }; }
  if (!s.atmo && !s.gas) defines.AIRLESS = 1;
  if (s.gas) { defines.GAS = 1; u.flow = { value: s.gas.flow }; u.vortex = { value: new THREE.Vector4(...(s.gas.vortex ?? [0, 0, 1, 1])) }; if (s.gas.vortex) defines.VORTEX = 1; }

  const ringNormal = new THREE.Vector3(0, 1, 0);
  const span = s.rings === 'saturn' ? [1.236, 2.327] : [1.60, 2.03];
  const ringU = { ringMap: { value: ringMap }, ringNormal: { value: ringNormal }, ringSpan: { value: new THREE.Vector2(span[0] * R, span[1] * R) } };
  if (s.rings) { defines.RINGS = 1; Object.assign(u, ringU); }

  const body = new THREE.Mesh(sphere(R, s.oblate), shader({ defines, uniforms: u, vertexShader: VERT, fragmentShader: FRAG }));
  spin.add(body);

  if (s.atmo) {
    const a = s.atmo, top = 1 + a.height;
    const beta = new THREE.Vector3(...a.color).multiplyScalar(1.55 / (a.height * 14));
    const shell = new THREE.Mesh(new THREE.SphereGeometry(R * top, 160, 80), shader({
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...live, beta: { value: beta }, radius: { value: R }, top: { value: top }, scaleH: { value: a.height * 0.24 }, strength: { value: a.strength }, mie: { value: a.mie } },
      vertexShader: VERT, fragmentShader: ATMO_FRAG,
    }));
    shell.renderOrder = 2;
    group.add(shell);
  }

  if (s.rings) {
    const g = new THREE.RingGeometry(span[0] * R * 0.995, span[1] * R * 1.005, 200, 1).rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(g, shader({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...live, ...ringU, radius: { value: R } }, vertexShader: VERT, fragmentShader: RING_FRAG,
    }));
    ring.renderOrder = 1;
    axis.add(ring);
  }

  const moons = {};
  for (const m of s.moons ?? []) {
    const mu = { ...live, map: { value: await loadTexture(m.map) }, toWorld: { value: toWorld }, ambient: { value: 0.003 }, gain: { value: m.gain ?? 1 } };
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(m.r * R, 64, 32), shader({ defines: { AIRLESS: 1 }, uniforms: mu, vertexShader: VERT, fragmentShader: FRAG }));
    mesh.position.set(...m.at).multiplyScalar(R);
    mesh.rotation.y = 2.4;
    group.add(mesh);
    moons[m.id] = mesh;
  }

  // The Sun as seen from here: its true apparent size, never smaller than a bright star.
  const au = s.sunAU ?? 1;
  const glare = s.redSun
    ? sunGlare(sunDir, [1.0, 0.42, 0.2], 0.62, 0.075)
    : sunGlare(sunDir, [1, 0.94, 0.84], Math.max(0.09, 0.34 / Math.sqrt(au)), Math.max(0.012, 0.0137 / Math.sqrt(au)));
  if (s.redSun) { moons.star = glare; glare.position.normalize().multiplyScalar(2600); }
  ctx.backdrop.add(glare);

  if (s.earthInSky) ctx.backdrop.add(await skyWorld('earth_day', 'earth_aux', new THREE.Vector3(0.62, 0.42, -0.66), 0.0332, live));
  if (s.moon) ctx.backdrop.add(await skyWorld('moon', null, new THREE.Vector3(0.72, 0.30, -0.62), 0.022, live));

  spin.rotation.y = THREE.MathUtils.degToRad(-90 - (s.yaw ?? 0));
  let revealTo = 0;
  return {
    group, spin, moons, radius: R, solid: true, oblate: s.oblate ?? 0,
    distance: s.distance ?? 2.25, near: s.rings ? 1.5 : 1.32, far: 4.6, flatFit: s.rings === 'saturn' ? 1.4 : 1.12,
    anchor: (scan) => (scan.moon ? null : scan.at ? new THREE.Vector3(...scan.at) : latLon(scan.lat, scan.lon).multiply(new THREE.Vector3(1, 1 - (s.oblate ?? 0), 1))),
    anchorParent: (scan) => (scan.moon ? moons[scan.moon] : scan.ring ? axis : spin),
    onScan(scan) { if (scan.reveal) revealTo = 1; },
    update(dt) {
      spin.rotation.y += (s.spin ?? 0.004) * dt;
      group.getWorldPosition(center);
      toWorld.setFromMatrix4(spin.matrixWorld);
      ringNormal.set(0, 1, 0).transformDirection(axis.matrixWorld);
      if (u.cloudShift) u.cloudShift.value -= 0.00035 * dt;
      if (u.reveal) u.reveal.value += (revealTo - u.reveal.value) * Math.min(1, dt * 0.9);
      for (const m of Object.values(moons)) if (m !== glare) m.rotation.y += dt * 0.01;
    },
  };
}

/** A distant world drawn in the backdrop at its true apparent size. */
export async function skyWorld(name, auxName, dir, angle, live) {
  const defines = auxName ? { AUX: 1 } : { AIRLESS: 1 };
  const u = { sunDir: live.sunDir, sunColor: live.sunColor, map: { value: await loadTexture(`${name}_small`) },
    aux: { value: auxName ? await loadTexture(`${auxName}_small`, { srgb: false }) : null },
    cloudShift: { value: 0 }, toWorld: { value: new THREE.Matrix3() }, ambient: { value: 0.003 }, gain: { value: auxName ? 1 : 2 } };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), shader({ defines, uniforms: u, vertexShader: VERT, fragmentShader: FRAG }));
  mesh.position.copy(dir.normalize()).multiplyScalar(1500);
  mesh.scale.setScalar(1500 * angle);
  mesh.rotation.set(0.3, 1.2, 0);
  return mesh;
}
