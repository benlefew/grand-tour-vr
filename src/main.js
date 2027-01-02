// Our Grand Universe: teleport around the universe in a Quest 3 (or any browser).
//
// There are three kinds of place: the ship, where the tour starts, with the size
// room next door; a glass deck in orbit near each destination; and, for some of
// those, a landing.
import { THREE, shared, initGL, loadTexture, disposeTree } from './gl.js';
import { DESTINATIONS, PLACES, SHIP, BY_ID, TOTAL_LANDINGS } from './destinations.js';
import { ROOM } from './sizes.js';
import { FINALE } from './finale.js';
import { DEMO, BEYOND } from './edition.js';
import { createSky } from './sky.js';
import { createDeck } from './deck.js';
import { createJump } from './jump.js';
import { createMarkers } from './markers.js';
import { createVRUI, loadThumbs } from './vrui.js';
import { createXRInput } from './xrinput.js';
import { createFlat } from './flat.js';
import { progress } from './progress.js';
import * as audio from './audio.js';
import { BUILD } from './scenes/index.js';
import { gameAddress, questLink } from './share.js';
import { desktop, fitWindow } from './desktop.js';

const SKY = { crab: 0.5, pillars: 0.6, milkyway: 0.0 };          // how much of our own night sky to show; elsewhere 1
const $ = (id) => document.getElementById(id);
const options = new URLSearchParams(location.search);
const clean = options.has('clean'); document.body.classList.toggle('clean', clean);   // no interface, for pictures
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = THREE.MathUtils.clamp;

// ── renderer ─────────────────────────────────────────────────────────────
const canvas = $('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { fail(desktop ? 'This computer cannot draw the 3D graphics. Updating its graphics driver may help.' : 'This browser cannot draw 3D graphics (WebGL 2 is off or missing).', e); throw e; }
renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); renderer.info.autoReset = true;
const headset = /OculusBrowser|Quest/i.test(navigator.userAgent), phone = !headset && matchMedia('(pointer: coarse)').matches;
const quality = options.get('quality') ?? (phone || renderer.capabilities.maxTextureSize < 8192 ? 'low' : 'high');
initGL(renderer, quality);

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.05, 5000), rig = new THREE.Group();
scene.background = new THREE.Color(0); rig.add(camera); scene.add(rig);
const world = new THREE.Group(), backdrop = new THREE.Group(); scene.add(world, backdrop);
const deck = createDeck(), jump = createJump(), markers = createMarkers(); scene.add(deck.group, jump.group, markers.group); deck.group.visible = false;
const head = new THREE.Vector3(0, 1.6, 0), fwd = new THREE.Vector3();

// ── state and actions shared by the headset and the page ─────────────────
let built = null, sky = null, eyeY = 1.6, dist = 2, distTo = 2, lens = 1, lensTo = 1, toured = false, compared = false, sharp = 1, yawVel = 0, pitchVel = 0, dragging = 0, faceBy = 0, tipBy = 0, spin0 = 0, lookYaw = 0, lookPitch = 0, lookTo = null, watchFrom = null, tip = 0, wantNext = null, hintTime = 0;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
const inside = (d) => d === SHIP || d === ROOM;
const pitchNode = () => (built.ownSky ? built.spin : built.group);

