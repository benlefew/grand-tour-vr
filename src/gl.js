// Shared GPU helpers: texture loading, tileable 3D noise and common shader code.
import * as THREE from '../vendor/three/three.module.js';

export { THREE };

/** Uniforms every scene shader shares. `time` is seconds since the app started. */
export const shared = { time: { value: 0 }, noise: { value: null } };

let renderer = null;
let tier = 'high';
export function initGL(r, quality) {
  renderer = r;
  tier = quality;
  shared.noise.value = makeNoise(48);
}

/** Load assets/data/<name>.json, which holds raw bytes as base64 text. Some hosts refuse plain binary files. */
export async function loadBytes(name) {
  const res = await fetch(`assets/data/${name}.json`);
  if (!res.ok) throw new Error(`${name}.json: HTTP ${res.status}`);
  const text = atob(await res.json()), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
}

/** Load assets/tex/<name>. Small screens get the half-size copy in tex/lo. */
export async function loadTexture(name, { srgb = true, wrap = true, tile = false, mips = true, ext = 'jpg' } = {}) {
  const dir = tier === 'high' ? 'assets/tex/' : 'assets/tex/lo/';
  const res = await fetch(`${dir}${name}.${ext}`);
  if (!res.ok) throw new Error(`${name}.${ext}: HTTP ${res.status}`);
  const bitmap = await createImageBitmap(await res.blob(), {
    imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
  });
  const t = new THREE.Texture(bitmap);
  t.flipY = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (tile) t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.userData.width = bitmap.width; // the bitmap is freed below, so remember its size
  t.needsUpdate = true;
  // Upload now, while the jump effect hides any stall, then free the CPU copy.
  renderer.initTexture(t);
  bitmap.close();
  return t;
}

/** Tileable gradient noise, four octaves in RGBA. One fetch replaces a loop. */
function makeNoise(n) {
  const data = new Uint8Array(n * n * n * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  [3, 6, 12, 24].forEach((f, ch) => {
    const g = new Float32Array(f * f * f * 3);
    for (let i = 0; i < g.length; i += 3) {
      const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - z * z);
      g[i] = s * Math.cos(a); g[i + 1] = s * Math.sin(a); g[i + 2] = z;
    }
    const cell = new Array(n), frac = new Float32Array(n), fd = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = ((i + 0.5) / n) * f; cell[i] = Math.floor(p); frac[i] = p - cell[i]; fd[i] = fade(frac[i]); }
    const dot = (ix, iy, iz, x, y, z) => {
      const k = (((iz % f) * f + (iy % f)) * f + (ix % f)) * 3;
      return g[k] * x + g[k + 1] * y + g[k + 2] * z;
    };
    const mix = (a, b, t) => a + (b - a) * t;
    let o = ch;
    for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, o += 4) {
      const x = frac[i], y = frac[j], z = frac[k], X = cell[i], Y = cell[j], Z = cell[k];
      const v = mix(
        mix(mix(dot(X, Y, Z, x, y, z), dot(X + 1, Y, Z, x - 1, y, z), fd[i]),
          mix(dot(X, Y + 1, Z, x, y - 1, z), dot(X + 1, Y + 1, Z, x - 1, y - 1, z), fd[i]), fd[j]),
        mix(mix(dot(X, Y, Z + 1, x, y, z - 1), dot(X + 1, Y, Z + 1, x - 1, y, z - 1), fd[i]),
          mix(dot(X, Y + 1, Z + 1, x, y - 1, z - 1), dot(X + 1, Y + 1, Z + 1, x - 1, y - 1, z - 1), fd[i]), fd[j]), fd[k]);
      data[o] = Math.max(0, Math.min(255, 127.5 + v * 165));
    }
  });
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export const GLSL = /* glsl */ `
precision highp float;
precision highp sampler3D;
uniform float time;
uniform sampler3D noise;
#define PI 3.14159265
// Four octaves, centred on 0, roughly -1..1.
float fbm(vec3 p){ return dot(texture(noise, p) - 0.5, vec4(1.0, 0.5, 0.25, 0.125)) * 1.5; }
float ridged(vec3 p){ vec4 n = 1.0 - abs(texture(noise, p) * 2.0 - 1.0); return dot(n * n, vec4(0.5, 0.25, 0.15, 0.1)); }
// Leaves midtones alone and rolls off highlights, so photographs keep their look.
vec3 knee(vec3 c){ vec3 a = max(c - 0.7, 0.0); return min(c, vec3(0.7)) + 0.3 * (1.0 - exp(-a / 0.3)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// The sky map is a stretched survey image. This puts the black back between the stars.
vec3 deepen(vec3 c){ return pow(c, vec3(1.6)) * 1.4; }
// Breaks up banding in dark gradients.
vec3 dither(vec3 c){ return c + (hash(gl_FragCoord.xy) - 0.5) / 255.0; }
`;

export function shader(params) {
  const { uniforms = {}, vertexShader, fragmentShader, ...rest } = params;
  return new THREE.ShaderMaterial({
    uniforms: { time: shared.time, noise: shared.noise, ...uniforms },
    vertexShader,
    fragmentShader: GLSL + fragmentShader,
    ...rest,
  });
}

/** Free every geometry, material and texture under an object. */
export function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material ?? [])) {
      for (const u of Object.values(m.uniforms ?? {})) {
        if (u.value?.isTexture && u.value !== shared.noise.value && !u.value.userData.keep) u.value.dispose();
      }
      m.map?.dispose?.();
      m.dispose();
    }
  });
}

/** Unit vector for a latitude and longitude, matching SphereGeometry's UVs. */
export function latLon(lat, lon, out = new THREE.Vector3()) {
  const a = THREE.MathUtils.degToRad(lat), o = THREE.MathUtils.degToRad(lon);
  return out.set(Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o));
}
