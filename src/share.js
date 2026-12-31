// "Send to my Quest" uses Meta's Web Launch: a page where people choose their headset, which then opens the address.
// https://developers.meta.com/horizon/documentation/web/web-launch/

/** Where the game is hosted, for a copy that has no address a headset can open, such as a preview or a test. The full game has no public address, so there the button is left out; the demo has one. */
export const HOME = 'https://benlefew.github.io/grand-tour-vr/';

/** The address to send to a headset: this page's own, without its options, or the hosted game. */
export function gameAddress(page, framed) {
  const url = new URL(page);
  return framed || url.protocol !== 'https:' || url.hostname === 'localhost' ? HOME : url.origin + url.pathname;
}

export const questLink = (address) => 'https://www.oculus.com/open_url/?' + new URLSearchParams({ url: address });