const app = {
  camera, markers, renderer, dest: null, busy: true, started: false, inXR: false, mapOpen: false, line: null, hint: null, active: null, scanning: false, asked: null, leaving: false,
  get built() { return built; },
  get panels() { return ui.panels; },
  /** The destination this place belongs to: Mars, whether in orbit or on the ground. Null aboard the ship. */
  get base() { const d = app.dest?.base ?? app.dest; return inside(d) ? null : d; },
  get aboard() { return app.dest === SHIP; },
  /** Aboard the ship, in the cabin or in the size room. */
  get inside() { return inside(app.dest); },
  get landed() { return !!app.dest?.base; },
  go(id) { const shut = PLACES.find((p) => p.id === id && p.locked); if (shut) { app.locked(`${shut.name} is in the full game`); return; } app.mapOpen = false; if (id === app.dest?.id && !app.busy) { refresh(); return; } travel(BY_ID[id]); },
  step(n) { const i = app.base ? DESTINATIONS.indexOf(app.base) : n > 0 ? -1 : 0; travel(DESTINATIONS[(i + n + DESTINATIONS.length) % DESTINATIONS.length]); },
  /** Make a trip from here, by default the next one you have not made, or go back up to orbit. */
  land(trip) { if (app.landed) travel(app.dest.base); else if (app.dest?.trips?.length) travel(trip ?? progress.next(app.dest)); },
  /** In the demo: say that something is only in the full game. On the headset's open map, the heading says it. */
  locked(title, shut = true) { if (!app.inXR) flat.offer(title, BEYOND, shut); else if (app.mapOpen) { app.asked = title; ui.refresh(); } else ui.note(title, BEYOND, 7); },
  /** On a screen: pick something up and throw it, always at the same speed, so that worlds can be compared. */
  throwOne() { if (!app.busy) built?.things?.throwOne?.(camera); },
  /** Two lines about what is going on. In a headset, `low` puts them beside the view, by the way back, instead of above it. */
  note(title, sub, seconds, low = false) { if (clean) return; if (app.inXR) ui.note(title, sub, seconds, low); else flat.note(title, sub, seconds); },
  hush() { ui.hush(); flat.hush(); },
  /** On a screen, keep something that is flying away in view. */
  /** On a screen, follow something that falls out of view; with nothing to follow, look back to where you were looking. */
  watch(p) { if (app.inXR) return; if (dragging > 0) { watchFrom = null; return; } if (!p) { if (watchFrom) lookTo = watchFrom; watchFrom = null; return; } const n = tmpV.copy(p).project(camera), front = tmpV2.copy(p).applyMatrix4(camera.matrixWorldInverse).z < 0; if (front && Math.abs(n.x) < 0.7 && n.y < 0.62 && n.y > -0.2) return; tmpV2.copy(p).sub(head).normalize(); const yaw = Math.atan2(-tmpV2.x, -tmpV2.z), near = lookYaw + Math.atan2(Math.sin(yaw - lookYaw), Math.cos(yaw - lookYaw)); watchFrom ??= [lookYaw, lookPitch]; lookTo = [near, clamp(tmpV2.y < 0 ? Math.asin(tmpV2.y) : Math.asin(tmpV2.y) * 0.8, -1.2, 0.9)]; },
  /** The last words of a trip that ends by itself, and then the way back. */
  finish(id, lines) { const at = app.dest; audio.speak(id, lines, (line) => { app.line = line; refresh(); }, () => { if (app.dest === at && !app.busy) travel(at.base); }); refresh(); },
  /** Back to the ship. On the ground that means up to the planet, where its other landings are; from there, home. */
  board() { if (!app.aboard) travel(app.dest?.base ?? SHIP); },
  /** Through the door to the size room. */
  sizes() { if (ROOM.locked) app.locked('The size room is in the full game'); else if (app.dest !== ROOM) travel(ROOM); },
  /** Two worlds that go together are side by side. The first time, or when asked to, the narrator tells about them. */
  met(pair, say) {
    if (app.busy || !app.started) return; const isNew = !progress.compared(pair), all = app.dest.pairs.length;
    if (isNew) { progress.compare(pair); audio.fx.found(); xr?.buzz(0.6, 90); toast(progress.pairs === all ? 'Every pair compared' : `${progress.pairs} of ${all} pairs compared`); }
    if (isNew || say) narrate(pair.id, isNew ? 0.5 : 0.1); refresh();
  },
  /** The narrator stops in mid-sentence: something else is about to be told. */
  quiet() { clearTimeout(nextLine); audio.stopVoice(); app.line = app.hint = app.active = null; },
  /** On a screen, turn to look somewhere. */
  face(yaw, pitch) { if (!app.inXR) lookTo = [lookYaw + Math.atan2(Math.sin(yaw - lookYaw), Math.cos(yaw - lookYaw)), pitch]; },
  refresh() { if (app.hint && app.dest?.pairs) app.hint = built.hint(app.inXR); refresh(); },
  toggleMap(on = !app.mapOpen) { app.asked = null; app.mapOpen = on && !app.busy; refresh(); },
  toggleCaptions() { progress.captions = !progress.captions; refresh(); },
  /** Out of the game: close its window, or in a browser go back to the first page. In a headset, VR has to end first. */
  leave() { if (desktop) { desktop.quit(); return; } if (app.inXR) { app.leaving = true; renderer.xr.getSession()?.end().catch(() => {}); return; } app.leaving = false; app.quiet(); app.mapOpen = false; app.started = false; document.body.classList.remove('playing'); audio.sleep(); if (app.dest !== SHIP) travel(SHIP); refresh(); $('explore').focus(); },
  toggleMusic() { audio.setMusic(!progress.music); refresh(); },
  playPause() { if (app.busy) return; if (!audio.togglePause()) narrate(app.active ?? null, 0, true); refresh(); },
  scan(id) {
    const m = markers.byId(id); if (!m || app.busy || app.scanning || !app.started) return;
    clearTimeout(nextLine); audio.stopVoice(); app.line = null; app.hint = null; app.active = id; app.scanning = true; app.mapOpen = false;
    if (!m.seen) turnToFace(m); else if (!app.inXR) glance(m);
    audio.fx.scan(); audio.preload(`${app.dest.id}-${id}`);
    const at = app.dest;
    markers.sweep(m, () => {
      if (at !== app.dest) return; app.scanning = false;
      const isNew = !progress.has(app.dest, m.scan), rank = progress.scan(app.dest, m.scan);
      built.onScan?.(m.scan); audio.fx.found(); xr?.buzz(0.6, 90);
      if (rank) { setTimeout(audio.fx.rank, 700); toast(`New rank: ${rank}`); } else if (isNew && progress.countFor(app.dest) === app.dest.scans.length) toast(`${app.dest.name}: every discovery found`);
      if (DEMO && isNew && progress.found === progress.total) setTimeout(() => app.locked('You have found everything in the demo', false), 5000);
      narrate(id, 0.35); refresh();
    });
    refresh();
  },
  turn(yaw, pitch, dt) { if (!built || app.busy) return; if (built.fixed) { if (!app.inXR) { app.look(yaw * 0.42 * lens, pitch * 0.42 * lens); dragging = built.gaze ? 6 : 2.5; } return; } faceBy = tipBy = 0; lookTo = [0, 0]; applyTurn(yaw, pitch); const k = 0.35; yawVel += (yaw / dt - yawVel) * k; pitchVel += (pitch / dt - pitchVel) * k; dragging = 0.08; },
  zoom(d) { if (built?.fixed) { if (!app.inXR) { lensTo = clamp(lensTo * (1 + d), 0.4, built.gaze ? 2 : 1.15); if (built.gaze) dragging = 6; } } else if (built && !app.busy) distTo = clamp(distTo * (1 + d), built.near, built.far * fit()); },
  look(yaw, pitch) { lookTo = null; lookYaw = built?.fixed ? lookYaw + yaw : clamp(lookYaw + yaw, -2.6, 2.6); lookPitch = clamp(lookPitch + pitch, -1.2, 1.2); },
  snap(angle) { turnRig(angle); },
  seek: audio.seek,
};
globalThis.grandTour = app;

