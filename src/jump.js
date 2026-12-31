// The jump between places: space fades to black around the deck, star streaks
// rush past, and the next world loads behind the curtain. A second, inner
// curtain close to your eyes covers a change of the place you stand in.
import { THREE, shader } from './gl.js';

export function createJump() {
  const group = new THREE.Group(), alpha = { value: 1 }, rush = { value: 0 }, travel = { value: 0 }, tint = { value: new THREE.Color(1, 1, 1) };
  const veil = new THREE.Mesh(new THREE.SphereGeometry(3.4, 32, 16), shader({
    transparent: true, side: THREE.BackSide, depthWrite: false, uniforms: { alpha },
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float alpha; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, alpha); }',
  }));
  veil.position.y = 1.3; veil.renderOrder = 100; group.add(veil);

  const shut = { value: 0 }, lid = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 12), shader({
    transparent: true, side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { alpha: shut },
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float alpha; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, alpha); }',
  }));
  lid.renderOrder = 900; lid.visible = false; group.add(lid);

  const n = 420, pos = [], end = [], data = [];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = 3.6 + Math.random() ** 0.6 * 16, z = Math.random(), s = 0.5 + Math.random();
    for (const [e, side] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]]) { pos.push(Math.cos(a) * r, Math.sin(a) * r, z); end.push(e, side); data.push(s, r); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('end', new THREE.Float32BufferAttribute(end, 2)); g.setAttribute('info', new THREE.Float32BufferAttribute(data, 2));
  const streaks = new THREE.Mesh(g, shader({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { rush, travel, tint },
    vertexShader: `attribute vec2 end, info; uniform float rush, travel; varying float vA; varying vec2 vE;
      void main(){ float z = fract(position.z + travel * info.x * 0.32) * 90.0 - 78.0, len = (1.0 + 14.0 * rush) * info.x;
      vec2 dir = normalize(position.xy); vec2 side = vec2(-dir.y, dir.x) * end.y * 0.014 * info.x; vE = end;
      vA = rush * smoothstep(-78.0, -50.0, z) * smoothstep(12.0, -4.0, z);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy + side, z - end.x * len, 1.0); }`,
    fragmentShader: `uniform vec3 tint; varying float vA; varying vec2 vE; void main(){ gl_FragColor = vec4(mix(vec3(1.0), tint, vE.x * 0.8) * vA * (1.0 - vE.x) * (1.0 - vE.y * vE.y) * 0.9, 1.0);
      #include <colorspace_fragment>
      }`,
  }));
  streaks.renderOrder = 101; streaks.frustumCulled = false; const pivot = new THREE.Group(); pivot.position.y = 1.3; pivot.add(streaks); group.add(pivot);

  let target = 1, speed = 1, inner = 0;
  return {
    group,
    get covered() { return alpha.value > 0.995; },
    get dark() { return shut.value > 0.995; },
    get rush() { return rush.value; },
    /** `lean` tips the streaks: 0 for a jump ahead, 1 for going down to a world, -1 for going up. */
    close(color, lean = 0) { target = 1; speed = 1.6; tint.value.set(color); pivot.rotation.x = -lean * Math.PI / 2; },
    /** The inner curtain. `now` skips the fade. */
    dim(on, now) { inner = on ? 1 : 0; if (now) shut.value = inner; },
    /** Aboard the ship the curtain hangs outside its windows. */
    outside(on) { veil.scale.setScalar(on ? 1.75 : 1); pivot.scale.setScalar(on ? 1.75 : 1); },
    /** On a surface the curtain covers the ground at your feet as well. */
    ground(on) { veil.material.depthTest = streaks.material.depthTest = !on; },
    open() { target = 0; speed = 0.75; },
    update(dt, head) {
      shut.value = inner ? Math.min(1, shut.value + dt * 3.2) : Math.max(0, shut.value - dt * 1.7); lid.visible = shut.value > 0.002; if (head) lid.position.copy(head);
      const step = dt * speed; alpha.value = target ? Math.min(1, alpha.value + step) : Math.max(0, alpha.value - step);
      const want = target && alpha.value > 0.6 ? 1 : 0; rush.value += (want - rush.value) * Math.min(1, dt * 2.6); travel.value += dt * (0.2 + rush.value * 1.9);
      veil.visible = alpha.value > 0.002; streaks.visible = rush.value > 0.01;
    },
  };
}
