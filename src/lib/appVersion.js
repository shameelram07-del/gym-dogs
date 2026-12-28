// Keep a phone that never closes the app on the newest version (28 Dec 2026). iOS
// brings the old page back from memory, so fixes stayed invisible until the app
// was force-closed. On every return to the app, compare this build's id with the
// one on the server and reload if they differ.
//
// scripts/version.mjs writes public/version.json before each build, and
// next.config.mjs puts the same id in the bundle.

const BUILD = process.env.NEXT_PUBLIC_BUILD_ID || 'dev';
const TRIED = 'gd-update-tried';

// Never reload under someone's hands: mid-workout, in the builder or setup, a sheet open, or typing.
const busy = () => /^\/(workout|coach|onboarding)/.test(window.location.pathname)
  || !!document.querySelector('[role="dialog"]')
  || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');

async function check() {
  if (document.visibilityState !== 'visible' || busy()) return;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { id } = await res.json();
    // Once per version, so a stale cache can't cause a reload loop.
    if (!id || id === BUILD || sessionStorage.getItem(TRIED) === id || busy()) return;
    sessionStorage.setItem(TRIED, id);
    window.location.reload();
  } catch (e) {
    console.warn('appVersion: could not check for an update', e); // offline: try next time
  }
}

export function watchForUpdate() {
  if (BUILD === 'dev') return undefined;
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener('pageshow', check); };
}