function applyTurn(yaw, pitch) {
  const s = built.spin.rotation, p = pitchNode().rotation; s.y += yaw; const lim = built.limit;
  if (lim) { s.y = clamp(s.y, spin0 - lim, spin0 + lim); } p.x = clamp(p.x + pitch, -(lim ? lim * 0.6 : built.limitTilt ? 0.75 : 1.25), lim ? lim * 0.6 : built.limitTilt ? 0.75 : 1.25);
}
/** Swing a hidden feature round to the front. */
function turnToFace(m) {
  if (m.scan.moon || m.scan.ring || built.ownSky || built.limit) return;
  const c = built.group.getWorldPosition(new THREE.Vector3()), at = m.pos.clone().sub(c); // Polar features also need the world tipped toward you.
  const el = Math.asin(clamp(at.y / at.length(), -1, 1)); tipBy = el > 0.8 ? el - 0.55 : el < -0.8 ? el + 0.55 : 0;
  if (Math.hypot(at.x, at.z) < built.radius * 0.02) return;
  faceBy = Math.atan2(Math.sin(THREE.MathUtils.degToRad(m.scan.face ?? 0) - Math.atan2(at.x, at.z)), Math.cos(THREE.MathUtils.degToRad(m.scan.face ?? 0) - Math.atan2(at.x, at.z)));
}
/** On a flat screen, look over at something outside the frame. */
function glance(m) {
  const n = m.pos.clone().project(camera), front = m.pos.clone().applyMatrix4(camera.matrixWorldInverse).z < 0; if (front && Math.abs(n.x) < 0.8 && Math.abs(n.y) < 0.8) return;
  const d = m.pos.clone().sub(head).normalize(); lookTo = [Math.atan2(-d.x, -d.z) * 0.92, Math.asin(d.y) * 0.8];
}
/** A narrow window needs more distance to show the same thing. */
function fit() { return app.inXR || built?.fixed ? 1 : (built?.flatFit ?? 1.12) * Math.max(1, 0.95 / Math.min(1, camera.aspect)); }

let lostWay = false; // the last jump failed, so its message stays up while you are taken back
let nextLine = 0; // a narration waiting to start; any newer action cancels it
function narrate(scanId, delay = 0, full = false) {
  clearTimeout(nextLine);
  const d = app.dest, scan = scanId && (d.pairs ?? d.scans).find((s) => s.id === scanId), again = !full && known(d), id = scan ? `${d.id}-${scan.id}` : again ? `${d.id}-again` : d.id;
  app.active = scan ? scan.id : null; app.hint = null;
  nextLine = setTimeout(() => { if (app.dest !== d || app.busy) return; audio.speak(id, scan ? scan.text : again ? d.again : d.say, (line) => { app.line = line; refresh(); }, () => { if (d === FINALE) { travel(SHIP); return; } app.active = null; hintTime = 0.6; if (lookTo && !d.pairs) lookTo = [0, 0]; refresh(); if (progress.finished && !app.landed) nextLine = setTimeout(() => { if (app.dest === d && !app.busy && !app.mapOpen) travel(FINALE); }, 1200); }); refresh(); }, delay * 1000);
}
/** Home from the finale. The narrator shows you Earth first, and then what is new on the shelf. */
function homecoming() {
  const at = app.dest; nextLine = setTimeout(() => { if (app.dest !== at || app.busy) return; audio.speak('finale-end', FINALE.end, (line, i) => { app.line = line; if (i === 0) app.face(-0.58, 0.06); else if (i === 1) unpack(); else if (i === 2) app.face(0, 0); refresh(); }, () => { hintTime = 0.6; refresh(); }); refresh(); }, 1200);
}
/** Has the narrator introduced this place already? */
const known = (d) => (d === SHIP && toured) || (d === ROOM && compared);
function suggest() {
  if (app.dest.pairs) { app.hint = built.hint(app.inXR); refresh(); return; }
  const left = app.dest.scans.length - progress.countFor(app.dest), trip = app.dest.trips?.find((t) => !progress.been(t));
  app.hint = app.aboard ? (app.inXR ? 'Point at a place in the glowing map and pull the trigger, or pinch' : 'Choose a place from the glowing map. Drag to look around.')
    : app.landed ? (built?.hint?.(app.inXR) ?? built?.things?.hint?.(app.inXR) ?? (app.inXR ? 'Look all around you. Press Back when you are ready to leave.' : 'Drag to look all around you, scroll to look closer.'))
    : !left && trip ? `All found here. You can also ${trip.button.replace(/^./, (c) => c.toLowerCase())}.`
    : left ? (app.inXR ? 'Point at a ring and pull the trigger, or pinch, to scan it' : 'Select a ring to scan it. Drag to turn, scroll to move closer.') : app.inXR ? 'All found here. Press Next, or open the star map.' : 'All found here. Choose Next, or open the star map.';
  refresh();
}
function toast(line) { if (app.inXR) ui.toast(line); else flat.toast(line); }

