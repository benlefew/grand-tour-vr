// Flat interface panels for the headset, drawn with canvas and hit-tested by ray.
import { THREE, shader } from './gl.js';

export const INK = '#f4f1ea', SOFT = 'rgba(244,241,234,.66)', FAINT = 'rgba(244,241,234,.16)', GLASS = 'rgba(17,18,21,.90)';
export const font = (px, w = 400) => `${w} ${px}px Jost, Futura, "Century Gothic", sans-serif`;

export class Panel {
  /** width and height in metres; ppm = pixels per metre; bend = radius of curvature. */
  constructor(width, height, { ppm = 1000, bend = 0 } = {}) {
    this.canvas = document.createElement('canvas');
    this.w = this.canvas.width = Math.round(width * ppm); this.h = this.canvas.height = Math.round(height * ppm);
    this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const geo = new THREE.PlaneGeometry(width, height, bend ? 32 : 1, 1);
    if (bend) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i) / bend; p.setXYZ(i, Math.sin(a) * bend, p.getY(i), bend - Math.cos(a) * bend); } }
    this.mesh = new THREE.Mesh(geo, shader({
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
      uniforms: { map: { value: this.tex }, fade: { value: 0 }, hot: { value: new THREE.Vector4() } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float fade; uniform vec4 hot; varying vec2 vUv;
        void main(){ vec4 c = texture2D(map, vUv); vec2 d = smoothstep(hot.zw + 0.004, hot.zw - 0.002, abs(vUv - hot.xy)); c.rgb += d.x * d.y * 0.10 * step(0.0001, hot.z);
        gl_FragColor = vec4(c.rgb, c.a * fade); if (gl_FragColor.a < 0.004) discard;
        #include <colorspace_fragment>
        }`,
    }));
    this.mesh.renderOrder = 300; this.mesh.visible = false;
    this.regions = []; this.shown = false; this.hover = null; this.solid = false;
  }
  show(on = true) { this.shown = on; }
  update(dt) {
    const f = this.mesh.material.uniforms.fade; f.value += ((this.shown ? 1 : 0) - f.value) * Math.min(1, dt * 9);
    this.mesh.visible = f.value > 0.01;
  }
  draw(fn) { this.g.clearRect(0, 0, this.w, this.h); this.regions = []; fn(this.g, this); this.tex.needsUpdate = true; }
  region(x, y, w, h, action, label) { this.regions.push({ x, y, w, h, action, label }); }
  /** Which button is at this texture coordinate? */
  at(uv) { const x = uv.x * this.w, y = (1 - uv.y) * this.h; return this.regions.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) ?? null; }
  setHover(r) {
    if (r === this.hover) return false; this.hover = r; const u = this.mesh.material.uniforms.hot.value;
    if (r) u.set((r.x + r.w / 2) / this.w, 1 - (r.y + r.h / 2) / this.h, r.w / 2 / this.w, r.h / 2 / this.h); else u.set(0, 0, 0, 0);
    return !!r;
  }
}

export function box(g, x, y, w, h, r, fill, stroke, lw = 2) { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } }
/** A small padlock, about 40 units tall at k = 1, centred on x, y. */
export function lock(g, x, y, k, color = INK) { g.strokeStyle = g.fillStyle = color; g.lineWidth = 5 * k; g.beginPath(); g.arc(x, y - 5 * k, 9.5 * k, Math.PI, 0); g.lineTo(x + 9.5 * k, y + 2 * k); g.moveTo(x - 9.5 * k, y - 5 * k); g.lineTo(x - 9.5 * k, y + 2 * k); g.stroke(); g.beginPath(); g.roundRect(x - 16 * k, y, 32 * k, 23 * k, 5 * k); g.fill(); }
export function text(g, s, x, y, f, color = INK, align = 'left') { g.font = f; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); }
export function wrap(g, s, max) { const out = []; let line = ''; for (const w of s.split(' ')) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; }
