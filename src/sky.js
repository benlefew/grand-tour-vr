// The background: a Milky Way panorama with 41,000 catalogue stars drawn as
// points on top, so stars stay sharp in the headset instead of blurring.
import { THREE, shader, loadTexture, loadBytes } from './gl.js';

const RADIUS = 3000;

export async function createSky() {
  const group = new THREE.Group();
  const map = await loadTexture('milkyway_4k', { wrap: true });
  map.userData.keep = true;

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS, 48, 24),
    shader({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { map: { value: map }, dim: { value: 1 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = vec2(1.25 - uv.x, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform float dim; varying vec2 vUv;
        void main(){ vec3 c = deepen(texture2D(map, vUv).rgb); gl_FragColor = vec4(dither(c * dim), 1.0);
        #include <colorspace_fragment>
        }`,
    }),
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);

  const buf = await loadBytes('stars');
  const view = new DataView(buf);
  const n = buf.byteLength / 8;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 8;
    const g = [0, 2, 4].map((k) => view.getInt16(o + k, true) / 32767);
    // Galactic axes to world axes: galactic centre at -Z, north pole up.
    pos[i * 3] = -g[1] * (RADIUS * 0.96); pos[i * 3 + 1] = g[2] * (RADIUS * 0.96); pos[i * 3 + 2] = -g[0] * (RADIUS * 0.96);
    const mag = view.getUint8(o + 6) / 24 - 2, bv = view.getUint8(o + 7) / 90 - 0.5;
    const c = starColor(bv), flux = Math.pow(2.512, 4.2 - mag);
    // Bright stars grow a little; faint ones keep a minimum size and dim instead.
    size[i] = Math.min(6.5, 1.7 + Math.max(0, 4.4 - mag) * 0.75);
    const k = Math.min(1.6, 0.10 + 0.62 * Math.pow(flux, 0.46));
    col.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const stars = new THREE.Points(geo, shader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { dim: { value: 1 }, pixel: { value: 1 } },
    vertexShader: `attribute vec3 color; attribute float size; uniform float pixel; varying vec3 vC;
      void main(){ vC = color; gl_PointSize = size * pixel; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float dim; varying vec3 vC;
      void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 3.5) - 0.03; if (a <= 0.0) discard;
      gl_FragColor = vec4(vC * dim * a, 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  group.add(stars);

  return {
    group, map,
    /** 0 hides everything; black hole scenes draw their own bent sky instead. */
    set(dim, showStars = true) {
      dome.visible = dim > 0; stars.visible = dim > 0 && showStars;
      dome.material.uniforms.dim.value = dim; stars.material.uniforms.dim.value = Math.min(1, dim * 1.1);
    },
    setPixelScale(s) { stars.material.uniforms.pixel.value = s; },
  };
}

/** Approximate linear RGB for a B-V colour index. */
function starColor(bv) {
  const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  const x = Math.max(0, Math.min(1, (t - 3000) / 9000));
  const hot = [0.66, 0.78, 1.0], mid = [1.0, 0.96, 0.9], cool = [1.0, 0.62, 0.36];
  const [a, b, k] = x < 0.3 ? [cool, mid, x / 0.3] : [mid, hot, (x - 0.3) / 0.7];
  return a.map((v, i) => v + (b[i] - v) * k);
}