// ── travelling ───────────────────────────────────────────────────────────
/** What is under your feet. Changing it needs a moment of darkness; changing the view does not. */
const footing = (d) => (!d ? null : inside(d) ? d.id : d.landing && !d.scene.air ? d.id : 'deck');
function drop(b) { swoop = null; world.remove(b.group); disposeTree(b.group); b.dispose?.(); }

async function travel(dest, { quick = false } = {}) {
  if (!dest) return; if (app.busy && app.dest) { wantNext = dest; return; } if (FINALE) SHIP.trips = progress.been(FINALE) || dest === FINALE || app.dest === FINALE ? [FINALE] : []; // from then on you can see it again
  const from = app.dest, door = inside(from) && inside(dest), step = app.inXR ? footing(from) !== footing(dest) : !from || door || dest === ROOM; // from one room of the ship to the other there is no jump, only a door
  const down = dest.landing && dest.base === from, up = from?.landing && from.base === dest, trip = !down && !up && from && from !== SHIP && dest !== SHIP && (dest.base === from || from.base === dest); // down to the ground, up again, or to another moment at the same place
  const fly = !app.inXR && !quick && from && inside(from) !== inside(dest) && (from === SHIP || dest === SHIP); // on a screen you fly out through the windscreen, and back in
  const way = down ? 'down' : up ? 'up' : trip ? 'near' : 'jump', air = !!(dest.landing ? dest : from)?.scene.wind; // how you go, and whether the ground you go to or leave has air to carry sound
  clearTimeout(nextLine); app.busy = true; app.mapOpen = false; app.asked = null; app.line = app.hint = app.active = null; app.scanning = false; audio.stopVoice(); app.hush();
  if (door) { audio.fx.door(); jump.dim(true); } else { audio.fx.go(way, air, from === SHIP || dest === SHIP); audio.prepareMusic(dest.group); jump.outside(from === SHIP || !!fly); jump.close(dest.color, down ? 1 : up ? -1 : 0, air, !!trip); if (down) approach(dest); }
  if (!from) jump.dim(true, true); const began = performance.now(); if (from) refresh(); if (from === ROOM) compared = true;
  while (!(door ? jump.dark : jump.covered)) await frame();
  if (!app.inXR && from && !door) { watchFrom = null; lookTo = aim(dest); } // face the way you will look when you arrive
  // The ship stays around you, with the stars rushing past its windows, until the next place is ready.
  let old = from === SHIP && !door ? built : null; if (old) old.leave(); else if (built) { drop(built); built = null; }
  disposeTree(backdrop); backdrop.clear(); markers.clear(); app.dest = dest;
  try {
    // The sky is centred on the heart of the galaxy only where the black hole sits in front of it.
    // M87 is in another galaxy, so there it is turned to a sparse part and dimmed.
    sky.group.rotation.set(...((dest.base ?? dest).id === 'sgra' ? [0, 0, 0] : dest.id === 'm87' ? [1.45, 0.6, 0.3] : [0.35, 0.9, 0.55])); sky.group.updateMatrixWorld(true);
    const b = await BUILD[dest.scene.type](dest, { app, backdrop, skyMatrix: sky.group.matrixWorld, starrySky: () => loadTexture('sky_stars') });
    await renderer.compileAsync(b.group, camera, scene); audio.preload(known(dest) ? `${dest.id}-again` : dest.id); for (const t of dest.trips ?? []) audio.preload(t.id);
    if (!quick) await wait(Math.max(0, (door ? 700 : trip ? 900 : step ? 1900 : 2100) - (performance.now() - began)));
    if (down) { jump.slow(); await wait(450); }
    if (old && fly) await glide(old, 0, 5.2, 0.8, (t) => t ** 2.2);
    if (step && from && !fly) { jump.dim(true, false, !app.inXR); while (!jump.dark) await frame(); }
    if (old) { drop(old); old = null; }
    const on = footing(dest); deck.floor(on === 'deck', inside(dest)); jump.outside(on === 'ship' || !!fly); jump.ground(on !== 'ship' && on !== 'deck'); lens = lensTo = (!app.inXR && b.gaze?.()[2]) || 1;
    sky.set(b.ownSky ? 0 : dest.base ? dest.scene.stars ?? 0 : SKY[dest.id] ?? 1); world.add(b.group); built = b; b.id = dest.id; spin0 = b.spin.rotation.y; distTo = b.distance * fit(); arrive(b, up, trip); yawVel = pitchVel = faceBy = tipBy = 0; watchFrom = null; [lookYaw, lookPitch] = app.inXR ? [0, 0] : aim(dest); lookTo = null; if (b.start && !app.inXR) [lookYaw, lookPitch] = b.start; // on a screen, start with the ship in view
    { const was = camera.fov; resize(); if (!app.inXR && from && !door) { camera.fov = was; camera.updateProjectionMatrix(); } } // the view widens or narrows bit by bit
    if (fly && dest === SHIP) b.group.position.z = 5.2;
    markers.set(dest, b); recenter(); place(0); scene.updateMatrixWorld(true);
    const type = dest.scene.type, s = b.sunDir?.toArray() ?? dest.scene.sunFrom ?? [-0.8, 0.34, 0.62]; deck.light(type === 'surface' && dest.scene.sun ? new THREE.Color(...dest.scene.sun) : type === 'planet' && !dest.scene.redSun ? '#fff3e0' : dest.color, type === 'planet' || type === 'surface' ? s : [0, type === 'ship' ? 1 : 0.4, type === 'ship' ? 0.6 : -1]);
    await renderer.compileAsync(scene, camera);
    for (let i = 0; i < 4; i++) await frame();                    // first draws upload geometry; do it behind the veil
    if (fly && dest === SHIP) await glide(b, 5.2, 0, 1.1, (t) => 1 - (1 - t) ** 3);
    if (step) { ui.settle(); jump.dim(false); if (!quick && !fly) await wait(app.inXR ? 450 : 120); }
  } catch (e) {
    jump.dim(false); if (old) app.dest = from; else if (dest.base || dest === ROOM) { wantNext ??= dest.base ?? SHIP; lostWay = true; }     // still aboard, with the map; or back up to orbit, or through the door
    const what = dest === SHIP ? 'the ship' : dest === ROOM ? 'the size room' : dest.landing ? `the landing on ${dest.name.split(',')[0]}` : dest.name; if (app.inXR) toast(`Could not load ${what}`);
    fail(`Could not load ${what}. Check the connection, then ${dest.base || dest === ROOM ? 'try again' : 'choose another place from the star map'}.`, e);
  }
  if (wantNext && wantNext !== dest) { const n = wantNext; wantNext = null; app.busy = false; return travel(n); } wantNext = null;
  app.busy = false; jump.open(); if (swoop) swoop.go = true; sound(); if (from && !door) audio.fx.there(way, air, !dest.scene.air, dest === SHIP);
  const at = app.dest; if (built?.id !== at.id) { refresh(); return; } if (!lostWay) $('error').hidden = true; lostWay = false; if (!inside(at)) toured = true;
  if (at.base) { if (!progress.been(at)) { progress.go(at); if (app.started && at.landing) toast(`${progress.landings} of ${TOTAL_LANDINGS} landings made`); } } else if (!inside(at)) progress.visit(at);
  built?.refresh?.(); if (at === SHIP && from !== FINALE) unpack();
  if (FINALE && from === FINALE && at === SHIP && app.started) homecoming(); else if (from?.base === at || (door && at === SHIP)) hintTime = 0.6; else if (app.started) narrate(null, 1.1); refresh(); // coming back up, the introduction is not repeated
}
/** Point out what you brought back. The shelf is to your right. */
function unpack() {
  if (!app.started) return; const fresh = progress.unpack(); if (!fresh.length) return;
  toast(fresh.length === 1 ? `New on the shelf to your right: ${fresh[0].souvenir.name}` : `${fresh.length} new souvenirs on the shelf to your right`); built.shelf?.arrive(fresh); if (!app.inXR && camera.aspect > 0.8) lookTo = [-1.12, -0.42];
}
function sound() { audio.ambience(app.dest.group, built?.pulse, app.dest.scene.wind); }
const waiting = []; const frame = () => new Promise((r) => waiting.push(r));

