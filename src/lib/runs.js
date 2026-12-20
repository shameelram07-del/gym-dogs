// Morning runs, stored as a special gym log so no backend change is needed:
// planId 'run', exName 'Morning run', one "set" holding km, seconds and feel.
// A run day therefore counts toward the streak and History like any session,
// and adds no lifting volume (no kg x reps).

const API = 'https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api/gymLogs';
const KEY = process.env.NEXT_PUBLIC_API_KEY;
export const RUN_PLAN_ID = 'run';
const RUN_EX_IDX = 900;

export const isRunLog = (log) => !!log && (log.planId === RUN_PLAN_ID || log.exName === 'Morning run');

/**
 * Read a run time however it was typed (Postel's law): "16:12", "16.12",
 * "16 12", "1612", "16m12", "16m 12s", or plain minutes "16". Returns seconds,
 * or null if it can't be read.
 */
export function parseRunTime(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return null;
  let m = t.match(/^(\d{1,2})\s*[:.\sm]\s*(\d{1,2})\s*s?$/);
  if (m) return +m[1] * 60 + +m[2] <= 0 || +m[2] >= 60 ? null : +m[1] * 60 + +m[2];
  m = t.match(/^(\d{1,2})(\d{2})$/);
  if (m && +m[2] < 60) return +m[1] * 60 + +m[2];
  m = t.match(/^(\d{1,3})\s*m?$/);
  if (m && +m[1] > 0) return +m[1] * 60;
  return null;
}

export const fmtTime = (secs) => `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;
export const fmtPace = (secs, km) => (km > 0 ? fmtTime(secs / km) : '–');

/** The run in a gym log, or null. */
export function runFromLog(log) {
  if (!isRunLog(log)) return null;
  try {
    const s = JSON.parse(log.sets_data || '[]')[0] || {};
    const km = parseFloat(s.km); const secs = parseFloat(s.secs);
    if (!(km > 0)) return null;
    return { date: log.date, km, secs: secs > 0 ? secs : null, feel: s.feel || null };
  } catch (e) {
    console.warn('runs: unreadable run log', log.id, e);
    return null;
  }
}

/** Save one run. Throws with a reason if the server refuses. */
export async function saveRun({ userId, date, km, secs, feel }) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-functions-key': KEY || '' },
    body: JSON.stringify({
      userId, planId: RUN_PLAN_ID, planName: 'Morning run', date, exIdx: RUN_EX_IDX, exName: 'Morning run',
      sets_data: JSON.stringify([{ km, secs, feel, done: true }]),
    }),
  });
  if (!res.ok) throw new Error(`Run not saved (${res.status})`);
}
