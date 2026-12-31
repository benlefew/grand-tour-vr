// The little ship: its cabin, where the tour starts, and its hull, parked
// beside you when you land. tools/make_ship.py models it and bakes its light.
import { THREE, shader, loadBytes, loadTexture, disposeTree } from './gl.js';
import { font, INK, SOFT } from './panel.js';
import { BY_ID, DESTINATIONS, TOTAL_LANDINGS } from './destinations.js';
import { progress } from './progress.js';
import { buildPlanet } from './scenes/planet.js';
import { createHolomap } from './holomap.js';
import { createShelf } from './souvenirs.js';

const PART = { cabin: 0, hull: 1, gear: 2, glass: 3, screens: 4, decals: 5 }, SCALE = 1 / 6000, MATS = 28;

/** Unpack a model into one geometry per part, plus its table of materials. */
async function loadModel(name, wanted) {
  const buf = await loadBytes(name), [count, mats] = new Uint32Array(buf, 0, 2), sizes = new Uint32Array(buf, 8, count * 2), parts = {};
  let at = 8 + count * 8; const table = new Float32Array(buf, at, mats * 8); at += mats * 32;
  wanted.forEach((part, k) => {
    const n = sizes[k * 2], ni = sizes[k * 2 + 1], uvs = part === 'screens' || part === 'decals', i16 = new Int16Array(buf, at, n * 8), i8 = new Int8Array(buf, at, n * 16), u8 = new Uint8Array(buf, at, n * 16);
    const pos = new Int16Array(n * 4), nor = new Int8Array(n * 4), mat = new Uint8Array(n * 4), lit = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { if (c < 3) { pos[i * 4 + c] = i16[i * 8 + c]; nor[i * 4 + c] = i8[i * 16 + 8 + c]; } lit[i * 4 + c] = u8[i * 16 + 12 + c]; if (!c) mat[i * 4] = u8[i * 16 + 6]; }
    at += n * 16; const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 4)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('kind', new THREE.BufferAttribute(mat, 4)); g.setAttribute('lit', new THREE.BufferAttribute(lit, 4, true));
    if (uvs) { g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, at, n * 2), 2, true)); at += n * 4; }
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, at, ni), 1)); at += (ni + (ni % 2)) * 2; parts[part] = g;
  });
  const A = [], B = []; for (let i = 0; i < MATS; i++) { const o = i * 8, t = (k) => (i < mats ? table[o + k] : 0); A.push(new THREE.Vector4(t(0), t(1), t(2), t(3))); B.push(new THREE.Vector4(t(5), t(6), t(7), t(4))); }
  return { parts, uniforms: { matA: { value: A }, matB: { value: B } } };
}

const FILMIC = 'vec3 filmic(vec3 x){ x = max(x, 0.0); return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }';
const ENV = `uniform sampler2D env; vec3 cabinEnv(vec3 p, vec3 r, float rough){ // the cabin's own reflection, bent to suit where you look from
  vec3 d = normalize(p + r * 1.7 - vec3(0.0, 1.45, 0.0)); vec2 uv = vec2(atan(d.x, -d.z) / (2.0 * PI) + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5); vec3 e = textureLod(env, uv, rough * 6.0).rgb; return e * e * 16.0; }`;