/** Which way a screen faces on arrival: toward the best of the view at each landing. */
const aim = (dest) => (dest.landing ? (camera.aspect < 0.8 && dest.scene.tall) || dest.scene.view || [camera.aspect < 0.8 ? 0.5 : 0.30, 0] : [0, 0]);
/** Slide the ship past you, or around you. */
let sliding = null;
function glide(b, from, to, secs, ease) { return new Promise((done) => { sliding = { b, from, to, secs, ease, t: 0, done }; }); }

// ── coming and going ─────────────────────────────────────────────────────
// A world rushes toward you out of a jump and slows to a stop, comes up at you before a landing, and falls away when you leave it again.
let swoop = null;
/** Start far off, or right above the ground, and wait there until the curtain opens. Around black holes the light is only worked out up to a certain distance. */
function arrive(b, up, same) { if (same) { swoop = null; dist = distTo; return; } const from = up ? Math.max(1.12, b.near * 0.7) : distTo * (b.ownSky || b.limit ? 1.5 : app.inXR ? 1.9 : 4.5); swoop = b.fixed ? null : { from, t: 0, secs: up ? 3 : 2.4, go: false, ease: (t) => 1 - (1 - t) ** 3 }; dist = from; }
/** Dive toward the world you are about to land on, or toward its moon. */
function approach(dest) { if (!built || built.fixed) return; const moon = built.moons?.[dest.key] ?? null; if (moon && app.inXR) return; if (moon) jump.ground(true); swoop = { from: dist, to: moon ? dist : 1.10, moon, t: 0, secs: 1.45, go: true, hold: true, ease: (t) => t * t }; }
/** Put the object where it belongs and ease towards the chosen distance. */
function place(dt) {
  if (!built) return; if (built.fixed) { world.position.set(0, 0, 0); world.updateMatrixWorld(true); return; }
  if (swoop) { const s = swoop; if (s.go) s.t = Math.min(1, s.t + dt / s.secs); dist = s.from * ((s.to ?? distTo) / s.from) ** s.ease(s.t); } else dist += (distTo - dist) * (dt ? Math.min(1, dt * 1.6) : 0);
  world.position.set(0, eyeY, -dist * built.radius); world.updateMatrixWorld(true);
  if (swoop?.moon) { const { moon } = swoop, r = moon.geometry.parameters.radius, e = swoop.t * (0.6 + 0.4 * swoop.t); moon.getWorldPosition(tmpV); const far = tmpV.distanceTo(head), k = (1 - (r * 1.5 / far) ** e) / (1 - r * 1.5 / far); tmpV2.set(0, eyeY, -r * 1.5).sub(tmpV); world.position.addScaledVector(tmpV2, k); // so that it grows at a steady pace
    world.updateMatrixWorld(true); }
  if (swoop?.t === 1 && !swoop.hold) swoop = null;
}
/** Turn the person's space, never the scene, so that they face the view. */
function turnRig(angle) {
  camera.updateWorldMatrix(true, false); const before = camera.getWorldPosition(new THREE.Vector3()); rig.rotation.y += angle; rig.updateMatrixWorld(true); const after = camera.getWorldPosition(new THREE.Vector3()); rig.position.x += before.x - after.x; rig.position.z += before.z - after.z; rig.updateMatrixWorld(true);
}
function recenter(force) {
  if (!app.inXR) return; camera.getWorldDirection(fwd); const off = Math.atan2(fwd.x, -fwd.z);
  if (force || Math.abs(off) > 0.6) turnRig(off);
  if (force) { camera.getWorldPosition(head); rig.position.x -= head.x; rig.position.z -= head.z; rig.updateMatrixWorld(true); }
  camera.getWorldPosition(head); if (head.y > 0.5) setEyes(clamp(head.y, 0.9, 2));
}
function setEyes(y) { eyeY = y; ui.setEye(y); built?.setEye?.(y); }
/** Aboard the ship, the map and the lectern follow you when you sit down or stand up, but not when you just lean. */
let moved = 0;
function follow(dt) {
  const off = clamp(head.y, 0.9, 2) - eyeY; if (head.y < 0.5 || Math.abs(off) < 0.01) moved = 0; else if (moved > 0.7 || Math.abs(off) > 0.15) moved += dt; else moved = 0;
  if (moved > 0.7) setEyes(eyeY + off * Math.min(1, dt * 3));
}

