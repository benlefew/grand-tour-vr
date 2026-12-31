// Quest controllers and bare hands. Point and pull the trigger (or pinch) to
// press things; hold and move to turn the world in front of you.
import { THREE, shader } from './gl.js';
import { fx } from './audio.js';

const origin = new THREE.Vector3(), dir = new THREE.Vector3(), q = new THREE.Quaternion(), tmp = new THREE.Vector3(), scl = new THREE.Vector3(1, 1, 1), mat = new THREE.Matrix4();

// Which joints to join up, as chains from the wrist to each fingertip.
const FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const CHAINS = FINGERS.map((f) => ['wrist', ...['metacarpal', 'phalanx-proximal', ...(f === 'thumb' ? [] : ['phalanx-intermediate']), 'phalanx-distal', 'tip'].map((j) => `${f}-${j}`)]);
const BONES = CHAINS.flatMap((c) => c.slice(1).map((j, i) => [c[i], j])), UP = new THREE.Vector3(0, 1, 0);

export function createXRInput(renderer, rig, app, ui, markers) {
  const sources = [0, 1].map((i) => {
    const ray = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i);
    rig.add(ray, grip, hand);
    const s = { ray, grip, hand, info: null, drag: null, hover: null, thing: null, held: null, by: '', at: new THREE.Vector3(), turn: new THREE.Quaternion(), dir: new THREE.Vector3(), origin: new THREE.Vector3(), last: {}, snapped: false };

    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0032, 1, 8, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2), shader({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { gain: { value: 0.5 } },
      vertexShader: 'varying float vT; void main(){ vT = -position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float gain; varying float vT; void main(){ gl_FragColor = vec4(vec3(1.0) * gain * (1.0 - vT) * smoothstep(0.0, 0.05, vT), 1.0); }',
    }));
    beam.renderOrder = 310; beam.frustumCulled = false; ray.add(beam); s.beam = beam;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }));
    dot.renderOrder = 320; dot.visible = false; s.dot = dot;

    // A plain controller: handle, face and tracking ring.
    const shell = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.55, metalness: 0.1 }), dark = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.6 });
    const model = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.075, 6, 16).rotateX(Math.PI / 2), shell); handle.position.z = 0.02;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.028, 24, 16).scale(1, 0.62, 1.15), dark); head.position.set(0, 0.006, -0.035);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 0.014, 16), shell); stick.position.set(0, 0.028, -0.036);
    model.add(handle, head, stick); grip.add(model); s.model = model; model.visible = false;

    const joints = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.6 }), 25), bones = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), joints.material, BONES.length);
    joints.frustumCulled = bones.frustumCulled = false; joints.visible = false; joints.add(bones); rig.add(joints); s.joints = joints; s.bones = bones;

    ray.addEventListener('connected', (e) => { s.info = e.data; s.last = {}; model.visible = !e.data.hand && !!e.data.gamepad; joints.visible = !!e.data.hand; });
    ray.addEventListener('disconnected', () => { drop(s); s.info = null; s.drag = null; s.hover = null; model.visible = joints.visible = false; });
    ray.addEventListener('selectstart', () => press(s)); ray.addEventListener('selectend', () => letGo(s, 'select'));
    ray.addEventListener('squeezestart', () => { aim(s); if (s.thing) grab(s, 'squeeze'); else s.drag = { dir: s.dir.clone() }; }); ray.addEventListener('squeezeend', () => letGo(s, 'squeeze'));
    return s;
  });
  const dots = new THREE.Group(); sources.forEach((s) => dots.add(s.dot));
  const caster = new THREE.Raycaster();

  function buzz(s, strength, ms) { s.info?.gamepad?.hapticActuators?.[0]?.pulse?.(strength, ms); }
  function press(s) {
    aim(s);
    if (s.hit?.region) { buzz(s, 0.5, 30); fx.press(); s.hit.region.action(); }
    else if (s.hit) { /* on a panel but not on a button */ }
    else if (s.thing) grab(s, 'select');
    else if (s.star) { buzz(s, 0.5, 60); fx.press(); s.star.go(); }
    else if (s.mark) { buzz(s, 0.4, 60); app.scan(s.mark.scan.id); }
    else s.drag = { dir: s.dir.clone() };
  }
  // Rocks, a probe and souvenirs can be picked up, near or far, and let go again.
  function grab(s, by) { const t = s.thing; if (!t || s.held) return; for (const o of sources) if (o !== s && o.held === t) drop(o); s.held = t; s.by = by; s.drag = null; reach(s); t.grab(s); buzz(s, 0.5, 40); }
  function letGo(s, by) { s.drag = null; if (s.held && s.by === by) { const t = s.held; s.held = null; t.release(); buzz(s, 0.25, 20); } }
  function drop(s) { if (s.held) { const t = s.held; s.held = null; t.release(); } }
  /** Where the hand holds things: between finger and thumb, or just ahead of the controller. */
  function reach(s) {
    const a = s.info?.hand && s.hand.joints?.['thumb-tip'], b = s.info?.hand && s.hand.joints?.['index-finger-tip'];
    if (a?.visible && b?.visible) { s.hand.updateWorldMatrix(true, false); s.at.setFromMatrixPosition(a.matrix).add(tmp.setFromMatrixPosition(b.matrix)).multiplyScalar(0.5).applyMatrix4(s.hand.matrixWorld); } else s.at.copy(s.origin).addScaledVector(s.dir, 0.07);
    s.ray.getWorldQuaternion(s.turn);
  }
  function aim(s) {
    s.ray.updateWorldMatrix(true, false); s.ray.matrixWorld.decompose(s.origin, q, tmp); s.dir.set(0, 0, -1).applyQuaternion(q);
    caster.set(s.origin, s.dir); caster.far = 12;
    s.hit = ui.hit(caster);
    s.mark = !s.hit && !app.mapOpen && !app.busy ? markers.pick(s.origin, s.dir, s.info?.hand ? 0.062 : 0.045) : null;
    reach(s); s.thing = !s.hit && !s.held && !app.mapOpen && !app.busy ? app.built?.things?.pick(s.origin, s.dir, s.info?.hand ? 0.075 : 0.055, s.at) ?? null : null; if (s.thing) s.mark = null;
    s.star = !s.thing && !s.hit && !app.mapOpen && !app.busy ? app.built?.holo?.pick(s.origin, s.dir, s.info?.hand ? 0.055 : 0.04) ?? null : null; // a place in the ship's hologram
  }
  const down = (s, i) => { const now = !!s.info?.gamepad?.buttons?.[i]?.pressed, was = s.last[i]; s.last[i] = now; return now && !was; };

  return {
    dots,
    buzz(strength, ms) { sources.forEach((s) => buzz(s, strength, ms)); },
    /** `ms` is when this frame's hand positions were true, which matters for how fast a throw is. */
    update(dt, head, ms) {
      let over = null, star = null, thing = null, panelHover = new Map();
      for (const s of sources) {
        s.when = ms; const live = !!s.info && s.ray.visible; s.beam.visible = live; s.dot.visible = false; if (!live) continue;
        aim(s);
        if (s.info.hand) {
          let n = 0; for (const j of Object.values(s.hand.joints ?? {})) if (j.visible && n < 25) { scl.setScalar(Math.max(0.004, (j.jointRadius ?? 0.008) * 0.95)); j.matrix.decompose(tmp, q, origin); s.joints.setMatrixAt(n++, mat.compose(tmp, q, scl)); }
          s.joints.count = n; s.joints.instanceMatrix.needsUpdate = true; n = 0;
          for (const [a, b] of BONES) {
            const A = s.hand.joints?.[a], B = s.hand.joints?.[b]; if (!A?.visible || !B?.visible) continue;
            tmp.setFromMatrixPosition(A.matrix); origin.setFromMatrixPosition(B.matrix).sub(tmp); const len = origin.length(); if (len < 1e-4) continue;
            const r = Math.min(A.jointRadius ?? 0.008, B.jointRadius ?? 0.008) * 0.92; tmp.addScaledVector(origin, 0.5); q.setFromUnitVectors(UP, origin.divideScalar(len)); s.bones.setMatrixAt(n++, mat.compose(tmp, q, scl.set(r, len, r)));
          }
          s.bones.count = n; s.bones.instanceMatrix.needsUpdate = true;
        }
        const point = s.hit?.point ?? null, reach = s.hit ? s.hit.distance : s.thing ? s.thing.pos.distanceTo(s.origin) : s.star ? s.star.pos.distanceTo(s.origin) : 1.1; if (s.thing) thing = thing ?? s.thing; if (s.star && !s.hit) star = star ?? s.star;
        s.beam.scale.set(1, 1, reach); s.beam.material.uniforms.gain.value = s.hit?.region || s.mark || s.star || s.thing || s.drag ? 0.9 : 0.4; if (s.held) s.beam.visible = false;
        if (point && s.hit) { s.dot.visible = true; s.dot.position.copy(point).addScaledVector(s.dir, -0.004); s.dot.scale.setScalar(0.004 * point.distanceTo(head)); s.dot.lookAt(head); }
        if (s.hit) { if (s.hit.region) panelHover.set(s.hit.panel, s.hit.region); } else if (s.mark && !s.drag) over = over ?? s.mark;

        if (s.drag && !app.busy && !app.mapOpen) {
          // Turn the world by how far the hand has swung since the last frame.
          const p = s.drag.dir, yaw = wrapPi(Math.atan2(s.dir.x, -s.dir.z) - Math.atan2(p.x, -p.z)), pitch = Math.asin(s.dir.y) - Math.asin(p.y);
          app.turn(yaw * 2.6, -pitch * 2.6, dt); p.copy(s.dir);
        }
        const g = s.info.gamepad; if (!g || s.info.hand) continue;
        const x = Math.abs(g.axes[2] ?? 0) > 0.15 ? g.axes[2] : 0, y = Math.abs(g.axes[3] ?? 0) > 0.15 ? g.axes[3] : 0;
        if (s.info.handedness === 'left') { if (x || y) { app.turn(x * dt * 1.3, 0, dt); app.zoom(y * dt * 0.9); } }
        else {
          if (Math.abs(x) > 0.7 && !s.snapped) { app.snap(-Math.sign(x) * Math.PI / 6); s.snapped = true; } else if (Math.abs(x) < 0.4) s.snapped = false;
          if (y && Math.abs(y) > Math.abs(x)) app.turn(0, y * dt * 0.9, dt);
        }
        if (down(s, 4)) { fx.press(); app.toggleMap(); } if (down(s, 5)) { fx.press(); app.playPause(); }
      }
      if (app.built?.things?.setHover(thing)) { fx.hover(); sources.forEach((s) => s.thing && buzz(s, 0.15, 15)); }
      if (app.built?.holo?.setHover(star)) { fx.hover(); sources.forEach((s) => s.star && buzz(s, 0.15, 15)); }
      if (markers.setHover(over)) { fx.hover(); sources.forEach((s) => s.mark && buzz(s, 0.15, 15)); }
      for (const p of ui.panels) if (p.setHover(panelHover.get(p) ?? null)) { fx.hover(); sources.forEach((s) => s.hit?.panel === p && buzz(s, 0.12, 12)); }
    },
    reset() { sources.forEach((s) => { drop(s); s.drag = null; s.dot.visible = false; }); },
  };
}
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
