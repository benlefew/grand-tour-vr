// The glass observation deck you stand on. It never moves, which is what keeps
// jumping between stars comfortable.
import { THREE, shader } from './gl.js';

export function createDeck() {
  const deck = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.35, roughness: 0.42 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.2, roughness: 0.7 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const ring = new THREE.Group(); deck.add(ring); // everything but the lectern; hidden where there is a floor to stand on
  const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); ring.add(o); return o; };

  const profile = [[1.50, -0.02], [1.50, 0.02], [1.56, 0.045], [1.70, 0.045], [1.75, 0.01], [1.72, -0.07], [1.56, -0.09], [1.50, -0.02]].map(([x, y]) => new THREE.Vector2(x, y));
  add(new THREE.LatheGeometry(profile, 72), metal);
  add(new THREE.TorusGeometry(1.525, 0.006, 6, 96).rotateX(Math.PI / 2), glow, 0, 0.035);
  add(new THREE.CylinderGeometry(0.42, 0.44, 0.03, 48), dark, 0, -0.012);
  add(new THREE.TorusGeometry(0.425, 0.004, 6, 64).rotateX(Math.PI / 2), glow, 0, 0.004);
  add(new THREE.TorusGeometry(1.64, 0.017, 10, 96).rotateX(Math.PI / 2), metal, 0, 0.93);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * Math.PI * 2; add(new THREE.CylinderGeometry(0.009, 0.013, 0.9, 8), metal, Math.sin(a) * 1.64, 0.48, Math.cos(a) * 1.64); }
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5, s = add(new THREE.BoxGeometry(0.03, 0.02, 1.1), metal, Math.sin(a) * 0.97, -0.03, Math.cos(a) * 0.97); s.rotation.y = a; }

  // Glass: clear below you, brighter at a glancing angle.
  const glass = new THREE.Mesh(new THREE.CircleGeometry(1.52, 72).rotateX(-Math.PI / 2), shader({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { tint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: 'varying vec3 vW, vL; void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW, vL; uniform vec3 tint; void main(){ float f = pow(1.0 - abs(normalize(cameraPosition - vW).y), 3.0), r = length(vL.xz);
      float ring = smoothstep(0.004, 0.0, abs(r - 0.95)) * 0.35; gl_FragColor = vec4(mix(vec3(0.55, 0.62, 0.70), tint, 0.35), 0.035 + 0.16 * f + ring * 0.4);
      #include <colorspace_fragment>
      }`,
  }));
  glass.renderOrder = 200; ring.add(glass);

  // Console: a slim lectern. The buttons are a panel that main.js mounts on top.
  const stand = add(new THREE.CylinderGeometry(0.035, 0.06, 0.80, 20), metal, 0, 0.40, -1.24); deck.add(stand);
  // Lectern: origin at the middle of the top plate, +Z out of its face, tipped toward you.
  const console_ = new THREE.Group(); console_.position.set(0, 0.86, -1.2); console_.rotation.x = -Math.PI / 2 + 0.72; deck.add(console_);
  console_.add(new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.25, 0.022), dark));

  const key = new THREE.DirectionalLight(0xffffff, 2.2), fill = new THREE.HemisphereLight(0x8899bb, 0x221a14, 0.55); deck.add(key, key.target, fill);
  // Aboard the ship the lectern stands nearer and lower, clear of the hologram.
  let off = 0, near = false;
  const settle = () => { const y = Math.max(0.42, 0.86 + off - (near ? 0.17 : 0)), z = near ? 0.30 : 0; console_.position.set(0, y, -1.2 + z); console_.rotation.x = -Math.PI / 2 + (near ? 0.60 : 0.72); stand.scale.y = (y - 0.06) / 0.80; stand.position.set(0, (y - 0.06) / 2, -1.24 + z); };
  return {
    group: deck, console: console_,
    /** Raise or lower the lectern to suit the person, sitting or standing. */
    setHeight(d) { off = d; settle(); },
    /** `on` shows the glass deck, not just the lectern; `aboard` moves the lectern to its place in the ship. */
    floor(on, aboard) { ring.visible = on; near = aboard; settle(); },
    /** Light the deck from wherever the light really is, in the destination's colour. */
    light(color, dir) { const c = new THREE.Color(color); glow.color.copy(c).multiplyScalar(1.1); glass.material.uniforms.tint.value.copy(c); key.color.copy(c).lerp(new THREE.Color(1, 1, 1), 0.55); fill.color.copy(c).lerp(new THREE.Color(0x7788aa), 0.5); key.position.set(...dir).multiplyScalar(5); },
  };
}