// ── interfaces ───────────────────────────────────────────────────────────
const ui = createVRUI(app, deck); ui.group.visible = false; scene.add(ui.group);
const xr = createXRInput(renderer, rig, app, ui, markers); scene.add(xr.dots);
const flat = createFlat(app, canvas, markers);
function refresh() { if (app.inXR) ui.refresh(); else flat.refresh(); }
loadThumbs(() => { if (app.inXR) ui.refresh(); });

function fail(message, e) { console.error(message, e); $('error').textContent = message; $('error').hidden = false; }

function begin() { audio.unlock(); app.started = true; document.body.classList.add('playing'); }
$('explore').onclick = () => { begin(); sound(); audio.fx.press(); if (!app.busy) narrate(null, 0.5); if (app.aboard) unpack(); refresh(); };
async function enterVR() {
  audio.unlock(); $('error').hidden = true;
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'layers'] });
    session.addEventListener('end', leaveVR); renderer.xr.setFoveation(0.5); renderer.xr.setFramebufferScaleFactor(1.1); await renderer.xr.setSession(session);
    const rates = session.supportedFrameRates; if (rates && [...rates].includes(72)) session.updateTargetFrameRate(72).catch(() => {});
    begin(); app.inXR = true; app.freshXR = 12; deck.group.visible = ui.group.visible = true; camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0); if (built) distTo = built.distance;
    sky.setPixelScale(1.15); sound(); if (!app.busy) narrate(null, 1.6); if (app.aboard) unpack(); ui.refresh(true);
  } catch (e) { fail(e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'VR was blocked. Allow it when the browser asks, and open this page directly rather than inside another page.' : 'VR did not start. Check that the headset is awake, then try again.', e); }
}
function leaveVR() {
  app.inXR = false; deck.group.visible = ui.group.visible = false; xr.reset(); rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); setEyes(1.6); resize(); if (built) distTo = built.distance * fit(); shownKey(); refresh(); if (app.leaving) app.leave();
}
function shownKey() { sky.setPixelScale(Math.min(2, devicePixelRatio)); }
$('vr').onclick = $('b-vr').onclick = enterVR;
// Browsers usually block VR for a page that sits inside another page, such as a preview.
const framed = window.self !== window.top, address = gameAddress(location.href, framed); if (desktop) fitWindow(); else if (address) $('send').href = questLink(address); else $('send').remove();
if (!desktop && (framed || !address)) $('novr').textContent = `${framed ? 'This is the on-screen preview. ' : ''}${address ? 'To play in VR, send the game to your Quest.' : framed ? 'VR does not start inside it.' : 'To play in VR, open this page in the headset\u2019s browser.'} Sound on: the tour is narrated.`;
// Offer to send the game to a headset only where this browser cannot start VR itself.
const vrHere = (ok) => { document.body.classList.toggle('has-vr', ok); document.body.classList.toggle('no-vr', !ok); };
if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then(vrHere, () => vrHere(false)); else vrHere(false);

