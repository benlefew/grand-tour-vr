// The computer version runs this same page in a window of its own: see desktop/main.cjs. In a browser `desktop` is null and nothing here happens.
export const desktop = globalThis.desktop ?? null;

const $ = (id) => document.getElementById(id);
function button(text, action, look) { const b = document.createElement('button'); b.type = 'button'; b.className = look; b.textContent = text; b.onclick = action; return b; }

/** Buttons that a browser has around the page, and a window does not. */
export function fitWindow() {
  document.body.classList.add('desktop'); $('send').remove(); $('novr').textContent = 'Sound on: the tour is narrated. Press F11 to switch full screen on or off.';
  $('explore').textContent = 'Start the tour'; $('explore').after(button('Quit', desktop.quit, 'big quiet'));
  const full = button('Full screen', desktop.full, 'pill'); $('b-exit').textContent = 'Quit'; $('b-exit').before(full);
  desktop.onFull((on) => { full.textContent = on ? 'Leave full screen' : 'Full screen'; });
}
