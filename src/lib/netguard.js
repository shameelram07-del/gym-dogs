'use client';

// Spots a network filter answering in place of the Gym Dogs backend.
//
// On some networks (Shameel's work Wi-Fi runs DNSFilter) a request to the API
// gets a "blocked" web page back with status 200. Every screen then tried to
// read that page as data and showed a vague "Connection problem", or worse,
// half-loaded with nothing explained.
//
// The API only ever answers in JSON, so an HTML reply from it can only be a
// filter or a captive portal. This wraps fetch once, app-wide: such a reply is
// turned into a 503 (so each screen takes its normal "couldn't load" path
// instead of crashing on the HTML) and a banner explains what is going on.

const API_HOST = 'azurewebsites.net';
const listeners = new Set();
let blocked = false;

export function isBlocked() { return blocked; }

export function onBlockedChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setBlocked(v) {
  if (blocked === v) return;
  blocked = v;
  listeners.forEach((fn) => fn(v));
}

export function installNetGuard() {
  if (typeof window === 'undefined' || window.__gdNetGuard) return;
  window.__gdNetGuard = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const res = await realFetch(input, init);
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes(API_HOST)) return res;
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && type.includes('text/html')) {
      console.warn('netguard: the API answered with a web page; a network filter is blocking it', url.split('?')[0]);
      setBlocked(true);
      return new Response(JSON.stringify({ error: 'blocked by network' }), {
        status: 503, headers: { 'content-type': 'application/json' },
      });
    }
    if (res.ok) setBlocked(false);
    return res;
  };
}