function resize() {
  if (renderer.xr.isPresenting) return; const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  renderer.setPixelRatio(options.has('dpr') ? Math.min(devicePixelRatio, +options.get('dpr')) : Math.min(devicePixelRatio, phone ? 1.5 : 2) * sharp); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = lensAngle(); camera.updateProjectionMatrix(); sky?.setPixelScale(renderer.getPixelRatio()); if (built && !app.busy && !built.fixed) distTo = clamp(distTo, built.near, built.far * fit());
}
/** Field of view, top to bottom. Aboard the ship it has to be wide enough for the whole map. */
function lensAngle() { if (built?.gaze) return clamp(50 * lens, 20, 104); const a = camera.aspect, across = (half) => 2 * THREE.MathUtils.radToDeg(Math.atan(half / a)), base = built?.holo ? (a < 0.8 ? clamp(across(0.40), 58, 82) : Math.max(50, across(0.67))) : built?.wide && a >= 1 ? 58 : a >= 1 ? 50 : 58; return base * (built?.fixed ? lens : 1); }
addEventListener('resize', resize);
// Out of graphics memory? Come back to the same place with half-size pictures.
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (quality === 'low') return fail(`The graphics chip ran out of memory. ${desktop ? 'Close other programs, then start the game again.' : 'Close other tabs, then reload the page.'}`); options.set('quality', 'low'); options.set('to', app.dest?.id ?? 'ship'); location.search = options.toString(); });

// ── adaptive resolution ──────────────────────────────────────────────────
// If a scene is too heavy, draw a slightly smaller picture instead of dropping frames.
let load = 1 / 72, viewScale = 1, lastScale = 0;
function adapt(dt, xrFrame, now) {
  load += (dt - load) * 0.03; if (now - lastScale > 1.5) { const target = 1 / 72; if (load > target * 1.12 && viewScale > 0.65) { viewScale = Math.max(0.65, viewScale - 0.1); lastScale = now; } else if (load < target * 1.03 && viewScale < 1 && now - lastScale > 8) { viewScale = Math.min(1, viewScale + 0.05); lastScale = now; } }
  const pose = xrFrame.getViewerPose?.(renderer.xr.getReferenceSpace()); pose?.views.forEach((v) => v.requestViewportScale?.(viewScale));
}

/**
 * The same on a screen, where the whole picture is drawn with fewer pixels. Each place
 * remembers what it needs, and the next one starts a step sharper than the last. If two
 * steps do not help, the pixels were not the trouble, and the picture is sharp again.
 */
let pace = 0, watched = 0, sharpAt = null, before = null; const sharpness = {}, settled = {};
function steady(raw) {
  if (app.busy || !app.started || document.hidden || options.has('dpr')) { watched = 0; return; }
  const id = app.dest.id, set = (to) => { watched = 0; if (to !== sharp) { sharp = to; resize(); } };
  if (sharpAt !== id) { sharpAt = id; before = null; return set(sharpness[id] ?? Math.min(1, sharp / 0.8)); }
  if (settled[id] || raw > 0.25) return; watched += raw; if (watched < 0.6) { pace = raw; return; } pace += (raw - pace) * Math.min(1, raw * 1.5); if (watched < 3) return;
  if (before?.steps === 2) { if (pace > before.pace * 0.9) { settled[id] = true; return set(sharpness[id] = before.sharp); } before = null; }
  if (pace > 1 / 40 && sharp > 0.5) { before ??= { pace, sharp, steps: 0 }; before.steps++; set(sharpness[id] = Math.max(0.5, sharp * 0.8)); } else watched = 0.6;
}

