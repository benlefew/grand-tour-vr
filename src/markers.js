// Scan markers: a ring and a name floating on each feature. They keep the same
// apparent size at any distance and hide when their feature is round the back.
import { THREE, shader } from './gl.js';
import { progress } from './progress.js';
import { font } from './panel.js';

const LABEL_W = 640, LABEL_H = 96, FONT_PX = 50, RING_PAD = 1.6;
const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();

export function createMarkers() {
  const group = new THREE.Group();
  const quad = new THREE.PlaneGeometry(2, 2), labelGeo = new THREE.PlaneGeometry(LABEL_W / FONT_PX, LABEL_H / FONT_PX).translate(LABEL_W / FONT_PX / 2, 0, 0);
  let items = [], built = null, hover = null;

  function make(dest, scan) {
    const u = { col: { value: new THREE.Color(dest.color) }, fade: { value: 0 }, hot: { value: 0 }, sweep: { value: 0 }, done: { value: 0 } };
    const ring = new THREE.Mesh(quad, shader({
      transparent: true, depthTest: false, depthWrite: false, uniforms: u,
      vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 col; uniform float fade, hot, sweep, done; varying vec2 q;
        float seg(vec2 p, vec2 a, vec2 b){ vec2 e = b - a, w = p - a; return length(w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0)); }
        void main(){ vec2 p = q * ${RING_PAD.toFixed(1)}; float r = length(p), aa = fwidth(r) * 1.2;
        float R = 1.0 + 0.10 * hot + 0.03 * sin(time * 2.2) * (1.0 - done);
        float line = smoothstep(0.075 + aa, 0.075 - aa * 0.5, abs(r - R));
        float ang = fract(atan(p.x, p.y) / (2.0 * PI) + 1.0);
        float arc = smoothstep(0.13 + aa, 0.13 - aa * 0.5, abs(r - R)) * step(ang, sweep) * step(0.001, sweep);
        float dot_ = smoothstep(0.17 + aa, 0.17 - aa, r) * (1.0 - done);
        float tick = done * smoothstep(0.10 + aa, 0.10 - aa * 0.5, min(seg(p, vec2(-0.42, 0.02), vec2(-0.10, -0.32)), seg(p, vec2(-0.10, -0.32), vec2(0.46, 0.36))));
        float shade = smoothstep(1.5, 0.7, r) * (0.30 + 0.25 * hot);                       // keeps it readable on bright ground
        float ink = max(max(line, arc), max(dot_, tick));
        vec3 k = mix(vec3(1.0), col, 0.25 + 0.75 * max(arc, done * 0.6));
        gl_FragColor = vec4(k * ink, max(ink, shade) * fade * mix(1.0, 0.72, done * (1.0 - hot)));
        #include <colorspace_fragment>
        }`,
    }));
    ring.renderOrder = 251;
    const canvas = document.createElement('canvas'); canvas.width = LABEL_W; canvas.height = LABEL_H;
    const g = canvas.getContext('2d');
    g.font = font(FONT_PX, 500); g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.95)'; g.shadowBlur = 14;
    for (let i = 0; i < 3; i++) g.fillText(scan.name, 14, LABEL_H / 2 + 2);
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const label = new THREE.Mesh(labelGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0 }));
    label.renderOrder = 250;
    group.add(ring, label);
    return { scan, dest, ring, label, u, pos: new THREE.Vector3(), seen: false, sweeping: 0, flip: false, turn: 1, labelWidth: (g.measureText(scan.name).width + 28) / FONT_PX, reach: 0, angle: 0.03 };
  }

  function clear() {
    for (const m of items) { m.ring.material.dispose(); m.label.material.map.dispose(); m.label.material.dispose(); }
    group.clear(); items = []; hover = null; built = null;
  }

  return {
    group,
    get items() { return items; },
    clear,
    set(dest, b_) { clear(); built = b_; items = dest.scans.map((s) => make(dest, s)); },
    byId: (id) => items.find((m) => m.scan.id === id),
    setHover(m) { if (m === hover) return false; hover = m; return !!m; },
    /** Runs the scanning sweep, then calls back. */
    sweep(m, done) { m.sweeping = 1e-4; m.onDone = done; },
    /** `size` is the ring's radius in radians; `text` the label's letter height. On a screen, `list` says where the list of discoveries is: its left and lower edges, from -1 to 1. */
    update(dt, eye, show, size, text, flatCamera, list) {
      if (!built) return;
      for (const m of items) {
        const parent = built.anchorParent(m.scan), local = built.anchor(m.scan);
        if (local) { m.pos.copy(local).multiplyScalar(built.radius); parent.localToWorld(m.pos); } else parent.getWorldPosition(m.pos);
        a.copy(m.pos).sub(eye); const dist = a.length(); a.divideScalar(dist);
        // Behind the globe? Work in the planet's own frame, stretched so that a
        // flattened planet becomes a ball, and test the sight line against it.
        let clear_ = true;
        if (built.solid) {
          const k = 1 / (1 - (built.oblate ?? 0)), rr = built.radius * 0.985;
          b.copy(eye); built.spin.worldToLocal(b); b.y *= k; d.copy(m.pos); built.spin.worldToLocal(d); d.y *= k;
          d.sub(b); const len = d.length(); d.divideScalar(len); const along = -b.dot(d), miss2 = b.lengthSq() - along * along;
          clear_ = !(along > 0 && miss2 < rr * rr && along - Math.sqrt(rr * rr - miss2) < len - built.radius * 0.03);
        }
        m.seen = show && clear_;
        m.u.fade.value += ((m.seen ? 1 : 0) - m.u.fade.value) * Math.min(1, dt * 7);
        const vis = m.u.fade.value > 0.01; m.ring.visible = m.label.visible = vis;
        if (m.sweeping) {
          m.sweeping = Math.min(1, m.sweeping + dt / 0.9); m.u.sweep.value = m.sweeping;
          if (m.sweeping === 1) { m.sweeping = 0; m.u.sweep.value = 0; const f = m.onDone; m.onDone = null; f?.(); }
        }
        if (!vis) continue;
        const hot = m === hover ? 1 : 0; m.u.hot.value += (hot - m.u.hot.value) * Math.min(1, dt * 12);
        m.u.done.value = progress.has(m.dest, m.scan) && !m.sweeping ? 1 : 0;
        m.label.material.opacity = m.u.fade.value * (m.u.done.value && !hot ? 0.75 : 1);
        // A moon gets a ring that fits around it.
        const r = m.scan.moon && parent.geometry?.parameters?.radius ? Math.max(size, Math.min(0.12, (parent.geometry.parameters.radius * 1.25) / dist)) : size;
        m.angle = r;
        m.ring.position.copy(m.pos); if (flatCamera) m.ring.quaternion.copy(flatCamera.quaternion); else m.ring.lookAt(eye); m.ring.scale.setScalar(dist * r * RING_PAD);
        d.set(1, 0, 0).applyQuaternion(m.ring.quaternion);
        // Names sit to the right of the ring, or to its left where they would run into the list on the right. A name fades out, and in again on its new side.
        let over = a.x - 0.40; if (flatCamera) { const wide = (r * 1.25 + m.labelWidth * text) * flatCamera.projectionMatrix.elements[0]; over = b.copy(m.pos).project(flatCamera).z > 1 || b.x - wide < -0.98 ? -1 : b.x + wide + 0.04 - (list && b.y > list.below - 0.06 ? list.left : 0.98); }
        const want = over > (m.flip ? -0.07 : 0);
        if (m.u.fade.value < 0.1) { m.flip = over > 0; m.turn = 1; } else if (want !== m.flip) { m.turn -= dt * 6; if (m.turn <= 0) { m.turn = 0; m.flip = want; } } else m.turn = Math.min(1, m.turn + dt * 6);
        const flip = m.flip; m.label.material.opacity *= m.turn;
        m.label.position.copy(m.pos).addScaledVector(d, dist * (flip ? -(r * 1.25 + m.labelWidth * text) : r * 1.25)); m.label.quaternion.copy(m.ring.quaternion); m.label.scale.setScalar(dist * text);
        m.textAngle = text;
      }
    },
    /** The marker nearest to a pointing ray, or null. Tolerance in radians. */
    pick(origin, dir, tolerance) {
      let best = null, score = 1;
      for (const m of items) {
        if (!m.seen || m.u.fade.value < 0.4) continue;
        a.copy(m.pos).sub(origin).normalize(); const off = Math.acos(Math.min(1, a.dot(dir))) / Math.max(tolerance, m.angle * 1.15);
        if (off < score) { score = off; best = m; }
      }
      return best;
    },
  };
}
