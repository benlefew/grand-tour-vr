// Hubble photographs given depth. The Crab becomes a hollow shell of filaments
// around a glowing core; the Pillars stand in front of the gas behind them.
import { THREE, shader, loadTexture } from '../gl.js';

const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Loose stars at many depths, so leaning sideways reveals the space between them. */
function starBox(n, size, zNear, zFar, rnd) {
  const pos = [], col = [], sz = [];
  for (let i = 0; i < n; i++) {
    pos.push((rnd() - 0.5) * size, (rnd() - 0.5) * size, zFar + (zNear - zFar) * rnd());
    const warm = rnd(); col.push(1, 0.62 + 0.3 * warm, 0.42 + 0.55 * warm * warm + 0.1); sz.push(1.6 + 3.4 * rnd() ** 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.Float32BufferAttribute(sz, 1));
  const m = new THREE.Points(g, shader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 color; attribute float size; varying vec3 vC; void main(){ vC = color; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = size * clamp(16.0 / -p.z, 0.7, 2.0) * 1.5; }`,
    fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 5.0) - 0.007; if (a <= 0.0) discard; gl_FragColor = vec4(mix(vC, vec3(1.0), a * 0.6) * a, 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  m.renderOrder = 6; m.frustumCulled = false;
  return m;
}

export async function buildNebula(dest, ctx) {
  return dest.scene.variant === 'crab' ? crab(ctx) : pillars(ctx);
}

async function crab() {
  const R = 8.5, map = await loadTexture('crab', { wrap: false });
  const group = new THREE.Group(), spin = new THREE.Group(); group.add(spin);
  const layers = [ // depth, filament gain, haze gain, mirror
    [0.62, 0.52, 0.06, 0], [0.34, 0.24, 0.10, 0], [0.0, 0.0, 0.19, 0], [-0.36, 0.16, 0.08, 1], [-0.62, 0.20, 0.05, 1],
  ];
  for (const [z, fil, haze, mirror] of layers) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 96, 96), shader({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { map: { value: map }, z: { value: z }, fil: { value: fil }, haze: { value: haze }, mirror: { value: mirror } },
      vertexShader: `precision highp sampler3D; uniform sampler3D noise; uniform float z, mirror; varying vec2 vUv; varying vec2 q;
        void main(){ q = position.xy; vUv = mirror > 0.5 ? vec2(1.0 - uv.y, 1.0 - uv.x) : uv;
        vec2 e = vec2(q.x * 0.80 + q.y * 0.60, -q.x * 0.60 + q.y * 0.80) / vec2(1.02, 0.80);        // the nebula's long axis
        float dome = sqrt(max(1.0 - dot(e, e), 0.0)); float n = dot(texture(noise, vec3(q * 0.45, z)).rgb - 0.5, vec3(1.0, 0.7, 0.5));
        vec3 p = vec3(q, z * dome * (1.0 + n * 0.9) + n * 0.10 * dome);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p * ${R.toFixed(1)}, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform float fil, haze; varying vec2 vUv; varying vec2 q;
        void main(){ vec3 c = texture2D(map, vUv).rgb, soft = textureLod(map, vUv, 5.0).rgb;
        vec3 thread = max(c - soft * 0.55, 0.0);
        float edge = smoothstep(1.0, 0.85, max(abs(q.x), abs(q.y)));
        // The layers add up on screen, after colour encoding, so weight each part there.
        gl_FragColor = vec4(soft, 1.0);
        #include <colorspace_fragment>
        vec3 mist = gl_FragColor.rgb * haze * (1.0 + 0.10 * sin(time * 0.5 - length(q) * 9.0) * exp(-length(q) * 3.0));
        gl_FragColor = vec4(thread, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb = (gl_FragColor.rgb * fil + mist) * edge;
        }`,
    }));
    m.renderOrder = 2 + z; m.frustumCulled = false; spin.add(m);
  }
  const pulsar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 q; void main(){ q = position.xy * 2.0; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * 2.6; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying vec2 q; void main(){ float r = length(q); float beat = 0.8 + 0.2 * sin(time * 2.4); float g = (exp(-r * r * 700.0) * 2.0 + 0.20 * exp(-r * 11.0) * beat) * smoothstep(1.0, 0.5, r); gl_FragColor = vec4(vec3(0.75, 0.87, 1.0) * g, 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  pulsar.renderOrder = 5; spin.add(pulsar);
  group.add(starBox(260, 60, 3.5, -34, seeded(5)));
  return { group, spin, moons: {}, radius: R, distance: 1.75, near: 1.0, far: 3.2, limit: 0.75, yaw: 0,
    anchor: (scan) => new THREE.Vector3(...scan.at), anchorParent: () => spin, update() {} };
}

async function pillars() {
  const R = 8, D = 1.42, H = 2136 / 2048;
  const [bg, fg, aux] = await Promise.all([loadTexture('pillars_bg', { wrap: false }), loadTexture('pillars_fg', { wrap: false }), loadTexture('pillars_aux', { srgb: false, wrap: false })]);
  const group = new THREE.Group(), spin = new THREE.Group(); group.add(spin);
  const vert = (body) => `uniform sampler2D aux, map; varying vec2 vUv; varying vec2 q; void main(){ vUv = uv; q = position.xy; vec3 p = vec3(position.x, position.y * ${H.toFixed(4)}, 0.0); ${body} gl_Position = projectionMatrix * modelViewMatrix * vec4(p * ${R.toFixed(1)}, 1.0); }`;
  // Each layer is scaled by its distance, so from the starting point it lines up with the photograph exactly.
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 64, 64), shader({
    transparent: true, depthWrite: false, uniforms: { map: { value: bg }, aux: { value: aux } },
    vertexShader: vert(`float l = dot(textureLod(map, uv, 5.0).rgb, vec3(0.33)); float z = -0.62 + l * 0.5 + 0.18 * dot(position.xy, position.xy) * 0.5; p.z = z; p.xy *= (${D} - z) / ${D};`),
    fragmentShader: `uniform sampler2D map; varying vec2 vUv, q; void main(){ vec3 c = texture2D(map, vUv).rgb;
      float n = fbm(vec3(q * 0.35, time * 0.004)); float a = smoothstep(1.0, 0.55, length(q * vec2(1.0, 0.96)) + n * 0.12);
      gl_FragColor = vec4(knee(c * 1.45), a);
      #include <colorspace_fragment>
      }`,
  }));
  back.renderOrder = 1; back.frustumCulled = false;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 256, 256), shader({
    transparent: true, depthWrite: false, uniforms: { map: { value: fg }, aux: { value: aux } },
    vertexShader: vert(`float z = textureLod(aux, uv, 2.0).g * 0.30; p.z = z; p.xy *= (${D} - z) / ${D};`),
    fragmentShader: `uniform sampler2D map, aux; varying vec2 vUv, q; void main(){ float a = texture2D(aux, vUv).r; if (a < 0.01) discard; vec3 c = texture2D(map, vUv).rgb;
      a *= smoothstep(-1.0, -0.80, q.y); gl_FragColor = vec4(knee(c * 1.45), a);
      #include <colorspace_fragment>
      }`,
  }));
  front.renderOrder = 3; front.frustumCulled = false;
  spin.add(back, front);
  // A thin veil of gas drifting between the pillars and the viewer.
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * ${(R * 0.75).toFixed(1)}, ${(R * 0.42).toFixed(1)}, 1.0); }`,
    fragmentShader: `varying vec2 q; void main(){ float n = fbm(vec3(q * 0.4 + time * 0.002, time * 0.005)) + 0.5 * fbm(vec3(q * 0.9 - time * 0.003, 0.4)); float a = max(n, 0.0) * smoothstep(1.0, 0.2, length(q)) * 0.055;
      gl_FragColor = vec4(dither(vec3(0.42, 0.62, 0.85) * a), 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  veil.renderOrder = 4; spin.add(veil);
  group.add(starBox(180, 46, 3.2, -20, seeded(9)));
  return { group, spin, moons: {}, radius: R, distance: D, near: 0.95, far: 2.4, limit: 0.42, yaw: 0,
    anchor: (scan) => new THREE.Vector3(...scan.at), anchorParent: () => spin, update() {} };
}