// ── main loop ────────────────────────────────────────────────────────────
let last = 0, aside = 1;
function tick(ms, xrFrame) {
  const now = ms / 1000, raw = Math.min(0.5, now - last), dt = Math.min(0.05, Math.max(0.0001, raw)); last = now; shared.time.value += dt;
  if (app.inXR) { if (app.freshXR && --app.freshXR === 0) recenter(true); if (xrFrame) adapt(raw, xrFrame, now); }
  else { steady(raw); flat.update(dt); if (built?.gaze && !app.busy && dragging <= 0) { const [yaw, pitch, wide] = built.gaze(); lookTo = [yaw, pitch]; lensTo = wide; } // some scenes guide the view, until you drag
    if (lookTo) { const k = Math.min(1, dt * 2.2); lookYaw += (lookTo[0] - lookYaw) * k; lookPitch += (lookTo[1] - lookPitch) * k; } camera.position.set(0, 1.6, built?.holo ? (camera.aspect < 0.8 ? 0.35 : 0.25) : 0);
    if (Math.abs(lensTo - lens) > 1e-3) { lens += (lensTo - lens) * Math.min(1, dt * 8); if (Math.abs(lensTo - lens) <= 1e-3) lens = lensTo; }
    const angle = lensAngle(); if (Math.abs(angle - camera.fov) > 0.01) { camera.fov += (angle - camera.fov) * (Math.abs(angle - camera.fov) < 0.1 ? 1 : Math.min(1, dt * 7)); camera.updateProjectionMatrix(); }
    if (sliding) { const s = sliding; s.t = Math.min(1, s.t + dt / s.secs); s.b.group.position.z = s.from + (s.to - s.from) * s.ease(s.t); if (s.t === 1) { sliding = null; s.done(); } }
    // Before the tour starts, slide the view aside to leave room for the title.
    const wide = camera.aspect > 1.2; aside += ((app.started ? 0 : 1) - aside) * Math.min(1, dt * 1.6); tip += ((built?.holo ? (wide ? 0.05 : 0.15) : 0) - tip) * (app.busy ? Math.min(1, dt * 4) : 1); camera.rotation.set(lookPitch + tip - (wide ? 0 : 0.13 * aside), lookYaw + (wide ? 0.24 * aside : 0), 0, 'YXZ'); camera.updateMatrixWorld(true); }
  camera.getWorldPosition(head);
  jump.update(dt, head); built?.warp?.(app.dest.color, jump.rush); if (built) {
    if (built.starlight) sky.set(built.starlight());
    dragging -= dt; if (dragging < 0 && !built.fixed) { const f = Math.exp(-dt * 2.6); applyTurn(yawVel * dt, pitchVel * dt); yawVel *= f; pitchVel *= f; }
    if (Math.abs(faceBy) > 1e-3) { const step = faceBy * Math.min(1, dt * 2.4); built.spin.rotation.y += step; faceBy -= step; }
    if (Math.abs(tipBy) > 1e-3) { const step = tipBy * Math.min(1, dt * 2.4); applyTurn(0, step); tipBy -= step; }
    place(dt); built.update(app.active && !app.scanning ? dt * 0.25 : dt, camera, dt); // things calm down while the narrator explains
  }
  const small = app.inXR ? 0.021 : 13 * THREE.MathUtils.degToRad(camera.fov) / (canvas.clientHeight || 700), letter = app.inXR ? 0.026 : 17 * THREE.MathUtils.degToRad(camera.fov) / (canvas.clientHeight || 700);
  markers.update(dt, head, app.started && !clean && !app.busy && !app.mapOpen, small, letter, app.inXR ? null : camera, flat.list);
  if (app.inXR) { if (app.inside && !app.freshXR) follow(dt); xr.update(dt, head, ms); ui.update(dt); }
  audio.tickVoice(); if (hintTime > 0 && (hintTime -= dt) <= 0 && !app.line && !app.busy) suggest();
  renderer.render(scene, camera); waiting.splice(0).forEach((r) => r());
}

// ── go ───────────────────────────────────────────────────────────────────
(async () => {
  try {
    [sky] = await Promise.all([createSky(), audio.loadCaptions(), document.fonts?.load('500 40px Jost').catch(() => {}), document.fonts?.load('400 40px Jost').catch(() => {})]);
    scene.add(sky.group); resize(); renderer.setAnimationLoop(tick); await travel(BY_ID[options.get('to')] ?? SHIP, { quick: true }); document.body.classList.add('ready');
  } catch (e) { fail('The tour could not load its files. Reload the page to try again.', e); }
})();