const VERT = `attribute vec4 kind, lit; uniform vec4 matA[${MATS}], matB[${MATS}]; varying vec3 vN, vW, vC, vE; varying vec2 vS; varying vec4 vL;
  void main(){ int k = int(kind.x + 0.5); vec4 a = matA[k], b = matB[k]; vC = a.rgb; vS = vec2(a.a, b.a); vE = b.rgb; vL = lit; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Draw text and simple gauges for the screens. v runs down from the top. */
function paintScreens() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const cyan = '#9fd8e8', dim = 'rgba(159,216,232,.45)', amber = '#f0b070';
  /** A drawing area in tenths of a millimetre, whatever shape the texture gives it. */
  const area = (x, y, w, h, mm, tall, fn) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#04080b'; g.fillRect(x, y, w, h); g.translate(x, y); g.scale(w / mm, h / tall); fn(mm, tall); g.restore(); };
  const put = (s, x, y, px, col = INK, w = 400, al = 'left') => { g.font = font(px, w); g.fillStyle = col; g.textAlign = al; g.fillText(s, x, y); };
  const line = (a, b, d, e, col = dim, w = 3) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); };
  function draw() {
    area(0, 0, 512, 512, 1120, 540, (w, h) => {
      put('Star map', 40, 68, 46, INK, 500); put('Point at a place above the table', 40, 116, 32, SOFT); const x = 800, y = 285;
      [48, 80, 118, 160, 206, 252].forEach((r, i) => { g.strokeStyle = dim; g.lineWidth = 2.5; g.beginPath(); g.ellipse(x, y, r, r * 0.86, 0, 0, 7); g.stroke(); const a = i * 2.3 + 0.6; g.fillStyle = i === 2 ? amber : cyan; g.beginPath(); g.arc(x + r * Math.cos(a), y + r * 0.86 * Math.sin(a), i === 2 ? 11 : 7, 0, 7); g.fill(); });
      g.fillStyle = '#ffe2a8'; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill(); put('Parked above', 40, 240, 32, SOFT); put('Earth', 40, 302, 64, INK, 500); put('Jump drive', 40, 400, 32, SOFT); put('Ready', 40, 456, 50, amber, 500);
    });
    area(512, 0, 256, 512, 680, 540, () => { put('Cabin', 36, 68, 46, INK, 500); [['Air', '21% oxygen', 0.82], ['Warmth', '21 °C', 0.6], ['Power', 'Full', 1]].forEach(([a, b, f], i) => { const y = 142 + i * 132; put(a, 36, y, 34, SOFT); put(b, 644, y, 36, INK, 500, 'right'); g.fillStyle = 'rgba(159,216,232,.18)'; g.fillRect(36, y + 26, 608, 18); g.fillStyle = cyan; g.fillRect(36, y + 26, 608 * f, 18); }); });
    area(768, 0, 256, 512, 680, 540, () => { put('Your tour', 36, 68, 46, INK, 500); [['Visited', DESTINATIONS.filter((d) => progress.visited(d)).length, DESTINATIONS.length], ['Landed', progress.landings, TOTAL_LANDINGS], ['Found', progress.found, progress.total]].forEach(([a, n, of], i) => { const y = 142 + i * 132; put(a, 36, y, 34, SOFT); put(`${n} of ${of}`, 644, y, 36, INK, 500, 'right'); g.fillStyle = 'rgba(240,176,112,.2)'; g.fillRect(36, y + 26, 608, 18); g.fillStyle = amber; g.fillRect(36, y + 26, (608 * n) / of, 18); }); });
    area(0, 512, 256, 512, 600, 600, () => { put('Outside', 36, 74, 48, INK, 500); line(36, 104, 564, 104); [['Air', 'None'], ['In sunlight', '120 °C'], ['In shadow', '-150 °C'], ['Sound', 'None']].forEach(([a, b], i) => { put(a, 36, 190 + i * 102, 38, SOFT); put(b, 564, 190 + i * 102, 42, INK, 500, 'right'); }); });
    area(256, 512, 256, 512, 600, 600, () => { put('Rank', 36, 74, 48, INK, 500); line(36, 104, 564, 104); const r = progress.rank.split(' '); r.forEach((s, i) => put(s, 36, 200 + i * 78, 72, amber, 500)); put(`${progress.found} discoveries`, 36, 430, 42, INK); put(`${progress.total - progress.found} still to find`, 36, 494, 42, SOFT); });
    tex.needsUpdate = true;
  }
  draw(); return { tex, draw };
}

/** The scene you start in: the cabin, Earth outside, and the star map glowing over the table. */
export async function buildShip(dest, ctx) {
  const [model, env, earth] = await Promise.all([loadModel('ship_cabin', ['cabin', 'glass', 'screens']), loadTexture('ship_env', { ext: 'png', srgb: false }), buildPlanet(BY_ID.earth, ctx)]);
  const group = new THREE.Group(), outside = { value: new THREE.Color(0.20, 0.29, 0.44) }, lamp = { value: 1 }, base = outside.value.clone(), u = { ...model.uniforms, env: { value: env }, outside, lamp };
  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.scale.setScalar(SCALE); m.frustumCulled = false; group.add(m); return m; };
  const cabin = add(model.parts.cabin, shader({ uniforms: u, vertexShader: VERT.replace('vL = lit;', 'vL = lit; vP = position / 6000.0;').replace('varying vec4 vL;', 'varying vec4 vL; varying vec3 vP;'), fragmentShader: `${ENV}${FILMIC} varying vec3 vN, vW, vC, vE, vP; varying vec2 vS; varying vec4 vL; uniform vec3 outside; uniform float lamp;
    void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW); vec3 inner = vL.rgb * vL.rgb * 8.0 * lamp; float open = vL.a * vL.a;
      vec4 fine = texture(noise, vP * 6.7); float rough = vS.x, metal = vS.y, grain = texture(noise, vP * 2.3).a + fine.r - 1.0, near = 1.0 - smoothstep(0.6, 3.0, length(cameraPosition - vW));
      n = normalize(n + (fine.agb - 0.5) * 0.10 * rough * near); vec3 albedo = vC * (1.0 + grain * 0.16 * rough); vec3 irr = inner + outside * open;
      float nv = max(dot(n, v), 0.02); vec3 f0 = mix(vec3(0.04), vC, metal), F = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
      float reach = clamp(dot(irr, vec3(0.5)) * 1.6 + 0.1, 0.0, 1.0);                                       // corners that get no light reflect little
      vec3 c = albedo * (1.0 - metal) * irr + F * (cabinEnv(vW, reflect(-v, n), rough) * lamp + outside * open * 0.6) * reach + vE;
      gl_FragColor = vec4(dither(filmic(c * 1.4)), 1.0);
      #include <colorspace_fragment>
      }` }));
  cabin.renderOrder = -20; // drawn before the sky and Earth, so that nothing is spent on what the walls hide
  const pane = add(model.parts.glass, shader({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: VERT, fragmentShader: `${ENV}${FILMIC} varying vec3 vN, vW; uniform float lamp;
    void main(){ vec3 v = normalize(cameraPosition - vW), n = normalize(vN); if (dot(n, v) < 0.0) n = -n; float F = 0.035 + 0.6 * pow(1.0 - max(dot(n, v), 0.0), 5.0); gl_FragColor = vec4(filmic(cabinEnv(vW, reflect(-v, n), 0.12) * lamp * F * 0.8), 1.0);
      #include <colorspace_fragment>
      }` })); pane.renderOrder = 200;
  const screens = paintScreens(); add(model.parts.screens, new THREE.MeshBasicMaterial({ map: screens.tex })).renderOrder = -19;

  earth.group.position.set(62, 1.6 + 9, -86); group.add(earth.group);
  const holo = createHolomap(ctx.app); group.add(holo.group, holo.cone);
  const shelf = createShelf(ctx.app, ENV, { env: u.env, outside, lamp }); group.add(shelf.group);
  const warp = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1);
  let gone = false;
  return {
    group, spin: earth.spin, fixed: true, solid: false, radius: 50, distance: 1, near: 1, far: 1, holo, shelf, things: shelf.things, anchor: () => null, anchorParent: () => group, screens,
    setEye(y) { holo.setEye(y); },
    /** Light from outside while the stars rush past. */
    warp(color, amount) { warp.set(color).lerp(WHITE, 0.35).multiplyScalar(0.9); outside.value.copy(base).lerp(warp, amount); },
    refresh() { holo.refresh(); screens.draw(); shelf.refresh(); },
    /** The jump has begun: Earth is behind you. */
    leave() { gone = true; group.remove(earth.group); disposeTree(earth.group); },
    update(dt, camera) { if (!gone) earth.update(dt, camera); holo.update(dt, camera); shelf.update(dt, camera); },
  };
}

/**
 * The outside of the ship, for landings, already in place. `sun` is where the
 * light comes from, or null under solid cloud. `legs` false folds the gear away.
 */
export async function loadHull(renderer, { envMap, legs, fill, sun, light, position, turn }) {
  const model = await loadModel('ship_hull', ['hull', 'gear', 'glass', 'decals']), group = new THREE.Group(), shade = new THREE.WebGLRenderTarget(1536, 1536, { depthTexture: new THREE.DepthTexture(1536, 1536) });
  group.position.set(...position); group.rotation.y = turn;
  const u = { ...model.uniforms, sunDir: { value: sun?.clone() ?? new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(...(sun ? light : [0, 0, 0])) }, shade: { value: shade.depthTexture }, toShade: { value: new THREE.Matrix4() } };
  const make = (glass) => { const mat = new THREE.MeshStandardMaterial({ envMap, envMapIntensity: fill, roughness: 1, metalness: 1, defines: { STANDARD: '', ...(glass ? { TINTED: 1 } : {}) } }); mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); const swap = (from, to, k = 'fragmentShader') => { s[k] = s[k].replace(`#include <${from}>`, to); };
    swap('common', `#include <common>\nattribute vec4 kind, lit; uniform vec4 matA[${MATS}], matB[${MATS}]; uniform mat4 toShade; varying vec3 vC, vE, vS; varying vec4 vSh;`, 'vertexShader');
    swap('begin_vertex', '#include <begin_vertex>\nint k = int(kind.x + 0.5); vC = matA[k].rgb; vE = matB[k].rgb; vS = vec3(matA[k].a, matB[k].a, lit.a * lit.a); vSh = toShade * (modelMatrix * vec4(position, 1.0) + vec4(mat3(modelMatrix) * normal * 0.02 / length(modelMatrix[0].xyz), 0.0));', 'vertexShader');
    swap('common', `#include <common>\nuniform vec3 sunDir, sunCol; uniform sampler2D shade; varying vec3 vC, vE, vS; varying vec4 vSh; ${FILMIC}
      float sunlit(){ vec3 p = vSh.xyz * 0.5 + 0.5; float s = 0.0; for (int i = 0; i < 9; i++) { vec2 o = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0) / 1100.0; s += step(p.z - 0.0020, texture2D(shade, p.xy + o).r); } return s / 9.0; }`);
    swap('color_fragment', 'diffuseColor.rgb = vC;'); swap('roughnessmap_fragment', 'float roughnessFactor = vS.x;'); swap('metalnessmap_fragment', 'float metalnessFactor = vS.y;'); swap('emissivemap_fragment', 'totalEmissiveRadiance = vE * 0.6;');
    // One sun, and nothing from the lamps that light the lectern.
    swap('lights_fragment_begin', `vec3 geometryPosition = -vViewPosition, geometryNormal = normal, geometryViewDir = normalize(vViewPosition), geometryClearcoatNormal = vec3(0.0);
      material.dfg = textureLod(dfgLUT, vec2(material.roughness, saturate(dot(normal, geometryViewDir))), 0.0).rg; material.multiScatteringCompensation = 1.0 + material.specularColorBlended * (1.0 / (material.dfg.x + material.dfg.y) - 1.0); // as three.js does at this point
      IncidentLight sunLight; sunLight.direction = normalize((viewMatrix * vec4(sunDir, 0.0)).xyz); sunLight.color = sunCol * sunlit(); sunLight.visible = true;
      RE_Direct(sunLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight); vec3 iblIrradiance = vec3(0.0), irradiance = vec3(0.0), radiance = vec3(0.0), clearcoatRadiance = vec3(0.0);`);
    swap('aomap_fragment', 'reflectedLight.indirectDiffuse *= vS.z; reflectedLight.indirectSpecular *= vS.z;'); swap('opaque_fragment', '#include <opaque_fragment>\ngl_FragColor.rgb = filmic(gl_FragColor.rgb);');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `void main() {\n vec3 vC_ = vC, vS_ = vS;\n#ifdef TINTED\n vC_ = vec3(0.12, 0.135, 0.15); vS_ = vec3(0.06, 1.0, 1.0); // dark windows that mirror the sky\n#endif`).replace('diffuseColor.rgb = vC;', 'diffuseColor.rgb = vC_;').replace('roughnessFactor = vS.x', 'roughnessFactor = vS_.x').replace('metalnessFactor = vS.y', 'metalnessFactor = vS_.y').replaceAll('*= vS.z', '*= vS_.z');
  }; return mat; };
  const body = make(false), panes = make(true);
  const parts = ['hull', 'glass', ...(legs ? ['gear'] : [])].map((p) => { const m = new THREE.Mesh(model.parts[p], p === 'glass' ? panes : body); m.scale.setScalar(SCALE); group.add(m); return m; });
  if (sun) { // its own shadow, drawn once: nothing here moves
    const eye = new THREE.OrthographicCamera(-6.5, 6.5, 6.5, -6.5, 1, 30), s = new THREE.Scene(), plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); eye.position.copy(group.position).addScaledVector(sun, 15); eye.lookAt(group.position); eye.updateMatrixWorld(true);
    group.updateMatrixWorld(true); for (const m of parts) { const c = new THREE.Mesh(m.geometry, plain); c.matrixAutoUpdate = false; c.matrix.multiplyMatrices(group.matrixWorld, new THREE.Matrix4().makeScale(SCALE, SCALE, SCALE)); s.add(c); }
    const was = [renderer.getRenderTarget(), renderer.xr.enabled]; renderer.xr.enabled = false; renderer.setRenderTarget(shade); renderer.clear(); renderer.render(s, eye); renderer.setRenderTarget(was[0]); renderer.xr.enabled = was[1]; plain.dispose();
    u.toShade.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
  }
  // Her name, on the long panel under each side window.
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#17181b'; g.textAlign = 'center'; g.letterSpacing = '12px'; g.font = font(222, 600); g.fillText('THE GRAND TOURIST', 1030, 300, 1990);
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const name = new THREE.Mesh(model.parts.decals, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); name.scale.setScalar(SCALE); group.add(name);
  return { group, dispose() { shade.depthTexture.dispose(); shade.dispose(); } };
}
