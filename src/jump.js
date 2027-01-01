// The jump between places: space closes around the deck, star streaks and glowing
// gas rush past, and the next world loads behind the curtain. A second, inner
// curtain close to your eyes covers a change of the place you stand in.
import { THREE, shader } from './gl.js';

export function createJump() {
  const group = new THREE.Group(), alpha = { value: 1 }, rush = { value: 0 }, travel = { value: 0 }, tint = { value: new THREE.Color(1, 1, 1) }, way = { value: new THREE.Vector3(0, 0, -1) }, down = { value: 0 }, air = { value: 0 };
  // The curtain. In a jump it is a tunnel of thin gas with a light at its end; on the way down to a world it is the glow of the ground coming up, and its clouds.
  const veil = new THREE.Mesh(new THREE.SphereGeometry(3.4, 48, 32), shader({
    transparent: true, side: THREE.BackSide, depthWrite: false, uniforms: { alpha, rush, travel, tint, way, down, air },
    vertexShader: 'varying vec3 vD; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vD = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float alpha, rush, travel, down, air; uniform vec3 tint, way; varying vec3 vD;
      void main(){ vec3 d = normalize(vD), c = vec3(0.0); float a = smoothstep(0.35 * down, 1.0, alpha); // a world you dive at stays clear at first
      if (rush > 0.004 || down > 0.5) {
        float k = dot(d, way), s = sqrt(max(1.0 - k * k, 1e-4)), z = k / max(s, 0.03); vec3 side = (d - way * k) / s; // z: how far along the wall of the tunnel
        vec3 p = side * 0.55 + way * (z * 0.10 + travel * 0.22); float gas = fbm(p) + 0.55 * fbm(p * 2.3 + 0.4), thread = ridged(side * 1.1 + way * (z * 0.05 + travel * 0.17));
        float fade = exp(-abs(z) * 0.34) * smoothstep(-2.5, 0.5, z), wall = smoothstep(-0.05, 0.75, gas) * fade;
        vec3 deep = mix(tint * tint, vec3(0.10, 0.22, 0.75), 0.55);
        vec3 tunnel = deep * wall * 0.42 + mix(tint, vec3(0.75, 0.85, 1.0), 0.5) * thread * thread * wall * 0.34 + mix(tint, vec3(1.0), 0.55) * (0.70 * exp(-(1.0 - k) * 900.0) + 0.13 * exp(-(1.0 - k) * 34.0));
        // Going down: clouds and lit air all around, or over a world without air only the bright ground below. This stays until the ground is there.
        vec3 dust = mix(tint * tint, tint, 0.45); float low = smoothstep(-0.9, 0.9, k), near = smoothstep(-0.30, 0.85, k);
        vec3 sky = dust * (0.20 + 0.34 * low + 0.34 * smoothstep(-0.3, 0.9, gas) * (0.35 + 0.65 * rush)), bare = dust * near * near * 0.75;
        c = mix(tunnel * rush, mix(bare, sky, air), down);
      }
      gl_FragColor = vec4(dither(knee(c)), a);
      #include <colorspace_fragment>
      }`,
  }));
  veil.position.y = 1.3; veil.renderOrder = 100; group.add(veil);

  const shut = { value: 0 }, lid = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 12), shader({
    transparent: true, side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { alpha: shut },
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float alpha; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, smoothstep(0.0, 1.0, alpha)); }',
  }));
  lid.renderOrder = 900; lid.visible = false; group.add(lid);

  const n = 620, pos = [], end = [], data = [];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = 3.6 + Math.random() ** 0.7 * 17, z = Math.random(), s = 0.45 + Math.random() ** 2 * 1.15;
    for (const [e, side] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]]) { pos.push(Math.cos(a) * r, Math.sin(a) * r, z); end.push(e, side); data.push(s, r); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('end', new THREE.Float32BufferAttribute(end, 2)); g.setAttribute('info', new THREE.Float32BufferAttribute(data, 2));
  const streaks = new THREE.Mesh(g, shader({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { rush, travel, tint, air },
    vertexShader: `attribute vec2 end, info; uniform float rush, travel, air; varying float vA; varying vec2 vE;
      void main(){ float z = fract(position.z + travel * info.x * 0.32) * 90.0 - 78.0, len = (1.0 + 17.0 * rush * rush) * info.x;
      vec2 dir = normalize(position.xy); vec2 side = vec2(-dir.y, dir.x) * end.y * (0.018 + 0.0009 * max(-z, 0.0)) * info.x; vE = end;
      vA = rush * (1.0 - 0.45 * air) * smoothstep(-78.0, -44.0, z) * smoothstep(12.0, -4.0, z) * (0.45 + 0.75 * info.x);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy + side, z - end.x * len, 1.0); }`,
    fragmentShader: `uniform vec3 tint; varying float vA; varying vec2 vE; void main(){ float across = 1.0 - vE.y * vE.y; gl_FragColor = vec4(mix(vec3(1.0), tint, smoothstep(0.0, 0.5, vE.x)) * vA * pow(1.0 - vE.x, 1.6) * across * across, 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  streaks.renderOrder = 101; streaks.frustumCulled = false; const pivot = new THREE.Group(); pivot.position.y = 1.3; pivot.add(streaks); group.add(pivot);

  let target = 1, speed = 1, quick = 1, inner = 0, still = false, calm = false;
  return {
    group,
    get covered() { return alpha.value > 0.995; },
    get dark() { return shut.value > 0.995; },
    get rush() { return rush.value; },
    /**
     * `lean` tips the streaks: 0 for a jump ahead, 1 for going down to a world, -1 for going up. `sky`: that world has clouds or air.
     * `quiet` is a plain fade, for another moment at the same place.
     */
    close(color, lean = 0, sky = false, quiet = false) { target = 1; still = quiet; calm = false; speed = lean > 0 ? 0.72 : lean < 0 ? 1 : 1.5; tint.value.set(color); down.value = Math.abs(lean); air.value = sky ? 1 : 0; way.value.set(0, lean ? -1 : 0, lean ? 0 : -1); pivot.rotation.x = -lean * Math.PI / 2; pivot.position.y = 1.3; },
    /** The inner curtain. `now` skips the fade, `brisk` shortens it. */
    dim(on, now, brisk) { inner = on ? 1 : 0; if (on) quick = brisk ? 2 : 1; if (now) shut.value = inner; },
    /** Aboard the ship the curtain hangs outside its windows. */
    outside(on) { veil.scale.setScalar(on ? 1.75 : 1); pivot.scale.setScalar(on ? 1.75 : 1); },
    /** On a surface the curtain covers the ground at your feet as well. */
    ground(on) { veil.material.depthTest = streaks.material.depthTest = !on; },
    /** Slow down before the curtain opens: nothing should rush past once you stand on the ground. */
    slow() { calm = true; },
    open() { target = 0; speed = 0.8; },
    update(dt, head) {
      shut.value = inner ? Math.min(1, shut.value + dt * 3.2 * quick) : Math.max(0, shut.value - dt * 1.9 * quick); lid.visible = shut.value > 0.002; if (head) lid.position.copy(head);
      const step = dt * speed; alpha.value = target ? Math.min(1, alpha.value + step) : Math.max(0, alpha.value - step);
      const want = target && !still && !calm && alpha.value > (down.value ? 0.3 : 0.15) ? 1 : 0; rush.value += (want - rush.value) * Math.min(1, dt * (want ? 2.8 : calm ? 4.5 : 2.4)); travel.value += dt * (0.2 + rush.value * 2.1);
      veil.visible = alpha.value > 0.002; streaks.visible = rush.value > 0.01;
    },
  };
}
