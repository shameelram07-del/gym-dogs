// The person's workouts, fetched from the server and also kept on this phone.
//
// 30 Dec 2026: the phone couldn't fetch the workouts, Plan treated that as "nothing
// done", and showed Monday and Tuesday as MISSED with both sessions safe on the
// server. So: try twice, remember the last good answer, and never read a failed
// load as an empty list.

import { personKey } from '@/lib/people';

const API = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api';
const TIMEOUTS_MS = [12000, 20000]; // the second try is longer: a sleeping server can take a while to wake
const cacheKey = (userId) => personKey('gd-logs', userId);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET that tries again once if the connection drops, times out or the server has a wobble. */
export async function getWithRetry(url, key) {
  let last;
  for (let i = 0; i < TIMEOUTS_MS.length; i++) {
    if (i) await pause(700);
    try {
      const res = await fetch(url, { headers: { 'x-functions-key': key || '' }, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUTS_MS[i]) });
      if (res.status < 500) return res;
      last = new Error(`server error ${res.status}`);
    } catch (e) {
      last = e.name === 'TimeoutError' ? new Error('timed out') : e;
    }
  }
  throw last;
}

function store(userId, logs) {
  try { localStorage.setItem(cacheKey(userId), JSON.stringify(logs)); } catch (e) { console.warn('logStore: copy not kept', e); }
}

/** The last good copy on this phone, or null if there has never been one. */
export function cachedLogs(userId) {
  try {
    const l = JSON.parse(localStorage.getItem(cacheKey(userId)) || 'null');
    return Array.isArray(l) ? l : null;
  } catch (e) { console.warn('logStore: copy unreadable', e); return null; }
}

/** Every log from the server, as sent (pass through readLogs). Throws if it can't be fetched. */
export async function loadLogs(userId) {
  const res = await getWithRetry(`${API}/gymLogs?userId=${userId}`, process.env.NEXT_PUBLIC_API_KEY);
  if (!res.ok) throw new Error(`server said ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('unexpected reply');
  store(userId, data);
  return data;
}

/** Add something the server has just accepted to the copy, so it's never behind.
 *  Same rule as the server: one entry per day and exercise. No copy yet = nothing
 *  to add to (one log alone would look like a whole history). */
export function rememberLog(log) {
  const list = cachedLogs(log?.userId);
  if (!list) return;
  const same = (l) => String(l.date).slice(0, 10) === log.date && l.exName === log.exName;
  store(log.userId, [...list.filter((l) => !same(l)), log]);
}
